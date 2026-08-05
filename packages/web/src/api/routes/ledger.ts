import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderLedgerPdf } from "../pdf/ledger-render";
import { renderLedgerExcel } from "../excel/ledger-excel";
import { renderAccountLedgerPdf } from "../pdf/account-ledger-render";
import { renderAccountLedgerExcel } from "../excel/account-ledger-excel";

export type LedgerRow = {
  issueDate: string;
  type: string;
  poNumber: string | null;
  invoiceNumber: string;
  bookingRef: string | null;
  gds: string | null;
  airline: string | null;
  agent: string | null;
  customer: string;
  ticketNo: string | null;
  passenger: string;
  sector: string | null;
  cos: string | null;
  baseFare: number;
  commPercent: number;
  commAmount: number;
  netFare: number;
  tax: number;
  ticketTotal: number;
  bAddons: number;
  otherServices: number;
  voidFee: number;
  markup: number;
  invAmount: number;
  paid: number;
  due: number;
  dueDate: string;
  bspStatus: string;
  paymentStatus: string;
};

async function buildLedgerRows(): Promise<LedgerRow[]> {
  const invoices = await db.select().from(schema.invoices);
  const rows: LedgerRow[] = [];

  for (const inv of invoices) {
    const ticketItems = await db
      .select()
      .from(schema.invoiceTicketItems)
      .where(eq(schema.invoiceTicketItems.invoiceId, inv.id));
    const serviceItems = await db
      .select()
      .from(schema.invoiceServiceItems)
      .where(eq(schema.invoiceServiceItems.invoiceId, inv.id));

    const allInvAmounts = [
      ...ticketItems.map((t) => t.invAmount),
      ...serviceItems.map((s) => s.total),
    ];
    const invoiceLineSum = allInvAmounts.reduce((s, v) => s + v, 0) || 1;
    const paymentStatusFor = (due: number) => {
      if (due <= 0) return "PAID";
      if (inv.paymentsReceivedTotal > 0) return "PARTIAL";
      return "UNPAID";
    };

    for (const t of ticketItems) {
      const paid = inv.paymentsReceivedTotal * (t.invAmount / invoiceLineSum);
      const due = t.invAmount - paid;
      rows.push({
        issueDate: inv.issueDate,
        type: t.type,
        poNumber: inv.poNumber,
        invoiceNumber: inv.invoiceNumber,
        bookingRef: inv.bookingRef,
        gds: inv.gds,
        airline: t.airline,
        agent: inv.agent,
        customer: inv.customerName,
        ticketNo: t.ticketNo,
        passenger: t.passengerName,
        sector: t.sector,
        cos: t.cos,
        baseFare: t.baseFare,
        commPercent: t.commPercent,
        commAmount: t.commAmount,
        netFare: t.netFare,
        tax: t.tax,
        ticketTotal: t.total,
        bAddons: t.bAddons,
        otherServices: t.otherServices,
        voidFee: t.voidFee,
        markup: t.markup,
        invAmount: t.invAmount,
        paid,
        due,
        dueDate: inv.dueDate,
        bspStatus: t.bspStatus,
        paymentStatus: paymentStatusFor(due),
      });
    }

    for (const s of serviceItems) {
      const paid = inv.paymentsReceivedTotal * (s.total / invoiceLineSum);
      const due = s.total - paid;
      rows.push({
        issueDate: inv.issueDate,
        type: "Service",
        poNumber: inv.poNumber,
        invoiceNumber: inv.invoiceNumber,
        bookingRef: inv.bookingRef,
        gds: inv.gds,
        airline: null,
        agent: inv.agent,
        customer: inv.customerName,
        ticketNo: null,
        passenger: s.passengerName || s.description,
        sector: s.serviceType,
        cos: null,
        baseFare: 0,
        commPercent: 0,
        commAmount: 0,
        netFare: 0,
        tax: 0,
        ticketTotal: 0,
        bAddons: 0,
        otherServices: s.total,
        voidFee: 0,
        markup: 0,
        invAmount: s.total,
        paid,
        due,
        dueDate: inv.dueDate,
        bspStatus: "N/A",
        paymentStatus: paymentStatusFor(due),
      });
    }
  }

  return rows;
}

