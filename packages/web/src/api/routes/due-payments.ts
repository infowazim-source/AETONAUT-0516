import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderDuePaymentsPdf } from "../pdf/due-payments-render";
import { renderDuePaymentsExcel } from "../excel/due-payments-excel";

const r2 = (v: number) => Math.round(v * 100) / 100;
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Whole days between two ISO dates (b - a). */
function daysBetween(a: string, b: string) {
  const from = new Date(`${a}T00:00:00Z`).getTime();
  const to = new Date(`${b}T00:00:00Z`).getTime();
  if (isNaN(from) || isNaN(to)) return 0;
  return Math.round((to - from) / 86400000);
}

export const AGING_BUCKETS = ["Not Yet Due", "1-30 Days", "31-60 Days", "61-90 Days", "90+ Days"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

function bucketFor(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return "Not Yet Due";
  if (daysOverdue <= 30) return "1-30 Days";
  if (daysOverdue <= 60) return "31-60 Days";
  if (daysOverdue <= 90) return "61-90 Days";
  return "90+ Days";
}

export type DuePaymentRow = {
  invoiceId: number;
  invoiceNumber: string;
  poId: number | null;
  poNumber: string | null;
  issueDate: string;
  dueDate: string;
  customerId: number | null;
  customer: string;
  customerCompany: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  passengers: string;
  invoiceTotal: number;
  paid: number;
  due: number;
  daysOverdue: number;
  /** Negative when the invoice is not due yet. */
  daysToDue: number;
  agingBucket: AgingBucket;
  /** Overdue | Due Today | Upcoming */
  dueStatus: string;
  invoiceStatus: string;
  lastPaymentDate: string | null;
  lastPaymentAmount: number;
  lastPaymentMethod: string | null;
};

export type DuePaymentsSummary = {
  invoices: number;
  customers: number;
  totalInvoiced: number;
  totalPaid: number;
  totalDue: number;
  overdueAmount: number;
  overdueCount: number;
  dueTodayAmount: number;
  upcomingAmount: number;
  oldestDueDate: string | null;
  averageDaysOverdue: number;
  buckets: { bucket: AgingBucket; invoices: number; amount: number }[];
  byCustomer: { customer: string; invoices: number; due: number; oldestDueDate: string | null; maxDaysOverdue: number }[];
  byDay: { date: string; invoices: number; amount: number }[];
};

/**
 * Every invoice still carrying a balance, turned into a receivables line with
 * aging. Sourced from invoices + both payment channels (inline invoice payments
 * and receipt set-offs) so the paid figure always matches the invoice ledger.
 */
async function buildDueRows(): Promise<DuePaymentRow[]> {
  const [invoices, customers, ticketItems, inlinePayments, allocations, receipts] = await Promise.all([
    db.select().from(schema.invoices),
    db.select().from(schema.customers),
    db.select().from(schema.invoiceTicketItems),
    db.select().from(schema.invoicePayments),
    db.select().from(schema.receiptAllocations),
    db.select().from(schema.receipts),
  ]);

  const customerById = new Map(customers.map((c) => [c.id, c]));
  const receiptById = new Map(receipts.map((r) => [r.id, r]));

  const paxByInvoice = new Map<number, string[]>();
  for (const t of ticketItems) {
    const list = paxByInvoice.get(t.invoiceId) ?? [];
    if (t.passengerName) list.push(t.passengerName);
    paxByInvoice.set(t.invoiceId, list);
  }

  // Latest money received per invoice, across both channels.
  type Last = { date: string; amount: number; method: string | null };
  const lastByInvoice = new Map<number, Last>();
  const consider = (invoiceId: number | null, entry: Last) => {
    if (!invoiceId || !entry.date) return;
    const current = lastByInvoice.get(invoiceId);
    if (!current || entry.date >= current.date) lastByInvoice.set(invoiceId, entry);
  };
  for (const p of inlinePayments) {
    consider(p.invoiceId, { date: p.date, amount: p.amount, method: p.method });
  }
  for (const a of allocations) {
    const rc = receiptById.get(a.receiptId);
    consider(a.invoiceId, {
      date: a.allocatedOn,
      amount: a.amountApplied,
      method: rc ? `${rc.paymentMethod} · ${rc.receiptNumber}` : "Receipt set-off",
    });
  }

  const today = todayIso();
  const rows: DuePaymentRow[] = [];

  for (const inv of invoices) {
    if (inv.status === "Cancelled") continue;
    const due = r2(inv.balanceDue);
    if (due <= 0.009) continue;

    const dueDate = inv.dueDate || inv.issueDate;
    const daysOverdue = Math.max(0, daysBetween(dueDate, today));
    const daysToDue = daysBetween(today, dueDate);
    const customer = inv.customerId ? customerById.get(inv.customerId) : undefined;
    const last = lastByInvoice.get(inv.id) ?? null;
    const pax = paxByInvoice.get(inv.id) ?? [];

    rows.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      poId: inv.poId ?? null,
      poNumber: inv.poNumber ?? null,
      issueDate: inv.issueDate,
      dueDate,
      customerId: inv.customerId ?? null,
      customer: inv.customerName || customer?.name || "Walk-in Customer",
      customerCompany: inv.customerCompany ?? customer?.company ?? null,
      customerPhone: inv.customerPhone ?? customer?.phone ?? null,
      customerEmail: inv.customerEmail ?? customer?.email ?? null,
      passengers: pax.length ? `${pax[0]}${pax.length > 1 ? ` +${pax.length - 1}` : ""}` : "—",
      invoiceTotal: r2(inv.invoiceTotal),
      paid: r2(inv.paymentsReceivedTotal),
      due,
      daysOverdue,
      daysToDue,
      agingBucket: bucketFor(daysOverdue),
      dueStatus: daysOverdue > 0 ? "Overdue" : daysToDue === 0 ? "Due Today" : "Upcoming",
      invoiceStatus: inv.status,
      lastPaymentDate: last?.date ?? null,
      lastPaymentAmount: last ? r2(last.amount) : 0,
      lastPaymentMethod: last?.method ?? null,
    });
  }

  // Oldest due date first (ascending), then largest exposure inside a day.
  rows.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    if (b.due !== a.due) return b.due - a.due;
    return a.invoiceNumber < b.invoiceNumber ? -1 : 1;
  });
  return rows;
}

