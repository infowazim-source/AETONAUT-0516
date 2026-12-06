import { Hono } from "hono";
import { eq, desc } from "drizzle-orm";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderCashDocumentPdf } from "../pdf/cash-document-render";
import { renderCashReportPdf } from "../pdf/cash-report-render";
import { renderCashReportExcel } from "../excel/cash-report-excel";
import { renderCashStatementPdf } from "../pdf/cash-statement-render";
import { renderCashStatementExcel } from "../excel/cash-statement-excel";
import { recomputeInvoiceTotals, recomputeInvoicesForPo } from "../services/payment-links";

const r2 = (v: number) => Math.round(v * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const num = (v: any) => (v === undefined || v === null || v === "" ? 0 : Number(v) || 0);

export const PAYMENT_METHODS = [
  "Cash",
  "Bank Transfer",
  "Cheque",
  "Credit Card",
  "Debit Card",
  "Online Payment",
  "Credit Note",
  "Other",
];

export const CASH_CATEGORIES = [
  "Ticket Sales",
  "Refund",
  "Supplier Payment",
  "Customer Payment",
  "BSP Settlement",
  "Salary",
  "Utility",
  "Rent",
  "Commission",
  "Visa",
  "Insurance",
  "Tour",
  "Hotel",
  "Transport",
  "Office Expense",
  "Other",
];

export const LINK_MODULES = [
  "Purchase Order",
  "Invoice",
  "Receipt",
  "Supplier Payment",
  "Customer Payment",
  "Refund",
  "BSP Settlement",
  "Credit Note",
  "Debit Note",
  "Manual Entry",
];

/** PO payment types that move money IN rather than OUT. */
const RECEIVED_TYPES = ["Customer Payment", "Advance", "Deposit", "Cheque Collection"];

/**
 * A cash entry linked to an invoice or purchase order is real money against
 * that document, so the invoice paid / balance / status must be recomputed
 * whenever the entry is created, edited or removed.
 */
async function syncLinkedDocument(entry: {
  linkedModule?: string | null;
  linkedRecordId?: number | null;
  linkedRecordNumber?: string | null;
} | null | undefined) {
  if (!entry) return;
  const mod = entry.linkedModule ?? "";
  if (mod === "Invoice" || mod === "Customer Payment" || mod === "Credit Note" || mod === "Debit Note") {
    let invoiceId = entry.linkedRecordId ?? null;
    if (!invoiceId && entry.linkedRecordNumber) {
      const [inv] = await db
        .select()
        .from(schema.invoices)
        .where(eq(schema.invoices.invoiceNumber, entry.linkedRecordNumber));
      invoiceId = inv?.id ?? null;
    }
    if (invoiceId) await recomputeInvoiceTotals(invoiceId);
    return;
  }
  if (mod === "Purchase Order" || mod === "Supplier Payment" || mod === "BSP Settlement") {
    let poId = entry.linkedRecordId ?? null;
    if (!poId && entry.linkedRecordNumber) {
      const [po] = await db
        .select()
        .from(schema.purchaseOrders)
        .where(eq(schema.purchaseOrders.poNumber, entry.linkedRecordNumber));
      poId = po?.id ?? null;
    }
    if (poId) await recomputeInvoicesForPo(poId);
  }
}

/* ------------------------------------------------------------------
 * Numbering — RV-YYYYMMDD-00001 (receipts) / PV-YYYYMMDD-00001 (vouchers)
 * ----------------------------------------------------------------*/
async function nextDocumentNumber(direction: "in" | "out", date?: string | null) {
  const prefix = direction === "out" ? "PV" : "RV";
  const rows = await db
    .select({ n: schema.cashbookEntries.documentNumber })
    .from(schema.cashbookEntries);
  let max = 0;
  for (const row of rows) {
    const m = new RegExp(`^${prefix}-\\d{8}-(\\d{5})$`).exec(row.n ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  const datePart = (date || today()).replace(/-/g, "");
  return `${prefix}-${datePart}-${String(max + 1).padStart(5, "0")}`;
}

async function reserveDocumentNumber(direction: "in" | "out", date?: string | null) {
  let candidate = await nextDocumentNumber(direction, date);
  let guard = 0;
  while (guard < 50) {
    const [hit] = await db
      .select({ id: schema.cashbookEntries.id })
      .from(schema.cashbookEntries)
      .where(eq(schema.cashbookEntries.documentNumber, candidate));
    if (!hit) return candidate;
    const seq = Number(candidate.slice(-5)) + 1;
    candidate = `${candidate.slice(0, -5)}${String(seq).padStart(5, "0")}`;
    guard += 1;
  }
  return candidate;
}

/* ------------------------------------------------------------------
 * Journal — manual entries + every automatic money movement
 * ----------------------------------------------------------------*/
export type JournalRow = {
  id: string;
  entryId: number | null;
  source: "Manual" | "Auto";
  date: string;
  documentNumber: string;
  direction: "in" | "out";
  transactionType: string;
  linkedModule: string;
  linkedRecordNumber: string | null;
  counterparty: string;
  reference: string | null;
  category: string;
  paymentMethod: string;
  account: string;
  cashIn: number;
  cashOut: number;
  user: string;
  status: string;
  remarks: string | null;
  attachmentName: string | null;
  /** Drill-down helpers for the register tabs. */
  invoiceNumber?: string | null;
  poNumber?: string | null;
};

async function buildJournal(): Promise<JournalRow[]> {
  const [manual, receipts, invPayments, invoicesAll, poPayments, posAll] = await Promise.all([
    db.select().from(schema.cashbookEntries),
    db.select().from(schema.receipts),
    db.select().from(schema.invoicePayments),
    db.select().from(schema.invoices),
    db.select().from(schema.poPayments),
    db.select().from(schema.purchaseOrders),
  ]);

  const invoiceById = new Map(invoicesAll.map((i) => [i.id, i]));
  const poById = new Map(posAll.map((p) => [p.id, p]));
  const rows: JournalRow[] = [];

  for (const e of manual) {
    rows.push({
      id: `M-${e.id}`,
      entryId: e.id,
      source: "Manual",
      date: e.date,
      documentNumber: e.documentNumber,
      direction: e.direction === "out" ? "out" : "in",
      transactionType: e.direction === "out" ? "Cash Outflow (-)" : "Cash Inflow (+)",
      linkedModule: e.linkedModule,
      linkedRecordNumber: e.linkedRecordNumber,
      counterparty: e.counterpartyName ?? "-",
      reference: e.referenceCode,
      category: e.category,
      paymentMethod: e.paymentMethod,
      account: e.account,
      cashIn: e.direction === "out" ? 0 : r2(e.amount),
      cashOut: e.direction === "out" ? r2(e.amount) : 0,
      user: e.updatedBy || e.createdBy,
      status: e.status,
      remarks: e.remarks,
      attachmentName: e.attachmentName,
      invoiceNumber: e.linkedModule === "Invoice" ? e.linkedRecordNumber : null,
      poNumber: e.linkedModule === "Purchase Order" ? e.linkedRecordNumber : null,
    });
  }

  // Customer receipts — always cash in.
  for (const r of receipts) {
    rows.push({
      id: `R-${r.id}`,
      entryId: null,
      source: "Auto",
      date: r.paymentDate,
      documentNumber: r.receiptNumber,
      direction: "in",
      transactionType: "Cash Inflow (+)",
      linkedModule: "Receipt",
      linkedRecordNumber: r.paymentNumber,
      counterparty: r.customerName,
      reference: r.referenceNumber,
      category: "Customer Payment",
      paymentMethod: r.paymentMethod,
      account: r.bank || "Cash In Hand",
      cashIn: r2(r.amount),
      cashOut: 0,
      user: r.receivedBy,
      status: "Posted",
      remarks: r.remark,
      attachmentName: null,
      invoiceNumber: null,
      poNumber: null,
    });
  }

  // Invoice payments keyed straight onto an invoice. PO-mirrored rows are
  // skipped here because the purchase order payment below already carries them.
  for (const p of invPayments) {
    if (p.source === "PO") continue;
    const inv = invoiceById.get(p.invoiceId);
    rows.push({
      id: `IP-${p.id}`,
      entryId: null,
      source: "Auto",
      date: p.date,
      documentNumber: `RV-INV-${String(p.id).padStart(5, "0")}`,
      direction: "in",
      transactionType: "Cash Inflow (+)",
      linkedModule: "Invoice",
      linkedRecordNumber: inv?.invoiceNumber ?? null,
      counterparty: inv?.customerName ?? "-",
      reference: p.reference,
      category: "Customer Payment",
      paymentMethod: p.method,
      account: p.bank || "Cash In Hand",
      cashIn: r2(p.amount),
      cashOut: 0,
      user: "System",
      status: "Posted",
      remarks: p.remark,
      attachmentName: null,
      invoiceNumber: inv?.invoiceNumber ?? null,
      poNumber: inv?.poNumber ?? null,
    });
  }

  // Purchase order payments — direction depends on the payment type.
  for (const p of poPayments) {
    const po = poById.get(p.poId);
    const isIn = RECEIVED_TYPES.includes(p.paymentType ?? "");
    const category =
      p.paymentType === "BSP Settlement"
        ? "BSP Settlement"
        : p.paymentType === "Refund"
          ? "Refund"
          : isIn
            ? "Customer Payment"
            : "Supplier Payment";
    rows.push({
      id: `PP-${p.id}`,
      entryId: null,
      source: "Auto",
      date: p.date,
      documentNumber: `${isIn ? "RV" : "PV"}-PO-${String(p.id).padStart(5, "0")}`,
      direction: isIn ? "in" : "out",
      transactionType: isIn ? "Cash Inflow (+)" : "Cash Outflow (-)",
      linkedModule: p.paymentType === "BSP Settlement" ? "BSP Settlement" : "Purchase Order",
      linkedRecordNumber: po?.poNumber ?? null,
      counterparty: isIn ? (po?.customerName ?? "-") : (po?.carrierSupplier ?? po?.airlineSelection ?? "Supplier"),
      reference: p.referenceNo,
      category,
      paymentMethod: p.mode ?? "Bank Transfer",
      account: p.bankAccount || "Cash In Hand",
      cashIn: isIn ? r2(p.amount) : 0,
      cashOut: isIn ? 0 : r2(p.amount),
      user: "System",
      status: "Posted",
      remarks: p.remark,
      attachmentName: null,
      invoiceNumber: po?.invoiceNumber ?? null,
      poNumber: po?.poNumber ?? null,
    });
  }

  // Oldest first so the running balance reads like a cashbook.
  rows.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1));
  return rows;
}

type JournalQuery = Record<string, string | undefined>;

function filterJournal(rows: JournalRow[], q: JournalQuery) {
  let out = rows;
  if (q.search) {
    const t = q.search.toLowerCase();
    out = out.filter((r) =>
      [r.documentNumber, r.counterparty, r.reference, r.linkedRecordNumber, r.category, r.remarks]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(t)),
    );
  }
  if (q.dateFrom) out = out.filter((r) => r.date >= q.dateFrom!);
  if (q.dateTo) out = out.filter((r) => r.date <= q.dateTo!);
  if (q.direction) out = out.filter((r) => r.direction === q.direction);
  if (q.category) out = out.filter((r) => r.category === q.category);
  if (q.paymentMethod) out = out.filter((r) => r.paymentMethod === q.paymentMethod);
  if (q.linkedModule) out = out.filter((r) => r.linkedModule === q.linkedModule);
  if (q.account) out = out.filter((r) => r.account === q.account);
  if (q.status) out = out.filter((r) => r.status === q.status);
  return out;
}