function applyFilters(rows: LedgerRow[], q: Record<string, string | undefined>) {
  let result = rows;

  if (q.search) {
    const s = q.search.toLowerCase();
    result = result.filter((r) =>
      [r.invoiceNumber, r.poNumber, r.bookingRef, r.ticketNo, r.passenger, r.customer]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s))
    );
  }
  if (q.dateFrom) result = result.filter((r) => r.issueDate >= q.dateFrom!);
  if (q.dateTo) result = result.filter((r) => r.issueDate <= q.dateTo!);
  if (q.customer) result = result.filter((r) => r.customer === q.customer);
  if (q.airline) result = result.filter((r) => r.airline === q.airline);
  if (q.agent) result = result.filter((r) => r.agent === q.agent);
  if (q.type) result = result.filter((r) => r.type === q.type);
  if (q.gds) result = result.filter((r) => r.gds === q.gds);
  if (q.poNumber) result = result.filter((r) => (r.poNumber || "").toLowerCase().includes(q.poNumber!.toLowerCase()));
  if (q.invoiceNumber)
    result = result.filter((r) => r.invoiceNumber.toLowerCase().includes(q.invoiceNumber!.toLowerCase()));
  if (q.bookingRef)
    result = result.filter((r) => (r.bookingRef || "").toLowerCase().includes(q.bookingRef!.toLowerCase()));
  if (q.ticketNo) result = result.filter((r) => (r.ticketNo || "").toLowerCase().includes(q.ticketNo!.toLowerCase()));
  if (q.passenger) result = result.filter((r) => r.passenger.toLowerCase().includes(q.passenger!.toLowerCase()));
  if (q.sector) result = result.filter((r) => (r.sector || "").toLowerCase().includes(q.sector!.toLowerCase()));
  if (q.cos) result = result.filter((r) => r.cos === q.cos);

  return result;
}

function computeSummary(rows: LedgerRow[]) {
  const globalSales = rows.reduce((s, r) => s + r.invAmount, 0);
  const consolidatedGdsCost = rows.reduce((s, r) => s + r.ticketTotal, 0);
  const consolidatedMarkupProfit = rows.reduce((s, r) => s + r.markup, 0);
  const outstandingBalance = rows.reduce((s, r) => s + r.due, 0);
  return { globalSales, consolidatedGdsCost, consolidatedMarkupProfit, outstandingBalance };
}


const r2 = (v: number) => Math.round(v * 100) / 100;

/** One line of the running customer account: invoices debit, payments credit. */
export type AccountLedgerRow = {
  date: string;
  reference: string;
  description: string;
  type: "Invoice" | "Payment" | "Receipt";
  customer: string;
  paymentStatus: string;
  debit: number;
  credit: number;
  balance: number;
};

export type AccountLedgerSummary = {
  entries: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  openingBalance: number;
};

/**
 * Running account of invoices (debit) and payments (credit), oldest first,
 * with a carried-forward balance on every line.
 */
async function buildAccountRows(): Promise<AccountLedgerRow[]> {
  const invoices = await db.select().from(schema.invoices);
  const invPayments = await db.select().from(schema.invoicePayments);
  const receipts = await db.select().from(schema.receipts);

  const invoiceById = new Map(invoices.map((i) => [i.id, i]));
  const rows: Omit<AccountLedgerRow, "balance">[] = [];

  for (const inv of invoices) {
    const status =
      inv.balanceDue <= 0 ? "PAID" : inv.paymentsReceivedTotal > 0 ? "PARTIAL" : "UNPAID";
    rows.push({
      date: inv.issueDate,
      reference: inv.invoiceNumber,
      description: inv.poNumber
        ? `Invoice raised — ${inv.customerName} (PO ${inv.poNumber})`
        : `Invoice raised — ${inv.customerName}`,
      type: "Invoice",
      customer: inv.customerName,
      paymentStatus: status,
      debit: inv.invoiceTotal,
      credit: 0,
    });
  }

  for (const p of invPayments) {
    const inv = invoiceById.get(p.invoiceId);
    rows.push({
      date: p.date,
      reference: p.reference || p.method,
      description: `Payment received — ${p.method}${inv ? ` against ${inv.invoiceNumber}` : ""}${
        p.bank ? ` · ${p.bank}` : ""
      }`,
      type: "Payment",
      customer: inv?.customerName ?? "",
      paymentStatus: "RECEIVED",
      debit: 0,
      credit: p.amount,
    });
  }

  for (const r of receipts) {
    rows.push({
      date: r.paymentDate,
      reference: r.receiptNumber,
      description: `Receipt ${r.paymentNumber} — ${r.paymentMethod}${
        r.bank ? ` · ${r.bank}` : ""
      } (${r.status})`,
      type: "Receipt",
      customer: r.customerName,
      paymentStatus: "RECEIVED",
      debit: 0,
      credit: r.amount,
    });
  }

  // Oldest first so the carried-forward balance reads like a bank statement.
  rows.sort((a, b) => (a.date === b.date ? (a.type === "Invoice" ? -1 : 1) : a.date < b.date ? -1 : 1));

  let balance = 0;
  return rows.map((r) => {
    balance = r2(balance + r.debit - r.credit);
    return { ...r, balance };
  });
}