function applyDueFilters(rows: DuePaymentRow[], q: Record<string, string | undefined>) {
  let result = rows;
  if (q.search) {
    const t = q.search.toLowerCase();
    result = result.filter((r) =>
      [r.invoiceNumber, r.poNumber ?? "", r.customer, r.customerCompany ?? "", r.passengers].some((v) =>
        String(v).toLowerCase().includes(t),
      ),
    );
  }
  if (q.customer) result = result.filter((r) => r.customer === q.customer);
  if (q.bucket) result = result.filter((r) => r.agingBucket === q.bucket);
  if (q.dueStatus) result = result.filter((r) => r.dueStatus === q.dueStatus);
  if (q.invoiceStatus) result = result.filter((r) => r.invoiceStatus === q.invoiceStatus);
  if (q.dateFrom) result = result.filter((r) => r.dueDate >= q.dateFrom!);
  if (q.dateTo) result = result.filter((r) => r.dueDate <= q.dateTo!);
  if (q.minDue) {
    const min = Number(q.minDue);
    if (!isNaN(min)) result = result.filter((r) => r.due >= min);
  }
  if (q.minDaysOverdue) {
    const min = Number(q.minDaysOverdue);
    if (!isNaN(min)) result = result.filter((r) => r.daysOverdue >= min);
  }
  if (q.overdueOnly === "true") result = result.filter((r) => r.daysOverdue > 0);
  return result;
}