function sortJournal(rows: JournalRow[], sortBy?: string, sortDir?: string) {
  // Ledgers read oldest-first, so ascending is the default direction.
  const dir = sortDir === "desc" ? -1 : 1;
  const key = (sortBy || "date") as keyof JournalRow;
  const sorted = [...rows].sort((a, b) => {
    const av = a[key] as any;
    const bv = b[key] as any;
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
    return String(av ?? "").localeCompare(String(bv ?? "")) * dir;
  });
  return sorted;
}

/** Opening / inflow / outflow / closing for the filtered window. */
function balancesFor(all: JournalRow[], filtered: JournalRow[], q: JournalQuery) {
  const posted = (r: JournalRow) => r.status !== "Void";
  const openingRows = q.dateFrom ? all.filter((r) => r.date < q.dateFrom! && posted(r)) : [];
  const openingBalance = r2(openingRows.reduce((s, r) => s + r.cashIn - r.cashOut, 0));
  const totalInflow = r2(filtered.filter(posted).reduce((s, r) => s + r.cashIn, 0));
  const totalOutflow = r2(filtered.filter(posted).reduce((s, r) => s + r.cashOut, 0));
  return {
    openingBalance,
    totalInflow,
    totalOutflow,
    netMovement: r2(totalInflow - totalOutflow),
    closingBalance: r2(openingBalance + totalInflow - totalOutflow),
    entries: filtered.length,
  };
}

