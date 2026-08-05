import { db } from "../database";
import * as schema from "../database/schema";

/** Split an ISO date (YYYY-MM-DD) into padded day / month / 2-digit year parts. */
function parts(dateIso?: string | null) {
  const d = dateIso ? new Date(dateIso) : new Date();
  const safe = isNaN(d.getTime()) ? new Date() : d;
  return {
    dd: String(safe.getDate()).padStart(2, "0"),
    mm: String(safe.getMonth() + 1).padStart(2, "0"),
    yy: String(safe.getFullYear()).slice(2),
  };
}

const PO_RE = /^AT-\d{2}-\d{2}-\d{2}-(\d{5})$/;
const INV_RE = /^INV-AT\d{6}-(\d{5})$/;

/**
 * PO Number — AT-DD-MM-YY-NNNNN (e.g. AT-01-01-26-00001).
 * The running number is a single global sequence that keeps incrementing
 * regardless of the date part.
 */
export async function nextPoNumber(issueDate?: string | null) {
  const { dd, mm, yy } = parts(issueDate);
  const rows = await db.select({ poNumber: schema.purchaseOrders.poNumber }).from(schema.purchaseOrders);
  let max = 0;
  for (const r of rows) {
    const m = PO_RE.exec(r.poNumber ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `AT-${dd}-${mm}-${yy}-${String(max + 1).padStart(5, "0")}`;
}

/**
 * Invoice Number — INV-ATDDMMYY-NNNNN (e.g. INV-AT010126-00001).
 * Running number is one global sequence continuing across dates.
 */
export async function nextInvoiceNumber(issueDate?: string | null) {
  const { dd, mm, yy } = parts(issueDate);
  const rows = await db.select({ invoiceNumber: schema.invoices.invoiceNumber }).from(schema.invoices);
  let max = 0;
  for (const r of rows) {
    const m = INV_RE.exec(r.invoiceNumber ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `INV-AT${dd}${mm}${yy}-${String(max + 1).padStart(5, "0")}`;
}

export async function poNumberExists(poNumber: string, exceptId?: number) {
  const rows = await db
    .select({ id: schema.purchaseOrders.id, poNumber: schema.purchaseOrders.poNumber })
    .from(schema.purchaseOrders);
  return rows.some((r) => r.poNumber === poNumber && r.id !== exceptId);
}

export async function invoiceNumberExists(invoiceNumber: string) {
  const rows = await db.select({ invoiceNumber: schema.invoices.invoiceNumber }).from(schema.invoices);
  return rows.some((r) => r.invoiceNumber === invoiceNumber);
}

/** Reserve a PO number that is guaranteed free right now. */
export async function reservePoNumber(issueDate?: string | null) {
  let candidate = await nextPoNumber(issueDate);
  let guard = 0;
  while ((await poNumberExists(candidate)) && guard < 50) {
    const m = PO_RE.exec(candidate);
    const next = (m ? Number(m[1]) : 0) + 1;
    candidate = `${candidate.slice(0, candidate.lastIndexOf("-") + 1)}${String(next).padStart(5, "0")}`;
    guard += 1;
  }
  return candidate;
}

/** Reserve an invoice number that is guaranteed free right now. */
export async function reserveInvoiceNumber(issueDate?: string | null) {
  let candidate = await nextInvoiceNumber(issueDate);
  let guard = 0;
  while ((await invoiceNumberExists(candidate)) && guard < 50) {
    const m = INV_RE.exec(candidate);
    const next = (m ? Number(m[1]) : 0) + 1;
    candidate = `${candidate.slice(0, candidate.lastIndexOf("-") + 1)}${String(next).padStart(5, "0")}`;
    guard += 1;
  }
  return candidate;
}

/** Statuses in which the PO number is frozen and can no longer be edited. */
export const LOCKED_PO_STATUSES = ["Issued", "Completed", "Invoiced"];

export function isPoNumberLocked(status?: string | null) {
  return LOCKED_PO_STATUSES.includes(String(status ?? ""));
}
