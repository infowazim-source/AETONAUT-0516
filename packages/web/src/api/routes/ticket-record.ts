import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";

const r2 = (v: number) => Math.round(v * 100) / 100;

export type TicketRecordRow = {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  poId: number | null;
  poNumber: string | null;
  issueDate: string;
  type: string;
  customer: string;
  ticketNo: string;
  passengerName: string;
  sector: string;
  baseFare: number;
  tax: number;
  ticketTotal: number;
  invAmount: number;
  /** PAID | PARTIAL | UNPAID — taken from the parent invoice. */
  paymentStatus: string;
  /** Latest payment received against the parent invoice, null when unpaid. */
  paymentDate: string | null;
};

export type TicketRecordSummary = {
  tickets: number;
  invoices: number;
  baseFare: number;
  tax: number;
  ticketTotal: number;
  invAmount: number;
};

function formatSector(sector: string | null | undefined): string {
  const codes = String(sector ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((x) => /^[A-Z]{3}$/.test(x));
  return codes.length ? codes.join("-") : String(sector ?? "");
}

/**
 * One line per ticket document on an invoice. Tickets carry no payment of their
 * own, so status and date come from the invoice they were billed on.
 */
async function buildRows(): Promise<TicketRecordRow[]> {
  const [invoices, items, inlinePayments, allocations] = await Promise.all([
    db.select().from(schema.invoices),
    db.select().from(schema.invoiceTicketItems),
    db.select().from(schema.invoicePayments),
    db.select().from(schema.receiptAllocations),
  ]);

  const invoiceById = new Map(invoices.map((i) => [i.id, i]));

  const lastPaid = new Map<number, string>();
  const consider = (invoiceId: number | null, date: string | null) => {
    if (!invoiceId || !date) return;
    const cur = lastPaid.get(invoiceId);
    if (!cur || date > cur) lastPaid.set(invoiceId, date);
  };
  for (const p of inlinePayments) consider(p.invoiceId, p.date);
  for (const a of allocations) consider(a.invoiceId, a.allocatedOn);

  const rows: TicketRecordRow[] = [];
  for (const t of items) {
    const inv = invoiceById.get(t.invoiceId);
    if (!inv || inv.status === "Cancelled") continue;
    const paymentStatus =
      inv.balanceDue <= 0.009 ? "PAID" : inv.paymentsReceivedTotal > 0 ? "PARTIAL" : "UNPAID";
    rows.push({
      id: t.id,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      poId: inv.poId ?? null,
      poNumber: inv.poNumber ?? null,
      issueDate: inv.issueDate,
      type: t.type,
      customer: inv.customerName,
      ticketNo: [t.alCode, t.ticketNo].filter(Boolean).join("-").trim(),
      passengerName: t.passengerName,
      sector: formatSector(t.sector),
      baseFare: r2(t.baseFare),
      tax: r2(t.tax),
      ticketTotal: r2(t.total),
      invAmount: r2(t.invAmount),
      paymentStatus,
      paymentDate: inv.paymentsReceivedTotal > 0 ? (lastPaid.get(inv.id) ?? null) : null,
    });
  }

  rows.sort((a, b) => {
    if (a.issueDate !== b.issueDate) return a.issueDate < b.issueDate ? 1 : -1;
    if (a.invoiceId !== b.invoiceId) return b.invoiceId - a.invoiceId;
    return a.id - b.id;
  });
  return rows;
}

function applyFilters(rows: TicketRecordRow[], q: Record<string, string | undefined>) {
  let result = rows;
  if (q.search) {
    const t = q.search.toLowerCase();
    result = result.filter((r) =>
      [r.invoiceNumber, r.poNumber ?? "", r.customer, r.ticketNo, r.passengerName, r.sector].some((v) =>
        String(v).toLowerCase().includes(t),
      ),
    );
  }
  if (q.type) result = result.filter((r) => r.type === q.type);
  if (q.paymentStatus) result = result.filter((r) => r.paymentStatus === q.paymentStatus);
  if (q.dateFrom) result = result.filter((r) => r.issueDate >= q.dateFrom!);
  if (q.dateTo) result = result.filter((r) => r.issueDate <= q.dateTo!);
  return result;
}

function summarise(rows: TicketRecordRow[]): TicketRecordSummary {
  return {
    tickets: rows.length,
    invoices: new Set(rows.map((r) => r.invoiceId)).size,
    baseFare: r2(rows.reduce((s, r) => s + r.baseFare, 0)),
    tax: r2(rows.reduce((s, r) => s + r.tax, 0)),
    ticketTotal: r2(rows.reduce((s, r) => s + r.ticketTotal, 0)),
    invAmount: r2(rows.reduce((s, r) => s + r.invAmount, 0)),
  };
}

export const ticketRecord = new Hono().get("/", async (c) => {
  const rows = applyFilters(await buildRows(), c.req.query());
  return c.json({ rows, summary: summarise(rows) }, 200);
});