/** Attach a carried-forward balance starting from the opening figure. */
function withRunningBalance(rows: JournalRow[], opening: number) {
  let balance = opening;
  return rows.map((r) => {
    if (r.status !== "Void") balance = r2(balance + r.cashIn - r.cashOut);
    return { ...r, runningBalance: balance };
  });
}

async function journalPayload(q: JournalQuery) {
  const all = await buildJournal();
  const filtered = filterJournal(all, q);
  const summary = balancesFor(all, filtered, q);
  const withBalance = withRunningBalance(filtered, summary.openingBalance);
  const sorted = sortJournal(withBalance as JournalRow[], q.sortBy, q.sortDir) as (JournalRow & {
    runningBalance: number;
  })[];

  const page = Math.max(1, num(q.page) || 1);
  const pageSize = Math.max(1, num(q.pageSize) || 25);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const start = (Math.min(page, totalPages) - 1) * pageSize;

  return {
    rows: sorted.slice(start, start + pageSize),
    allRows: sorted,
    summary,
    page: Math.min(page, totalPages),
    pageSize,
    totalPages,
    totalRows: sorted.length,
  };
}

/* ------------------------------------------------------------------
 * Registers
 * ----------------------------------------------------------------*/
async function receiptRegister(q: JournalQuery) {
  const rows = filterJournal(await buildJournal(), { ...q, direction: "in" });
  return rows.map((r) => ({
    receiptNo: r.documentNumber,
    date: r.date,
    customer: r.counterparty,
    linkedInvoice: r.invoiceNumber ?? r.linkedRecordNumber ?? "-",
    paymentMethod: r.paymentMethod,
    amount: r.cashIn,
    user: r.user,
    status: r.status,
    entryId: r.entryId,
    source: r.source,
  }));
}

async function voucherRegister(q: JournalQuery) {
  const rows = filterJournal(await buildJournal(), { ...q, direction: "out" });
  return rows.map((r) => ({
    voucherNo: r.documentNumber,
    date: r.date,
    supplier: r.counterparty,
    linkedPo: r.poNumber ?? r.linkedRecordNumber ?? "-",
    paymentMethod: r.paymentMethod,
    amount: r.cashOut,
    user: r.user,
    status: r.status,
    entryId: r.entryId,
    source: r.source,
  }));
}

/**
 * Customer credit ledger — a receipt that is not fully set off against invoices
 * is unused customer credit, which is exactly what an overpayment leaves behind.
 */
