/**
 * PAYMENT LINK RESOLVER
 * ---------------------------------------------------------------------------
 * One deal (Purchase Order -> Invoice) can be settled from four places:
 *
 *   1. invoicePayments  source "Manual"  — recorded directly on the invoice
 *   2. invoicePayments  source "PO"      — mirror of poPayments (PO builder)
 *   3. receiptAllocations                — Payments & Receipts set-off (PAY-000001)
 *   4. cashbookEntries                   — Daily Cash Flow & Cash Register
 *
 * Nothing is duplicated in the database: this module resolves the unified
 * list at read time so the invoice "PAYMENTS RECEIVED" block and the purchase
 * order "PAYMENT DETAILS" block always show every linked payment, and the
 * invoice paid / balance figures are computed from exactly the same rows.
 */
import { eq } from "drizzle-orm";
import { db } from "../database";
import * as schema from "../database/schema";

const r2 = (v: number) => Math.round(v * 100) / 100;
const todayIso = () => new Date().toISOString().slice(0, 10);

/** PO payment types that move money IN (customer side) rather than OUT. */
export const PO_RECEIVED_TYPES = ["Customer Payment", "Advance", "Deposit", "Cheque Collection"];

export type PaymentSource = "Invoice" | "Purchase Order" | "Receipt" | "Cash Register";

export type LinkedPayment = {
  key: string;
  /** PAY-000001 for receipts, cashbook document number, or the invoice/PO doc. */
  paymentNumber: string | null;
  documentNumber: string | null;
  date: string;
  method: string;
  bank: string | null;
  reference: string | null;
  amount: number;
  direction: "in" | "out";
  source: PaymentSource;
  sourceLabel: string;
  remark: string | null;
  /** Drill-down ids. */
  invoiceId: number | null;
  invoiceNumber: string | null;
  poId: number | null;
  poNumber: string | null;
  receiptId: number | null;
  cashbookEntryId: number | null;
  /** Only rows owned by the record itself can be edited in place. */
  editable: boolean;
};

function cashbookRowIsLive(e: typeof schema.cashbookEntries.$inferSelect) {
  return e.status !== "Void";
}

/* ==========================================================================
 * INVOICE — everything credited against an invoice
 * ========================================================================*/

