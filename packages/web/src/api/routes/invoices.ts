import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, asc, desc, inArray } from "drizzle-orm";
import { renderInvoicePdf } from "../pdf/render";
import { zipSync } from "fflate";
import { reserveInvoiceNumber } from "../lib/numbering";
import {
  invoiceLinkedPayments,
  recomputeInvoiceTotals,
  summarisePayments,
} from "../services/payment-links";

async function generateInvoiceNumber(issueDate?: string | null) {
  return reserveInvoiceNumber(issueDate);
}

/** AL code guard: uppercase, letters + digits only, max 3 characters. */
function sanitizeAlCode(v: any): string | null {
  const cleaned = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
  return cleaned || null;
}

// Calendar-date-only "today", matching the convention used across
// due-payments.ts / payment-links.ts. Comparing this as a plain ISO string
// against a due date (also YYYY-MM-DD) avoids the classic bug of comparing
// Date objects, where a due date of "today" carries a midnight timestamp
// that is always earlier than the current time-of-day and so wrongly
// reads as already overdue.
const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Overdue is a balance/due-date fact, not a payment-progress label: any
 * invoice with a remaining balance whose due date has passed is Overdue,
 * even if it has a partial payment against it. Only when it is not yet
 * due do we fall back to Partial vs Sent.
 */
function computeStatus(balanceDue: number, dueDate: string, paymentsReceivedTotal: number) {
  if (balanceDue <= 0) return "Paid";
  if (dueDate && dueDate.slice(0, 10) < todayIso()) return "Overdue";
  if (paymentsReceivedTotal > 0) return "Partial";
  return "Sent";
}

/**
 * The stored `status` column is a write-time snapshot and goes stale the
 * moment a due date quietly passes without anyone re-saving the invoice.
 * Every read path recomputes the *displayed* status live from the same
 * balance/due-date rule so "Overdue" always reflects today, not the last
 * edit. Draft/Cancelled are terminal states and are never overridden.
 */
export function liveStatus<T extends { status: string; balanceDue: number; dueDate: string | null; paymentsReceivedTotal: number }>(
  row: T
): string {
  if (row.status === "Draft" || row.status === "Cancelled") return row.status;
  const balance = Number(row.balanceDue ?? 0);
  if (balance <= 0.004) return "Paid";
  if (row.dueDate && row.dueDate.slice(0, 10) < todayIso()) return "Overdue";
  if (Number(row.paymentsReceivedTotal ?? 0) > 0) return "Partial";
  return "Sent";
}

function buildTicketItemRow(item: any, invoiceId: number, idx: number) {
  const baseFare = Number(item.baseFare || 0);
  const commPercent = Number(item.commPercent || 0);
  const commAmount = Number((baseFare * commPercent) / 100);
  // Net Fare = Base Fare + Com Amt — the Com % sign sets the direction
  // (100,000 @ -7% -> 93,000; @ +7% -> 107,000).
  const netFare = Math.round((baseFare + commAmount) * 100) / 100;
  const tax = Number(item.tax || 0);
  const bAddons = Number(item.bAddons || 0);
  const otherServices = Number(item.otherServices || 0);
  const voidFee = Number(item.voidFee || 0);
  const markup = Number(item.markup || 0);
  // Allow explicit total override, else mirror the Ticket Items Detailed Ledger
  // "Total" (net fare + tax + markup + void fee). Balance Payable is a
  // supplier-side figure and is never billed on the invoice.
  const total =
    item.total !== undefined && item.total !== null && item.total !== ""
      ? Number(item.total)
      : netFare + tax + markup + voidFee;
  const invAmount = total + bAddons + otherServices;

  return {
    invoiceId,
    pnr: item.pnr ?? null,
    alCode: item.alCode ?? null,
    ticketNo: item.ticketNo ?? null,
    passengerName: item.passengerName,
    sector: item.sector ?? null,
    airline: sanitizeAlCode(item.airline),
    cos: item.cos ?? null,
    type: item.type ?? "Ticket",
    baseFare,
    commPercent,
    commAmount,
    netFare,
    tax,
    total,
    bAddons,
    otherServices,
    voidFee,
    markup,
    invAmount,
    bspStatus: item.bspStatus ?? "OPEN",
    sortOrder: idx,
  };
}