async function creditLedger(q: JournalQuery) {
  const [receipts, allocations] = await Promise.all([
    db.select().from(schema.receipts),
    db.select().from(schema.receiptAllocations),
  ]);
  const usedByReceipt = new Map<number, number>();
  for (const a of allocations) {
    usedByReceipt.set(a.receiptId, r2((usedByReceipt.get(a.receiptId) ?? 0) + a.amountApplied));
  }

  let rows = receipts.map((r) => {
    const used = usedByReceipt.get(r.id) ?? 0;
    const remaining = r2(r.amount - used);
    return {
      receiptNo: r.receiptNumber,
      customer: r.customerName,
      creditCreated: r2(r.amount),
      creditUsed: r2(used),
      remainingCredit: remaining,
      date: r.paymentDate,
      user: r.receivedBy,
      status: remaining <= 0.009 ? "Fully Used" : used > 0 ? "Partially Used" : "Open Credit",
    };
  });

  if (q.search) {
    const t = q.search.toLowerCase();
    rows = rows.filter((r) => [r.receiptNo, r.customer].some((v) => v.toLowerCase().includes(t)));
  }
  if (q.dateFrom) rows = rows.filter((r) => r.date >= q.dateFrom!);
  if (q.dateTo) rows = rows.filter((r) => r.date <= q.dateTo!);
  if (q.status) rows = rows.filter((r) => r.status === q.status);
  rows.sort((a, b) => (a.date < b.date ? -1 : 1));
  return rows;
}

/** Bank reconciliation — cash movement grouped by bank / cash account. */
async function bankReconciliation(q: JournalQuery) {
  const rows = filterJournal(await buildJournal(), q).filter((r) => r.status !== "Void");
  const map = new Map<string, { account: string; inflow: number; outflow: number; entries: number }>();
  for (const r of rows) {
    const key = r.account || "Cash In Hand";
    const cur = map.get(key) ?? { account: key, inflow: 0, outflow: 0, entries: 0 };
    cur.inflow = r2(cur.inflow + r.cashIn);
    cur.outflow = r2(cur.outflow + r.cashOut);
    cur.entries += 1;
    map.set(key, cur);
  }
  return Array.from(map.values())
    .map((a) => ({ ...a, balance: r2(a.inflow - a.outflow) }))
    .sort((a, b) => b.balance - a.balance);
}

/** Daily cash flow — one line per calendar day with a carried balance. */
async function dailyCashFlow(q: JournalQuery) {
  const all = await buildJournal();
  const filtered = filterJournal(all, q).filter((r) => r.status !== "Void");
  const summary = balancesFor(all, filtered, q);
  const byDate = new Map<string, { date: string; inflow: number; outflow: number; entries: number }>();
  for (const r of filtered) {
    const cur = byDate.get(r.date) ?? { date: r.date, inflow: 0, outflow: 0, entries: 0 };
    cur.inflow = r2(cur.inflow + r.cashIn);
    cur.outflow = r2(cur.outflow + r.cashOut);
    cur.entries += 1;
    byDate.set(r.date, cur);
  }
  let balance = summary.openingBalance;
  const rows = Array.from(byDate.values())
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((d) => {
      const opening = balance;
      balance = r2(balance + d.inflow - d.outflow);
      return { ...d, opening, closing: balance, net: r2(d.inflow - d.outflow) };
    });
  return { rows, summary };
}

/* ------------------------------------------------------------------
 * Report definitions shared by the PDF and Excel exporters
 * ----------------------------------------------------------------*/
export type ReportColumn = { key: string; label: string; money?: boolean; width: number; align?: "right" };
export type ReportPayload = {
  title: string;
  subtitle: string;
  columns: ReportColumn[];
  rows: Record<string, any>[];
  totals: { label: string; value: string }[];
};

/** Every section that makes up the consolidated cashbook statement, in print order. */
export const STATEMENT_SECTIONS = [
  "daily-cash-flow",
  "cashbook",
  "receipt",
  "voucher",
  "credit",
  "bank-reconciliation",
] as const;

export type StatementPayload = {
  title: string;
  subtitle: string;
  sections: ReportPayload[];
  totals: { label: string; value: string }[];
};

/** Full statement — the whole cash register in one document, honouring current filters. */
async function buildFullStatement(q: JournalQuery): Promise<StatementPayload> {
  const money = (n: number) =>
    n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const range =
    q.dateFrom || q.dateTo ? `${q.dateFrom || "Beginning"} to ${q.dateTo || today()}` : "All dates";

  const sections: ReportPayload[] = [];
  for (const kind of STATEMENT_SECTIONS) sections.push(await buildReport(kind, q));

  const payload = await journalPayload({ ...q, page: "1", pageSize: "100000" });
  const s = payload.summary;

  return {
    title: "Full Cashbook Statement",
    subtitle: range,
    sections,
    totals: [
      { label: "Opening Balance", value: `LKR ${money(s.openingBalance)}` },
      { label: "Total Inflow", value: `LKR ${money(s.totalInflow)}` },
      { label: "Total Outflow", value: `LKR ${money(s.totalOutflow)}` },
      { label: "Net Movement", value: `LKR ${money(r2(s.totalInflow - s.totalOutflow))}` },
      { label: "Closing Balance", value: `LKR ${money(s.closingBalance)}` },
      { label: "Transactions", value: String(payload.allRows.length) },
    ],
  };
}