export async function invoiceLinkedPayments(invoiceId: number): Promise<LinkedPayment[]> {
  const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!invoice) return [];

  const [inline, allocations, allReceipts, cashRows] = await Promise.all([
    db.select().from(schema.invoicePayments).where(eq(schema.invoicePayments.invoiceId, invoiceId)),
    db.select().from(schema.receiptAllocations).where(eq(schema.receiptAllocations.invoiceId, invoiceId)),
    db.select().from(schema.receipts),
    db.select().from(schema.cashbookEntries),
  ]);
  const receiptById = new Map(allReceipts.map((r) => [r.id, r]));

  const rows: LinkedPayment[] = [];

  // 1 + 2 — payments held on the invoice itself (incl. the PO mirror rows).
  for (const p of inline) {
    const fromPo = p.source === "PO";
    rows.push({
      key: `IP-${p.id}`,
      paymentNumber: fromPo ? invoice.poNumber : invoice.invoiceNumber,
      documentNumber: fromPo ? invoice.poNumber : invoice.invoiceNumber,
      date: p.date,
      method: p.method,
      bank: p.bank ?? null,
      reference: p.reference ?? null,
      amount: r2(p.amount),
      direction: "in",
      source: fromPo ? "Purchase Order" : "Invoice",
      sourceLabel: fromPo ? `Purchase Order ${invoice.poNumber ?? ""}`.trim() : "Recorded on invoice",
      remark: p.remark ?? null,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      poId: invoice.poId ?? null,
      poNumber: invoice.poNumber ?? null,
      receiptId: null,
      cashbookEntryId: null,
      editable: !fromPo,
    });
  }

  // 3 — Payments & Receipts set-off lines (PAY-000001).
  for (const a of allocations) {
    const rec = receiptById.get(a.receiptId);
    rows.push({
      key: `RA-${a.id}`,
      paymentNumber: rec?.paymentNumber ?? null,
      documentNumber: rec?.receiptNumber ?? null,
      date: a.allocatedOn || rec?.paymentDate || todayIso(),
      method: rec?.paymentMethod ?? "Cash",
      bank: rec?.bank ?? null,
      reference: rec?.referenceNumber ?? null,
      amount: r2(a.amountApplied),
      direction: "in",
      source: "Receipt",
      sourceLabel: `Payments & Receipts ${rec?.receiptNumber ?? ""}`.trim(),
      remark: a.note ?? rec?.remark ?? null,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      poId: invoice.poId ?? null,
      poNumber: invoice.poNumber ?? null,
      receiptId: a.receiptId,
      cashbookEntryId: null,
      editable: false,
    });
  }

  // 4 — Cash register entries pointed at this invoice (or at its purchase order).
  for (const e of cashRows) {
    if (!cashbookRowIsLive(e) || e.direction === "out") continue;
    const hitsInvoice =
      e.linkedModule === "Invoice" &&
      (e.linkedRecordId === invoice.id || e.linkedRecordNumber === invoice.invoiceNumber);
    const hitsPo =
      e.linkedModule === "Purchase Order" &&
      invoice.poId != null &&
      (e.linkedRecordId === invoice.poId || e.linkedRecordNumber === invoice.poNumber);
    if (!hitsInvoice && !hitsPo) continue;
    rows.push({
      key: `CB-${e.id}`,
      paymentNumber: e.documentNumber,
      documentNumber: e.documentNumber,
      date: e.date,
      method: e.paymentMethod,
      bank: e.account ?? null,
      reference: e.referenceCode ?? null,
      amount: r2(e.amount),
      direction: "in",
      source: "Cash Register",
      sourceLabel: `Daily Cash Flow ${e.documentNumber}`,
      remark: e.remarks ?? null,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      poId: invoice.poId ?? null,
      poNumber: invoice.poNumber ?? null,
      receiptId: null,
      cashbookEntryId: e.id,
      editable: false,
    });
  }

  rows.sort((a, b) => (a.date === b.date ? a.key.localeCompare(b.key) : a.date < b.date ? -1 : 1));
  return rows;
}

/**
 * Single source of truth for an invoice's paid / balance / status.
 * Every module that touches money must call this after writing.
 */
export async function recomputeInvoiceTotals(invoiceId: number, invoiceTotalOverride?: number) {
  const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!invoice) return null;

  const invoiceTotal = invoiceTotalOverride ?? invoice.invoiceTotal;
  const rows = await invoiceLinkedPayments(invoiceId);
  const paymentsReceivedTotal = r2(rows.reduce((s, p) => s + p.amount, 0));
  const balanceDue = r2(invoiceTotal - paymentsReceivedTotal);

  // Overdue = balance > 0 AND due date before today. That is a balance/due-date
  // fact and takes priority over "Partial" — a partially-paid invoice past its
  // due date is Overdue, not stuck at Partial forever.
  let status = invoice.status;
  if (status !== "Cancelled") {
    if (balanceDue <= 0.009) status = "Paid";
    else if (invoice.dueDate && invoice.dueDate < todayIso()) status = "Overdue";
    else if (paymentsReceivedTotal > 0.009) status = "Partial";
    else status = invoice.status === "Draft" ? "Draft" : "Sent";
  }

  await db
    .update(schema.invoices)
    .set({ paymentsReceivedTotal, balanceDue, status, updatedAt: new Date() })
    .where(eq(schema.invoices.id, invoiceId));

  return { paymentsReceivedTotal, balanceDue, status, rows };
}

/* ==========================================================================
 * PURCHASE ORDER — its own payment lines plus everything settled downstream
 * ========================================================================*/