/** Normalise one baggage & add-on line coming from the client. */
function buildBaggageItemRow(item: any, invoiceId: number, idx: number) {
  const price = Number(item.price || 0);
  const tax = Number(item.tax || 0);
  const serviceFee = Number(item.serviceFee || 0);
  const total =
    item.total !== undefined && item.total !== null && item.total !== ""
      ? Number(item.total)
      : price + tax + serviceFee;
  return {
    invoiceId,
    type: item.type ?? "Extra Baggage",
    description: item.description ?? null,
    passengerName: item.passengerName ?? null,
    refNumber: item.refNumber ?? null,
    note: item.note ?? null,
    price,
    tax,
    serviceFee,
    total,
    sortOrder: idx,
  };
}

async function logAudit(entry: {
  invoiceId: number | null;
  invoiceNumber: string;
  customerName?: string | null;
  action: string;
  performedBy?: string;
  reason?: string | null;
  detail?: string | null;
}) {
  await db.insert(schema.invoiceAuditLog).values({
    invoiceId: entry.invoiceId,
    invoiceNumber: entry.invoiceNumber,
    customerName: entry.customerName ?? null,
    action: entry.action,
    performedBy: entry.performedBy ?? "Admin User",
    reason: entry.reason ?? null,
    detail: entry.detail ?? null,
  });
}

export type BroughtForwardRow = {
  id: number;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  invoiceTotal: number;
  paymentsReceivedTotal: number;
  balanceDue: number;
};

/**
 * BALANCE BROUGHT FORWARD — every earlier invoice of the same customer that still
 * carries an outstanding balance. "Earlier" means an older issue date, or the same
 * issue date with a lower id, so the ordering is always deterministic.
 */
async function loadBroughtForward(invoice: {
  id: number;
  customerId: number | null;
  customerName: string;
  issueDate: string;
}) {
  const siblings = await db
    .select()
    .from(schema.invoices)
    .where(
      invoice.customerId
        ? eq(schema.invoices.customerId, invoice.customerId)
        : eq(schema.invoices.customerName, invoice.customerName)
    );

  const rows: BroughtForwardRow[] = siblings
    .filter((r) => r.id !== invoice.id)
    .filter((r) => Number(r.balanceDue ?? 0) > 0.004)
    .filter((r) => r.status !== "Cancelled")
    .filter((r) => {
      const a = String(r.issueDate ?? "").slice(0, 10);
      const b = String(invoice.issueDate ?? "").slice(0, 10);
      return a < b || (a === b && r.id < invoice.id);
    })
    .sort((x, y) =>
      String(x.issueDate).localeCompare(String(y.issueDate)) || x.id - y.id
    )
    .map((r) => ({
      id: r.id,
      invoiceNumber: r.invoiceNumber,
      issueDate: r.issueDate,
      dueDate: r.dueDate,
      invoiceTotal: Number(r.invoiceTotal ?? 0),
      paymentsReceivedTotal: Number(r.paymentsReceivedTotal ?? 0),
      balanceDue: Number(r.balanceDue ?? 0),
    }));

  const total = Math.round(rows.reduce((s, r) => s + r.balanceDue, 0) * 100) / 100;
  return { rows, total, count: rows.length };
}