async function buildReport(kind: string, q: JournalQuery): Promise<ReportPayload> {
  const money = (n: number) =>
    n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const range =
    q.dateFrom || q.dateTo ? `${q.dateFrom || "Beginning"} to ${q.dateTo || today()}` : "All dates";

  if (kind === "daily-cash-flow") {
    const { rows, summary } = await dailyCashFlow(q);
    return {
      title: "Daily Cash Flow Report",
      subtitle: range,
      columns: [
        { key: "date", label: "DATE", width: 70 },
        { key: "entries", label: "ENTRIES", width: 50, align: "right" },
        { key: "opening", label: "OPENING", width: 80, money: true, align: "right" },
        { key: "inflow", label: "CASH IN", width: 80, money: true, align: "right" },
        { key: "outflow", label: "CASH OUT", width: 80, money: true, align: "right" },
        { key: "net", label: "NET", width: 80, money: true, align: "right" },
        { key: "closing", label: "CLOSING", width: 85, money: true, align: "right" },
      ],
      rows,
      totals: [
        { label: "Opening Balance", value: `LKR ${money(summary.openingBalance)}` },
        { label: "Total Inflow", value: `LKR ${money(summary.totalInflow)}` },
        { label: "Total Outflow", value: `LKR ${money(summary.totalOutflow)}` },
        { label: "Closing Balance", value: `LKR ${money(summary.closingBalance)}` },
      ],
    };
  }

  if (kind === "receipt") {
    const rows = await receiptRegister(q);
    return {
      title: "Receipt Report",
      subtitle: range,
      columns: [
        { key: "receiptNo", label: "RECEIPT NO.", width: 95 },
        { key: "date", label: "DATE", width: 60 },
        { key: "customer", label: "CUSTOMER", width: 115 },
        { key: "linkedInvoice", label: "LINKED INVOICE", width: 100 },
        { key: "paymentMethod", label: "METHOD", width: 70 },
        { key: "amount", label: "AMOUNT", width: 80, money: true, align: "right" },
        { key: "user", label: "USER", width: 60 },
        { key: "status", label: "STATUS", width: 55 },
      ],
      rows,
      totals: [
        { label: "Receipts", value: String(rows.length) },
        { label: "Total Received", value: `LKR ${money(r2(rows.reduce((s, r) => s + r.amount, 0)))}` },
      ],
    };
  }

  if (kind === "voucher") {
    const rows = await voucherRegister(q);
    return {
      title: "Payment Voucher Report",
      subtitle: range,
      columns: [
        { key: "voucherNo", label: "VOUCHER NO.", width: 95 },
        { key: "date", label: "DATE", width: 60 },
        { key: "supplier", label: "SUPPLIER", width: 115 },
        { key: "linkedPo", label: "LINKED PO", width: 100 },
        { key: "paymentMethod", label: "METHOD", width: 70 },
        { key: "amount", label: "AMOUNT", width: 80, money: true, align: "right" },
        { key: "user", label: "USER", width: 60 },
        { key: "status", label: "STATUS", width: 55 },
      ],
      rows,
      totals: [
        { label: "Vouchers", value: String(rows.length) },
        { label: "Total Paid", value: `LKR ${money(r2(rows.reduce((s, r) => s + r.amount, 0)))}` },
      ],
    };
  }

  if (kind === "credit") {
    const rows = await creditLedger(q);
    return {
      title: "Customer Credit Report",
      subtitle: range,
      columns: [
        { key: "receiptNo", label: "RECEIPT NO.", width: 105 },
        { key: "customer", label: "CUSTOMER", width: 140 },
        { key: "creditCreated", label: "CREDIT CREATED", width: 90, money: true, align: "right" },
        { key: "creditUsed", label: "CREDIT USED", width: 85, money: true, align: "right" },
        { key: "remainingCredit", label: "REMAINING", width: 85, money: true, align: "right" },
        { key: "date", label: "DATE", width: 60 },
        { key: "user", label: "USER", width: 55 },
        { key: "status", label: "STATUS", width: 70 },
      ],
      rows,
      totals: [
        { label: "Credit Created", value: `LKR ${money(r2(rows.reduce((s, r) => s + r.creditCreated, 0)))}` },
        { label: "Credit Used", value: `LKR ${money(r2(rows.reduce((s, r) => s + r.creditUsed, 0)))}` },
        {
          label: "Remaining Credit",
          value: `LKR ${money(r2(rows.reduce((s, r) => s + r.remainingCredit, 0)))}`,
        },
      ],
    };
  }

  if (kind === "bank-reconciliation") {
    const rows = await bankReconciliation(q);
    return {
      title: "Bank Reconciliation Report",
      subtitle: range,
      columns: [
        { key: "account", label: "BANK / CASH ACCOUNT", width: 220 },
        { key: "entries", label: "ENTRIES", width: 70, align: "right" },
        { key: "inflow", label: "CASH IN", width: 105, money: true, align: "right" },
        { key: "outflow", label: "CASH OUT", width: 105, money: true, align: "right" },
        { key: "balance", label: "BALANCE", width: 105, money: true, align: "right" },
      ],
      rows,
      totals: [
        { label: "Accounts", value: String(rows.length) },
        { label: "Net Position", value: `LKR ${money(r2(rows.reduce((s, r) => s + r.balance, 0)))}` },
      ],
    };
  }

  // Default — full cashbook journal.
  const payload = await journalPayload({ ...q, page: "1", pageSize: "100000" });
  return {
    title: "Cashbook Report",
    subtitle: range,
    columns: [
      { key: "date", label: "DATE", width: 55 },
      { key: "documentNumber", label: "RECEIPT / VOUCHER", width: 100 },
      { key: "transactionType", label: "TYPE", width: 72 },
      { key: "linkedModule", label: "LINKED MODULE", width: 75 },
      { key: "counterparty", label: "CUSTOMER / SUPPLIER", width: 95 },
      { key: "reference", label: "REFERENCE", width: 65 },
      { key: "category", label: "CATEGORY", width: 70 },
      { key: "paymentMethod", label: "METHOD", width: 60 },
      { key: "cashIn", label: "CASH IN", width: 62, money: true, align: "right" },
      { key: "cashOut", label: "CASH OUT", width: 62, money: true, align: "right" },
      { key: "runningBalance", label: "BALANCE", width: 68, money: true, align: "right" },
      { key: "user", label: "USER", width: 48 },
      { key: "status", label: "STATUS", width: 45 },
    ],
    rows: payload.allRows,
    totals: [
      { label: "Opening Balance", value: `LKR ${money(payload.summary.openingBalance)}` },
      { label: "Total Inflow", value: `LKR ${money(payload.summary.totalInflow)}` },
      { label: "Total Outflow", value: `LKR ${money(payload.summary.totalOutflow)}` },
      { label: "Closing Balance", value: `LKR ${money(payload.summary.closingBalance)}` },
    ],
  };
}