function applyAccountFilters(rows: AccountLedgerRow[], q: Record<string, string | undefined>) {
  let result = rows;
  if (q.search) {
    const t = q.search.toLowerCase();
    result = result.filter((r) =>
      [r.reference, r.description, r.customer].some((v) => String(v).toLowerCase().includes(t))
    );
  }
  if (q.dateFrom) result = result.filter((r) => r.date >= q.dateFrom!);
  if (q.dateTo) result = result.filter((r) => r.date <= q.dateTo!);
  if (q.customer) result = result.filter((r) => r.customer === q.customer);
  if (q.type) result = result.filter((r) => r.type === q.type);
  if (q.paymentStatus) result = result.filter((r) => r.paymentStatus === q.paymentStatus);

  // Rebuild the running balance so the visible rows still add up.
  let balance = 0;
  return result.map((r) => {
    balance = r2(balance + r.debit - r.credit);
    return { ...r, balance };
  });
}

function accountSummary(rows: AccountLedgerRow[]): AccountLedgerSummary {
  const totalDebit = r2(rows.reduce((s, r) => s + r.debit, 0));
  const totalCredit = r2(rows.reduce((s, r) => s + r.credit, 0));
  return {
    entries: rows.length,
    totalDebit,
    totalCredit,
    closingBalance: r2(totalDebit - totalCredit),
    openingBalance: 0,
  };
}

export const ledger = new Hono()
  .get("/", async (c) => {
    const q = c.req.query();
    const allRows = await buildLedgerRows();
    const filtered = applyFilters(allRows, q as any);
    filtered.sort((a, b) => (a.issueDate < b.issueDate ? 1 : -1));
    return c.json({ rows: filtered, summary: computeSummary(filtered) }, 200);
  })
  .get("/account", async (c) => {
    const q = c.req.query();
    const rows = applyAccountFilters(await buildAccountRows(), q as any);
    return c.json({ rows, summary: accountSummary(rows) }, 200);
  })
  .get("/account/options", async (c) => {
    const rows = await buildAccountRows();
    const uniq = (arr: string[]) => Array.from(new Set(arr.filter(Boolean)));
    return c.json(
      {
        customers: uniq(rows.map((r) => r.customer)),
        types: ["Invoice", "Payment", "Receipt"],
        paymentStatuses: ["PAID", "PARTIAL", "UNPAID", "RECEIVED"],
      },
      200
    );
  })
  .get("/account/pdf", async (c) => {
    const q = c.req.query();
    const rows = applyAccountFilters(await buildAccountRows(), q as any);
    const buf = await renderAccountLedgerPdf(rows, accountSummary(rows), {
      customer: q.customer || null,
      dateFrom: q.dateFrom || null,
      dateTo: q.dateTo || null,
    });
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", 'inline; filename="Account-Ledger.pdf"');
    return c.body(buf as any, 200);
  })
  .get("/account/excel", async (c) => {
    const q = c.req.query();
    const rows = applyAccountFilters(await buildAccountRows(), q as any);
    const buf = await renderAccountLedgerExcel(rows, accountSummary(rows), {
      customer: q.customer || null,
      dateFrom: q.dateFrom || null,
      dateTo: q.dateTo || null,
    });
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", 'attachment; filename="Account-Ledger.xlsx"');
    return c.body(buf as any, 200);
  })
  .get("/options", async (c) => {
    const allRows = await buildLedgerRows();
    const uniq = (arr: (string | null)[]) => Array.from(new Set(arr.filter(Boolean))) as string[];
    return c.json(
      {
        customers: uniq(allRows.map((r) => r.customer)),
        airlines: uniq(allRows.map((r) => r.airline)),
        agents: uniq(allRows.map((r) => r.agent)),
        gdsList: uniq(allRows.map((r) => r.gds)),
        types: uniq(allRows.map((r) => r.type)),
        classes: uniq(allRows.map((r) => r.cos)),
      },
      200
    );
  })
  .get("/pdf", async (c) => {
    const q = c.req.query();
    const copy = q.copy === "customer" ? "customer" : "office";
    const allRows = await buildLedgerRows();
    const filtered = applyFilters(allRows, q as any);
    filtered.sort((a, b) => (a.issueDate < b.issueDate ? 1 : -1));
    const pdfBuffer = await renderLedgerPdf(filtered, computeSummary(filtered), copy);
    const name = copy === "customer" ? "Master-Sales-Ledger-Customer-Copy" : "Master-Sales-Ledger-Office-Copy";
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="${name}.pdf"`);
    return c.body(pdfBuffer as any, 200);
  })
  .get("/excel", async (c) => {
    const q = c.req.query();
    const copy = q.copy === "customer" ? "customer" : "office";
    const allRows = await buildLedgerRows();
    const filtered = applyFilters(allRows, q as any);
    filtered.sort((a, b) => (a.issueDate < b.issueDate ? 1 : -1));
    const buffer = await renderLedgerExcel(filtered, computeSummary(filtered), copy);
    const name = copy === "customer" ? "Master-Sales-Ledger-Customer-Copy" : "Master-Sales-Ledger-Office-Copy";
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="${name}.xlsx"`);
    return c.body(buffer as any, 200);
  });