async function loadFullInvoice(id: number) {
  const [invoice] = await db
    .select()
    .from(schema.invoices)
    .where(eq(schema.invoices.id, id));
  if (!invoice) return null;

  const ticketItems = await db
    .select()
    .from(schema.invoiceTicketItems)
    .where(eq(schema.invoiceTicketItems.invoiceId, id));

  const baggageItems = await db
    .select()
    .from(schema.invoiceBaggageItems)
    .where(eq(schema.invoiceBaggageItems.invoiceId, id));

  const serviceItems = await db
    .select()
    .from(schema.invoiceServiceItems)
    .where(eq(schema.invoiceServiceItems.invoiceId, id));

  const payments = await db
    .select()
    .from(schema.invoicePayments)
    .where(eq(schema.invoicePayments.invoiceId, id));

  const bankAccountsList = await db.select().from(schema.bankAccounts);

  // Unified PAYMENTS RECEIVED feed: invoice payments + PO lines + receipt
  // set-offs (PAY-xxxxxx) + Daily Cash Flow entries linked to this invoice.
  const linkedPayments = await invoiceLinkedPayments(id);
  const paymentsSummary = summarisePayments(linkedPayments);

  const broughtForward = await loadBroughtForward(invoice);
  const bfIncluded = invoice.showBroughtForward ? broughtForward.total : 0;
  const totalBalanceDue = Math.round((Number(invoice.balanceDue ?? 0) + bfIncluded) * 100) / 100;

  return {
    invoice: { ...invoice, status: liveStatus(invoice) },
    broughtForward: { ...broughtForward, included: bfIncluded, totalBalanceDue },
    ticketItems,
    baggageItems,
    serviceItems,
    payments,
    linkedPayments,
    paymentsSummary,
    bankAccounts: bankAccountsList,
  };
}