async function logAudit(entry: {
  entryId: number | null;
  documentNumber: string;
  action: string;
  performedBy?: string;
  detail?: string;
}) {
  await db.insert(schema.cashbookAuditLog).values({
    entryId: entry.entryId,
    documentNumber: entry.documentNumber,
    action: entry.action,
    performedBy: entry.performedBy ?? "Admin User",
    detail: entry.detail ?? null,
  });
}

function entryFields(body: any) {
  const direction = body.direction === "out" ? "out" : "in";
  return {
    direction,
    date: body.date || today(),
    referenceCode: body.referenceCode || null,
    linkedModule: body.linkedModule || "Manual Entry",
    linkedRecordId: body.linkedRecordId ? Number(body.linkedRecordId) : null,
    linkedRecordNumber: body.linkedRecordNumber || null,
    counterpartyType: body.counterpartyType || "Customer",
    counterpartyId: body.counterpartyId ? Number(body.counterpartyId) : null,
    counterpartyName: body.counterpartyName || null,
    amount: r2(num(body.amount)),
    paymentMethod: body.paymentMethod || "Cash",
    account: body.account || "Cash In Hand",
    category: body.category || "Other",
    remarks: body.remarks || null,
    attachmentName: body.attachmentName || null,
    attachmentData: body.attachmentData || null,
    status: body.status || "Posted",
  };
}

/** Duplicate guard — same day, counterparty, amount, method and link. */
async function findDuplicate(fields: ReturnType<typeof entryFields>, exceptId?: number) {
  const rows = await db.select().from(schema.cashbookEntries);
  return rows.find(
    (r) =>
      r.id !== exceptId &&
      r.date === fields.date &&
      r.direction === fields.direction &&
      Math.abs(r.amount - fields.amount) < 0.009 &&
      (r.counterpartyName ?? "") === (fields.counterpartyName ?? "") &&
      r.paymentMethod === fields.paymentMethod &&
      (r.linkedRecordNumber ?? "") === (fields.linkedRecordNumber ?? "") &&
      (r.referenceCode ?? "") === (fields.referenceCode ?? ""),
  );
}