function dueSummary(rows: DuePaymentRow[]): DuePaymentsSummary {
  const overdue = rows.filter((r) => r.daysOverdue > 0);

  const bucketMap = new Map<AgingBucket, { invoices: number; amount: number }>();
  for (const b of AGING_BUCKETS) bucketMap.set(b, { invoices: 0, amount: 0 });
  for (const r of rows) {
    const entry = bucketMap.get(r.agingBucket)!;
    entry.invoices += 1;
    entry.amount = r2(entry.amount + r.due);
  }

  const custMap = new Map<string, { invoices: number; due: number; oldestDueDate: string | null; maxDaysOverdue: number }>();
  for (const r of rows) {
    const entry = custMap.get(r.customer) ?? { invoices: 0, due: 0, oldestDueDate: null, maxDaysOverdue: 0 };
    entry.invoices += 1;
    entry.due = r2(entry.due + r.due);
    if (!entry.oldestDueDate || r.dueDate < entry.oldestDueDate) entry.oldestDueDate = r.dueDate;
    entry.maxDaysOverdue = Math.max(entry.maxDaysOverdue, r.daysOverdue);
    custMap.set(r.customer, entry);
  }

  const dayMap = new Map<string, { invoices: number; amount: number }>();
  for (const r of rows) {
    const entry = dayMap.get(r.dueDate) ?? { invoices: 0, amount: 0 };
    entry.invoices += 1;
    entry.amount = r2(entry.amount + r.due);
    dayMap.set(r.dueDate, entry);
  }

  return {
    invoices: rows.length,
    customers: custMap.size,
    totalInvoiced: r2(rows.reduce((s, r) => s + r.invoiceTotal, 0)),
    totalPaid: r2(rows.reduce((s, r) => s + r.paid, 0)),
    totalDue: r2(rows.reduce((s, r) => s + r.due, 0)),
    overdueAmount: r2(overdue.reduce((s, r) => s + r.due, 0)),
    overdueCount: overdue.length,
    dueTodayAmount: r2(rows.filter((r) => r.dueStatus === "Due Today").reduce((s, r) => s + r.due, 0)),
    upcomingAmount: r2(rows.filter((r) => r.dueStatus === "Upcoming").reduce((s, r) => s + r.due, 0)),
    oldestDueDate: rows.length ? rows.reduce((m, r) => (r.dueDate < m ? r.dueDate : m), rows[0]!.dueDate) : null,
    averageDaysOverdue: overdue.length
      ? Math.round(overdue.reduce((s, r) => s + r.daysOverdue, 0) / overdue.length)
      : 0,
    buckets: AGING_BUCKETS.map((bucket) => ({ bucket, ...bucketMap.get(bucket)! })),
    byCustomer: [...custMap.entries()]
      .map(([customer, v]) => ({ customer, ...v }))
      .sort((a, b) => b.due - a.due),
    // Ascending: earliest due date first.
    byDay: [...dayMap.entries()]
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

const metaFrom = (q: Record<string, string | undefined>) => ({
  customer: q.customer || null,
  bucket: q.bucket || null,
  dueStatus: q.dueStatus || null,
  dateFrom: q.dateFrom || null,
  dateTo: q.dateTo || null,
});

export const duePayments = new Hono()
  .get("/", async (c) => {
    const q = c.req.query();
    const rows = applyDueFilters(await buildDueRows(), q);
    return c.json({ rows, summary: dueSummary(rows), asOf: todayIso() }, 200);
  })
  .get("/options", async (c) => {
    const rows = await buildDueRows();
    const uniq = (arr: (string | null)[]) => Array.from(new Set(arr.filter(Boolean))).sort() as string[];
    return c.json(
      {
        customers: uniq(rows.map((r) => r.customer)),
        buckets: [...AGING_BUCKETS],
        dueStatuses: ["Overdue", "Due Today", "Upcoming"],
        invoiceStatuses: uniq(rows.map((r) => r.invoiceStatus)),
      },
      200,
    );
  })
  .get("/pdf", async (c) => {
    const q = c.req.query();
    const rows = applyDueFilters(await buildDueRows(), q);
    const buf = await renderDuePaymentsPdf(rows, dueSummary(rows), { ...metaFrom(q), asOf: todayIso() });
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", 'inline; filename="Due-Payments-Report.pdf"');
    return c.body(buf as any, 200);
  })
  .get("/excel", async (c) => {
    const q = c.req.query();
    const rows = applyDueFilters(await buildDueRows(), q);
    const buf = await renderDuePaymentsExcel(rows, dueSummary(rows), { ...metaFrom(q), asOf: todayIso() });
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", 'attachment; filename="Due-Payments-Report.xlsx"');
    return c.body(buf as any, 200);
  });