export const invoices = new Hono()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.invoices)
      .orderBy(asc(schema.invoices.issueDate), asc(schema.invoices.id));
    const live = rows.map((r) => ({ ...r, status: liveStatus(r) }));
    return c.json({ invoices: live }, 200);
  })
  .get("/next-number", async (c) => {
    const invoiceNumber = await generateInvoiceNumber();
    return c.json({ invoiceNumber }, 200);
  })
  // Bulk download: every selected invoice is rendered as its OWN PDF, never merged.
  // One invoice  -> Invoice_<invoiceNumber>.pdf
  // Several      -> Selected_Invoices.zip containing one Invoice_<invoiceNumber>.pdf each
  // Registered before "/:id" so the literal path is not swallowed by the id parameter route.
  .get("/bulk-pdf", async (c) => {
    const raw = c.req.query("ids") ?? "";
    const ids = raw
      .split(",")
      .map((v) => Number(v.trim()))
      .filter((v) => Number.isFinite(v) && v > 0);
    if (ids.length === 0) return c.json({ error: "No invoice ids provided" }, 400);
    if (ids.length > 200) return c.json({ error: "Too many invoices selected (max 200)" }, 400);

    const loaded = [];
    for (const id of ids) {
      const data = await loadFullInvoice(id);
      if (data) loaded.push(data);
    }
    if (loaded.length === 0) return c.json({ error: "Not found" }, 404);

    /** Invoice_INV-000125.pdf — filesystem-safe, invoice number preserved. */
    const pdfName = (invoiceNumber: string) =>
      `Invoice_${String(invoiceNumber || "Unnumbered").replace(/[\\/:*?"<>|]/g, "-").trim()}.pdf`;

    // Single selection: stream that one invoice PDF straight back.
    if (loaded.length === 1) {
      const pdfBuffer = await renderInvoicePdf(loaded[0]);
      c.header("Content-Type", "application/pdf");
      c.header("Content-Disposition", `attachment; filename="${pdfName(loaded[0].invoice.invoiceNumber)}"`);
      return c.body(pdfBuffer as any, 200);
    }

    // Several selections: one separate PDF per invoice, bundled into a ZIP.
    const entries: Record<string, Uint8Array> = {};
    for (const data of loaded) {
      const pdfBuffer = await renderInvoicePdf(data);
      let name = pdfName(data.invoice.invoiceNumber);
      // Guard against two invoices sharing a number — never overwrite an entry.
      if (entries[name]) {
        let n = 2;
        while (entries[name.replace(/\.pdf$/, `_${n}.pdf`)]) n++;
        name = name.replace(/\.pdf$/, `_${n}.pdf`);
      }
      entries[name] = new Uint8Array(pdfBuffer);
    }

    const zipped = zipSync(entries, { level: 6 });
    c.header("Content-Type", "application/zip");
    c.header("Content-Disposition", `attachment; filename="Selected_Invoices.zip"`);
    return c.body(zipped as any, 200);
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const data = await loadFullInvoice(id);
    if (!data) return c.json({ error: "Not found" }, 404);
    return c.json(data, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();

    const ticketSubtotal = (body.ticketItems ?? []).reduce(
      (sum: number, item: any) => sum + Number(item.total || 0),
      0
    );
    const baggageTotal = (body.baggageItems ?? []).reduce(
      (sum: number, item: any) =>
        sum +
        (item.total !== undefined && item.total !== null && item.total !== ""
          ? Number(item.total)
          : Number(item.price || 0) + Number(item.tax || 0) + Number(item.serviceFee || 0)),
      0
    );
    const otherServicesTotal = (body.serviceItems ?? []).reduce(
      (sum: number, item: any) => sum + Number(item.total || 0),
      0
    );
    const invoiceTotal = ticketSubtotal + baggageTotal + otherServicesTotal;
    const paymentsReceivedTotal = (body.payments ?? []).reduce(
      (sum: number, p: any) => sum + Number(p.amount || 0),
      0
    );
    const balanceDue = invoiceTotal - paymentsReceivedTotal;

    const invoiceNumber = body.invoiceNumber || (await generateInvoiceNumber(body.issueDate));

    const [invoice] = await db
      .insert(schema.invoices)
      .values({
        invoiceNumber,
        poId: body.poId ?? null,
        poNumber: body.poNumber ?? null,
        customerId: body.customerId ?? null,
        customerName: body.customerName,
        customerCompany: body.customerCompany ?? null,
        customerAddress: body.customerAddress ?? null,
        customerPhone: body.customerPhone ?? null,
        customerEmail: body.customerEmail ?? null,
        contactName: body.contactName ?? null,
        customerRemark: body.customerRemark ?? null,
        customerNotes: body.customerNotes ?? null,
        pnr: body.pnr ?? null,
        gds: body.gds ?? null,
        agent: body.agent ?? null,
        bookingRef: body.bookingRef ?? null,
        issueDate: body.issueDate,
        dueDate: body.dueDate,
        ticketSubtotal,
        baggageTotal,
        otherServicesTotal,
        invoiceTotal,
        paymentsReceivedTotal,
        balanceDue,
        status: computeStatus(balanceDue, body.dueDate, paymentsReceivedTotal),
        showBroughtForward: body.showBroughtForward ?? false,
        billToFields: body.billToFields ?? "name,company,address",
        cardSurchargeNote: body.cardSurchargeNote,
      })
      .returning();

    if (body.ticketItems?.length) {
      await db.insert(schema.invoiceTicketItems).values(
        body.ticketItems.map((item: any, idx: number) => buildTicketItemRow(item, invoice.id, idx))
      );
    }

    if (body.baggageItems?.length) {
      await db.insert(schema.invoiceBaggageItems).values(
        body.baggageItems.map((item: any, idx: number) => buildBaggageItemRow(item, invoice.id, idx))
      );
    }

    if (body.serviceItems?.length) {
      await db.insert(schema.invoiceServiceItems).values(
        body.serviceItems.map((item: any, idx: number) => ({
          invoiceId: invoice.id,
          serviceType: item.serviceType,
          description: item.description,
          passengerName: item.passengerName ?? null,
          detail: item.detail ?? null,
          total: Number(item.total || 0),
          sortOrder: idx,
        }))
      );
    }

    if (body.payments?.length) {
      await db.insert(schema.invoicePayments).values(
        body.payments.map((p: any) => ({
          invoiceId: invoice.id,
          date: p.date,
          bank: p.bank ?? null,
          method: p.method,
          reference: p.reference ?? null,
          amount: Number(p.amount || 0),
          remark: p.remark ?? null,
        }))
      );
    }

    if (body.poId) {
      await db
        .update(schema.purchaseOrders)
        .set({ status: "Invoiced" })
        .where(eq(schema.purchaseOrders.id, body.poId));
    }

    await logAudit({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      action: "Created",
      detail: `Invoice created — Total LKR ${invoiceTotal.toFixed(2)}`,
    });

    return c.json({ invoice }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();

    const ticketSubtotal = (body.ticketItems ?? []).reduce(
      (sum: number, item: any) => sum + Number(item.total || 0),
      0
    );
    const baggageTotal = (body.baggageItems ?? []).reduce(
      (sum: number, item: any) =>
        sum +
        (item.total !== undefined && item.total !== null && item.total !== ""
          ? Number(item.total)
          : Number(item.price || 0) + Number(item.tax || 0) + Number(item.serviceFee || 0)),
      0
    );
    const otherServicesTotal = (body.serviceItems ?? []).reduce(
      (sum: number, item: any) => sum + Number(item.total || 0),
      0
    );
    const invoiceTotal = ticketSubtotal + baggageTotal + otherServicesTotal;
    const paymentsReceivedTotal = (body.payments ?? []).reduce(
      (sum: number, p: any) => sum + Number(p.amount || 0),
      0
    );
    const balanceDue = invoiceTotal - paymentsReceivedTotal;

    const [invoice] = await db
      .update(schema.invoices)
      .set({
        poId: body.poId ?? null,
        poNumber: body.poNumber ?? null,
        customerId: body.customerId ?? null,
        customerName: body.customerName,
        customerCompany: body.customerCompany ?? null,
        customerAddress: body.customerAddress ?? null,
        customerPhone: body.customerPhone ?? null,
        customerEmail: body.customerEmail ?? null,
        contactName: body.contactName ?? null,
        customerRemark: body.customerRemark ?? null,
        customerNotes: body.customerNotes ?? null,
        pnr: body.pnr ?? null,
        gds: body.gds ?? null,
        agent: body.agent ?? null,
        bookingRef: body.bookingRef ?? null,
        issueDate: body.issueDate,
        dueDate: body.dueDate,
        ticketSubtotal,
        baggageTotal,
        otherServicesTotal,
        invoiceTotal,
        paymentsReceivedTotal,
        balanceDue,
        status: computeStatus(balanceDue, body.dueDate, paymentsReceivedTotal),
        showBroughtForward: body.showBroughtForward ?? false,
        billToFields: body.billToFields ?? "name,company,address",
        cardSurchargeNote: body.cardSurchargeNote,
        updatedAt: new Date(),
      })
      .where(eq(schema.invoices.id, id))
      .returning();

    await db.delete(schema.invoiceTicketItems).where(eq(schema.invoiceTicketItems.invoiceId, id));
    await db.delete(schema.invoiceBaggageItems).where(eq(schema.invoiceBaggageItems.invoiceId, id));
    await db.delete(schema.invoiceServiceItems).where(eq(schema.invoiceServiceItems.invoiceId, id));
    await db.delete(schema.invoicePayments).where(eq(schema.invoicePayments.invoiceId, id));

    if (body.ticketItems?.length) {
      await db.insert(schema.invoiceTicketItems).values(
        body.ticketItems.map((item: any, idx: number) => buildTicketItemRow(item, id, idx))
      );
    }
    if (body.baggageItems?.length) {
      await db.insert(schema.invoiceBaggageItems).values(
        body.baggageItems.map((item: any, idx: number) => buildBaggageItemRow(item, id, idx))
      );
    }
    if (body.serviceItems?.length) {
      await db.insert(schema.invoiceServiceItems).values(
        body.serviceItems.map((item: any, idx: number) => ({
          invoiceId: id,
          serviceType: item.serviceType,
          description: item.description,
          passengerName: item.passengerName ?? null,
          detail: item.detail ?? null,
          total: Number(item.total || 0),
          sortOrder: idx,
        }))
      );
    }
    if (body.payments?.length) {
      await db.insert(schema.invoicePayments).values(
        body.payments.map((p: any) => ({
          invoiceId: id,
          date: p.date,
          bank: p.bank ?? null,
          method: p.method,
          reference: p.reference ?? null,
          amount: Number(p.amount || 0),
          remark: p.remark ?? null,
        }))
      );
    }

    // Re-apply every credit source (receipt set-offs, cash register) after the
    // inline payment rows were replaced above.
    const totals = await recomputeInvoiceTotals(id, invoiceTotal);

    await logAudit({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      action: "Updated",
      detail: `Invoice updated — Total LKR ${invoiceTotal.toFixed(2)}, Balance Due LKR ${(
        totals?.balanceDue ?? balanceDue
      ).toFixed(2)}`,
    });

    const [fresh] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
    return c.json({ invoice: fresh ?? invoice }, 200);
  })
  /** Per-invoice show/hide switch for the BALANCE BROUGHT FORWARD block. */
  .patch("/:id/brought-forward", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const show = Boolean(body.show);
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
    if (!invoice) return c.json({ error: "Not found" }, 404);

    await db
      .update(schema.invoices)
      .set({ showBroughtForward: show, updatedAt: new Date() })
      .where(eq(schema.invoices.id, id));

    const bf = await loadBroughtForward(invoice);
    await logAudit({
      invoiceId: id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      action: "Updated",
      detail: `Balance Brought Forward ${show ? "shown on" : "hidden from"} the invoice — ${
        bf.count
      } earlier unpaid invoice(s), LKR ${bf.total.toFixed(2)}`,
    });

    return c.json(
      {
        ok: true,
        showBroughtForward: show,
        broughtForward: {
          ...bf,
          included: show ? bf.total : 0,
          totalBalanceDue:
            Math.round((Number(invoice.balanceDue ?? 0) + (show ? bf.total : 0)) * 100) / 100,
        },
      },
      200
    );
  })
  .post("/:id/payments", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
    if (!invoice) return c.json({ error: "Not found" }, 404);

    await db.insert(schema.invoicePayments).values({
      invoiceId: id,
      date: body.date,
      bank: body.bank ?? null,
      method: body.method,
      reference: body.reference ?? null,
      amount: Number(body.amount || 0),
      remark: body.remark ?? null,
    });

    // Credits come from invoice payments, PO lines, receipt set-offs and the cash register.
    const totals = await recomputeInvoiceTotals(id);
    const paymentsReceivedTotal = totals?.paymentsReceivedTotal ?? 0;
    const balanceDue = totals?.balanceDue ?? invoice.invoiceTotal;
    const [updated] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));

    await logAudit({
      invoiceId: id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      action: "Payment Recorded",
      detail: `${body.method} payment of LKR ${Number(body.amount || 0).toFixed(2)} on ${body.date}`,
    });

    return c.json({ invoice: updated }, 201);
  })
  .post("/:id/duplicate", async (c) => {
    const id = Number(c.req.param("id"));
    const data = await loadFullInvoice(id);
    if (!data) return c.json({ error: "Not found" }, 404);

    const invoiceNumber = await generateInvoiceNumber();
    const today = new Date().toISOString().slice(0, 10);

    const [newInvoice] = await db
      .insert(schema.invoices)
      .values({
        invoiceNumber,
        poId: data.invoice.poId,
        poNumber: data.invoice.poNumber,
        customerId: data.invoice.customerId,
        customerName: data.invoice.customerName,
        customerCompany: data.invoice.customerCompany,
        customerAddress: data.invoice.customerAddress,
        customerPhone: data.invoice.customerPhone,
        customerEmail: data.invoice.customerEmail,
        contactName: data.invoice.contactName,
        customerRemark: data.invoice.customerRemark,
        customerNotes: data.invoice.customerNotes,
        pnr: data.invoice.pnr,
        gds: data.invoice.gds,
        agent: data.invoice.agent,
        bookingRef: data.invoice.bookingRef,
        issueDate: today,
        dueDate: today,
        ticketSubtotal: data.invoice.ticketSubtotal,
        baggageTotal: data.invoice.baggageTotal,
        otherServicesTotal: data.invoice.otherServicesTotal,
        invoiceTotal: data.invoice.invoiceTotal,
        paymentsReceivedTotal: 0,
        balanceDue: data.invoice.invoiceTotal,
        status: "Draft",
        showBroughtForward: data.invoice.showBroughtForward ?? false,
        billToFields: data.invoice.billToFields ?? "name,company,address",
        cardSurchargeNote: data.invoice.cardSurchargeNote,
      })
      .returning();

    if (data.ticketItems.length) {
      await db.insert(schema.invoiceTicketItems).values(
        data.ticketItems.map((item, idx) => ({
          invoiceId: newInvoice.id,
          pnr: item.pnr,
          alCode: item.alCode,
          ticketNo: item.ticketNo,
          passengerName: item.passengerName,
          sector: item.sector,
          airline: item.airline,
          cos: item.cos,
          type: item.type,
          baseFare: item.baseFare,
          commPercent: item.commPercent,
          commAmount: item.commAmount,
          netFare: item.netFare,
          tax: item.tax,
          total: item.total,
          bAddons: item.bAddons,
          otherServices: item.otherServices,
          voidFee: item.voidFee,
          markup: item.markup,
          invAmount: item.invAmount,
          bspStatus: item.bspStatus,
          sortOrder: idx,
        }))
      );
    }
    if (data.baggageItems.length) {
      await db.insert(schema.invoiceBaggageItems).values(
        data.baggageItems.map((item, idx) => ({
          invoiceId: newInvoice.id,
          type: item.type,
          description: item.description,
          passengerName: item.passengerName,
          refNumber: item.refNumber,
          note: item.note,
          price: item.price,
          tax: item.tax,
          serviceFee: item.serviceFee,
          total: item.total,
          sortOrder: idx,
        }))
      );
    }
    if (data.serviceItems.length) {
      await db.insert(schema.invoiceServiceItems).values(
        data.serviceItems.map((item, idx) => ({
          invoiceId: newInvoice.id,
          serviceType: item.serviceType,
          description: item.description,
          passengerName: item.passengerName,
          detail: item.detail,
          total: item.total,
          sortOrder: idx,
        }))
      );
    }

    await logAudit({
      invoiceId: newInvoice.id,
      invoiceNumber: newInvoice.invoiceNumber,
      customerName: newInvoice.customerName,
      action: "Duplicated",
      detail: `Duplicated from ${data.invoice.invoiceNumber}`,
    });

    return c.json({ invoice: newInvoice }, 201);
  })
  .get("/:id/audit", async (c) => {
    const id = Number(c.req.param("id"));
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
    const invoiceNumber = invoice?.invoiceNumber;
    const entries = await db
      .select()
      .from(schema.invoiceAuditLog)
      .where(invoiceNumber ? eq(schema.invoiceAuditLog.invoiceNumber, invoiceNumber) : eq(schema.invoiceAuditLog.invoiceId, id))
      .orderBy(desc(schema.invoiceAuditLog.createdAt));
    return c.json({ auditLog: entries }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    let reason = "User Selected";
    let paymentAction = "Delete Payments Also";
    try {
      const body = await c.req.json();
      if (body?.reason) reason = body.reason;
      if (body?.paymentAction) paymentAction = body.paymentAction;
    } catch {}

    const data = await loadFullInvoice(id);
    if (!data) return c.json({ error: "Not found" }, 404);

    const now = new Date();
    const timeStr = now.toTimeString().slice(0, 5);
    const dateStr = now
      .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" })
      .replace(/ /g, "")
      .toUpperCase();

    await logAudit({
      invoiceId: null, // survives after cascade delete removes the invoice row
      invoiceNumber: data.invoice.invoiceNumber,
      customerName: data.invoice.customerName,
      action: "Deleted",
      reason,
      detail: `Deleted By: Admin User | Deleted Date: ${dateStr} | Deleted Time: ${timeStr} | Payments: ${paymentAction} | Invoice Total LKR ${data.invoice.invoiceTotal.toFixed(2)} | Linked ticket items: ${data.ticketItems.length}, baggage items: ${data.baggageItems.length}, service items: ${data.serviceItems.length}, payments: ${data.payments.length}`,
    });

    await db.delete(schema.invoices).where(eq(schema.invoices.id, id));
    return c.json({ ok: true }, 200);
  })
  .get("/:id/pdf", async (c) => {
    const id = Number(c.req.param("id"));
    const data = await loadFullInvoice(id);
    if (!data) return c.json({ error: "Not found" }, 404);
    const pdfBuffer = await renderInvoicePdf(data);
    c.header("Content-Type", "application/pdf");
    c.header(
      "Content-Disposition",
      `inline; filename="${data.invoice.invoiceNumber}.pdf"`
    );
    return c.body(pdfBuffer as any, 200);
  });