export const cashbook = new Hono()
  .get("/journal", async (c) => {
    const q = c.req.query() as JournalQuery;
    const payload = await journalPayload(q);
    const { allRows, ...rest } = payload;
    return c.json(rest, 200);
  })
  .get("/options", async (c) => {
    const rows = await buildJournal();
    const uniq = (arr: (string | null)[]) => Array.from(new Set(arr.filter(Boolean))) as string[];
    const accounts = await db.select().from(schema.bankAccounts);
    return c.json(
      {
        paymentMethods: PAYMENT_METHODS,
        categories: CASH_CATEGORIES,
        linkModules: LINK_MODULES,
        accounts: uniq(["Cash In Hand", ...accounts.map((a) => a.bankName), ...rows.map((r) => r.account)]),
        statuses: ["Posted", "Void"],
      },
      200,
    );
  })
  .get("/next-number", async (c) => {
    const direction = c.req.query("direction") === "out" ? "out" : "in";
    const documentNumber = await nextDocumentNumber(direction, c.req.query("date"));
    return c.json({ documentNumber }, 200);
  })
  /** Records that can be linked to a transaction, for the Link Transaction picker. */
  .get("/links", async (c) => {
    const module = c.req.query("module") ?? "Manual Entry";
    if (module === "Purchase Order" || module === "Supplier Payment" || module === "BSP Settlement") {
      const rows = await db.select().from(schema.purchaseOrders).orderBy(desc(schema.purchaseOrders.id));
      return c.json(
        {
          links: rows.map((p) => ({
            id: p.id,
            number: p.poNumber,
            label: `${p.poNumber} — ${p.customerName ?? "Walk-in"}`,
            counterpartyName: p.carrierSupplier ?? p.airlineSelection ?? "Supplier",
            counterpartyType: "Supplier",
            amount: r2(p.netPayableSupplier ?? 0),
            date: p.issueDate,
            reference: p.bookingPnr,
          })),
        },
        200,
      );
    }
    if (module === "Invoice" || module === "Customer Payment" || module === "Credit Note" || module === "Debit Note") {
      const rows = await db.select().from(schema.invoices).orderBy(desc(schema.invoices.id));
      return c.json(
        {
          links: rows.map((i) => ({
            id: i.id,
            number: i.invoiceNumber,
            label: `${i.invoiceNumber} — ${i.customerName}`,
            counterpartyName: i.customerName,
            counterpartyType: "Customer",
            counterpartyId: i.customerId,
            amount: r2(i.balanceDue),
            date: i.issueDate,
            reference: i.bookingRef,
          })),
        },
        200,
      );
    }
    if (module === "Receipt" || module === "Refund") {
      const rows = await db.select().from(schema.receipts).orderBy(desc(schema.receipts.id));
      return c.json(
        {
          links: rows.map((r) => ({
            id: r.id,
            number: r.receiptNumber,
            label: `${r.receiptNumber} — ${r.customerName}`,
            counterpartyName: r.customerName,
            counterpartyType: "Customer",
            counterpartyId: r.customerId,
            amount: r2(r.amount),
            date: r.paymentDate,
            reference: r.referenceNumber,
          })),
        },
        200,
      );
    }
    return c.json({ links: [] }, 200);
  })
  .get("/receipt-register", async (c) => {
    const rows = await receiptRegister(c.req.query() as JournalQuery);
    return c.json(
      { rows, summary: { count: rows.length, total: r2(rows.reduce((s, r) => s + r.amount, 0)) } },
      200,
    );
  })
  .get("/voucher-register", async (c) => {
    const rows = await voucherRegister(c.req.query() as JournalQuery);
    return c.json(
      { rows, summary: { count: rows.length, total: r2(rows.reduce((s, r) => s + r.amount, 0)) } },
      200,
    );
  })
  .get("/credit-ledger", async (c) => {
    const rows = await creditLedger(c.req.query() as JournalQuery);
    return c.json(
      {
        rows,
        summary: {
          count: rows.length,
          created: r2(rows.reduce((s, r) => s + r.creditCreated, 0)),
          used: r2(rows.reduce((s, r) => s + r.creditUsed, 0)),
          remaining: r2(rows.reduce((s, r) => s + r.remainingCredit, 0)),
        },
      },
      200,
    );
  })
  .get("/latest-receipt", async (c) => {
    const rows = (await buildJournal()).filter((r) => r.direction === "in");
    rows.sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : a.date < b.date ? 1 : -1));
    return c.json({ receipt: rows[0] ?? null }, 200);
  })
  .get("/audit", async (c) => {
    const rows = await db
      .select()
      .from(schema.cashbookAuditLog)
      .orderBy(desc(schema.cashbookAuditLog.createdAt));
    return c.json({ auditLog: rows.slice(0, 200) }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const fields = entryFields(body);
    if (fields.amount <= 0) return c.json({ error: "Amount must be greater than zero." }, 400);

    const dupe = await findDuplicate(fields);
    if (dupe && !body.allowDuplicate) {
      return c.json(
        {
          error: `A matching transaction already exists (${dupe.documentNumber}). Change a detail or confirm the duplicate.`,
          duplicateOf: dupe.documentNumber,
        },
        409,
      );
    }

    const documentNumber = await reserveDocumentNumber(fields.direction as "in" | "out", fields.date);
    const [row] = await db
      .insert(schema.cashbookEntries)
      .values({ ...fields, documentNumber, createdBy: body.user || "Admin User" })
      .returning();

    await logAudit({
      entryId: row.id,
      documentNumber,
      action: "Created",
      performedBy: row.createdBy,
      detail: `${fields.direction === "out" ? "Cash outflow" : "Cash inflow"} LKR ${fields.amount.toFixed(2)} — ${fields.category} · ${fields.paymentMethod}`,
    });

    await syncLinkedDocument(row);
    return c.json({ entry: row }, 201);
  })
  .post("/bulk-customer-payment", async (c) => {
    const body = await c.req.json();
    const lines: any[] = Array.isArray(body.lines) ? body.lines : [];
    if (!lines.length) return c.json({ error: "No payment lines supplied." }, 400);

    const created: string[] = [];
    const skipped: { customerName: string; reason: string }[] = [];
    for (const line of lines) {
      const fields = entryFields({ ...line, direction: "in", date: line.date || body.date || today() });
      if (fields.amount <= 0) {
        skipped.push({ customerName: fields.counterpartyName ?? "-", reason: "Amount is zero" });
        continue;
      }
      const dupe = await findDuplicate(fields);
      if (dupe && !body.allowDuplicate) {
        skipped.push({ customerName: fields.counterpartyName ?? "-", reason: `Duplicate of ${dupe.documentNumber}` });
        continue;
      }
      const documentNumber = await reserveDocumentNumber("in", fields.date);
      const [row] = await db
        .insert(schema.cashbookEntries)
        .values({
          ...fields,
          category: fields.category || "Customer Payment",
          documentNumber,
          createdBy: body.user || "Admin User",
        })
        .returning();
      created.push(documentNumber);
      await logAudit({
        entryId: row.id,
        documentNumber,
        action: "Created",
        detail: `Bulk customer payment LKR ${fields.amount.toFixed(2)} — ${fields.counterpartyName ?? "-"}`,
      });
      await syncLinkedDocument(row);
    }
    return c.json({ created, skipped }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [current] = await db
      .select()
      .from(schema.cashbookEntries)
      .where(eq(schema.cashbookEntries.id, id));
    if (!current) return c.json({ error: "Not found" }, 404);

    const fields = entryFields(body);
    const dupe = await findDuplicate(fields, id);
    if (dupe && !body.allowDuplicate) {
      return c.json({ error: `A matching transaction already exists (${dupe.documentNumber}).` }, 409);
    }

    const [row] = await db
      .update(schema.cashbookEntries)
      .set({ ...fields, updatedBy: body.user || "Admin User", updatedAt: new Date() })
      .where(eq(schema.cashbookEntries.id, id))
      .returning();

    await logAudit({
      entryId: id,
      documentNumber: row.documentNumber,
      action: "Updated",
      performedBy: row.updatedBy ?? "Admin User",
      detail: `Amount LKR ${fields.amount.toFixed(2)} · ${fields.category} · ${fields.paymentMethod}`,
    });
    // Both the previous and the new link must be re-totalled.
    await syncLinkedDocument(current);
    await syncLinkedDocument(row);
    return c.json({ entry: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [current] = await db
      .select()
      .from(schema.cashbookEntries)
      .where(eq(schema.cashbookEntries.id, id));
    if (!current) return c.json({ error: "Not found" }, 404);

    await logAudit({
      entryId: null,
      documentNumber: current.documentNumber,
      action: "Deleted",
      detail: `Removed ${current.direction === "out" ? "voucher" : "receipt"} of LKR ${current.amount.toFixed(2)} — ${current.counterpartyName ?? "-"}`,
    });
    await db.delete(schema.cashbookEntries).where(eq(schema.cashbookEntries.id, id));
    await syncLinkedDocument(current);
    return c.json({ ok: true }, 200);
  })
  /** Wipes manual cashbook entries only — invoices, POs and receipts are untouched. */
  .post("/reset", async (c) => {
    const rows = await db.select().from(schema.cashbookEntries);
    await db.delete(schema.cashbookEntries);
    await logAudit({
      entryId: null,
      documentNumber: "ALL",
      action: "Reset",
      detail: `Cashbook reset — ${rows.length} manual entr${rows.length === 1 ? "y" : "ies"} removed`,
    });
    for (const r of rows) await syncLinkedDocument(r);
    return c.json({ ok: true, removed: rows.length }, 200);
  })
  /** Printable receipt or payment voucher for a single manual entry. */
  .get("/entries/:id/pdf", async (c) => {
    const id = Number(c.req.param("id"));
    const [entry] = await db
      .select()
      .from(schema.cashbookEntries)
      .where(eq(schema.cashbookEntries.id, id));
    if (!entry) return c.json({ error: "Not found" }, 404);
    const buf = await renderCashDocumentPdf(entry);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="${entry.documentNumber}.pdf"`);
    return c.body(buf as any, 200);
  })
  .get("/reports/:kind/pdf", async (c) => {
    const kind = c.req.param("kind");
    const payload = await buildReport(kind, c.req.query() as JournalQuery);
    const buf = await renderCashReportPdf(payload);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="${payload.title.replace(/\s+/g, "-")}.pdf"`);
    return c.body(buf as any, 200);
  })
  /** Full statement — every cashbook section in one PDF. */
  .get("/statement/pdf", async (c) => {
    const payload = await buildFullStatement(c.req.query() as JournalQuery);
    const buf = await renderCashStatementPdf(payload);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="Full-Cashbook-Statement.pdf"`);
    return c.body(buf as any, 200);
  })
  /** Full statement — every cashbook section as its own worksheet. */
  .get("/statement/excel", async (c) => {
    const payload = await buildFullStatement(c.req.query() as JournalQuery);
    const buf = await renderCashStatementExcel(payload);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="Full-Cashbook-Statement.xlsx"`);
    return c.body(buf as any, 200);
  })
  .get("/reports/:kind/excel", async (c) => {
    const kind = c.req.param("kind");
    const payload = await buildReport(kind, c.req.query() as JournalQuery);
    const buf = await renderCashReportExcel(payload);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="${payload.title.replace(/\s+/g, "-")}.xlsx"`);
    return c.body(buf as any, 200);
  });