export async function poLinkedPayments(poId: number): Promise<LinkedPayment[]> {
  const [po] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, poId));
  if (!po) return [];

  const [own, invoicesForPo, cashRows] = await Promise.all([
    db.select().from(schema.poPayments).where(eq(schema.poPayments.poId, poId)),
    db.select().from(schema.invoices).where(eq(schema.invoices.poId, poId)),
    db.select().from(schema.cashbookEntries),
  ]);

  const rows: LinkedPayment[] = [];

  // Payment lines captured inside the PO builder.
  for (const p of own) {
    const isIn = PO_RECEIVED_TYPES.includes(p.paymentType ?? "");
    rows.push({
      key: `PP-${p.id}`,
      paymentNumber: po.poNumber,
      documentNumber: po.poNumber,
      date: p.date,
      method: p.mode ?? "Bank Transfer",
      bank: p.bankAccount ?? null,
      reference: p.referenceNo ?? null,
      amount: r2(p.amount),
      direction: isIn ? "in" : "out",
      source: "Purchase Order",
      sourceLabel: `${p.paymentType ?? "Payment"} (PO line)`,
      remark: p.remark ?? null,
      invoiceId: invoicesForPo[0]?.id ?? null,
      invoiceNumber: po.invoiceNumber ?? invoicesForPo[0]?.invoiceNumber ?? null,
      poId: po.id,
      poNumber: po.poNumber,
      receiptId: null,
      cashbookEntryId: null,
      editable: true,
    });
  }

  // Everything credited against the invoice(s) generated from this PO —
  // receipts and cash-register entries included. The PO mirror rows are
  // skipped because the PO lines above already represent them.
  for (const inv of invoicesForPo) {
    const invRows = await invoiceLinkedPayments(inv.id);
    for (const r of invRows) {
      if (r.source === "Purchase Order") continue;
      rows.push({ ...r, poId: po.id, poNumber: po.poNumber });
    }
  }

  // Cash register entries pointed straight at the PO (supplier settlements etc.).
  for (const e of cashRows) {
    if (!cashbookRowIsLive(e)) continue;
    const hits =
      (e.linkedModule === "Purchase Order" ||
        e.linkedModule === "Supplier Payment" ||
        e.linkedModule === "BSP Settlement") &&
      (e.linkedRecordId === po.id || e.linkedRecordNumber === po.poNumber);
    if (!hits) continue;
    // Inflows against the PO already arrived through the invoice pass above.
    if (e.direction !== "out" && invoicesForPo.length > 0) continue;
    rows.push({
      key: `CB-${e.id}`,
      paymentNumber: e.documentNumber,
      documentNumber: e.documentNumber,
      date: e.date,
      method: e.paymentMethod,
      bank: e.account ?? null,
      reference: e.referenceCode ?? null,
      amount: r2(e.amount),
      direction: e.direction === "out" ? "out" : "in",
      source: "Cash Register",
      sourceLabel: `Daily Cash Flow ${e.documentNumber}`,
      remark: e.remarks ?? null,
      invoiceId: null,
      invoiceNumber: po.invoiceNumber ?? null,
      poId: po.id,
      poNumber: po.poNumber,
      receiptId: null,
      cashbookEntryId: e.id,
      editable: false,
    });
  }

  rows.sort((a, b) => (a.date === b.date ? a.key.localeCompare(b.key) : a.date < b.date ? -1 : 1));
  return rows;
}

export function summarisePayments(rows: LinkedPayment[]) {
  const received = r2(rows.filter((r) => r.direction === "in").reduce((s, r) => s + r.amount, 0));
  const paidOut = r2(rows.filter((r) => r.direction === "out").reduce((s, r) => s + r.amount, 0));
  return { count: rows.length, received, paidOut };
}

/** Recompute every invoice attached to a purchase order. */
export async function recomputeInvoicesForPo(poId: number) {
  const list = await db.select().from(schema.invoices).where(eq(schema.invoices.poId, poId));
  for (const inv of list) await recomputeInvoiceTotals(inv.id);
  return list.length;
}
