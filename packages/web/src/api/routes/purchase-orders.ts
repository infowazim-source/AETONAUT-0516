import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, desc, asc } from "drizzle-orm";
import { renderPoPdf } from "../pdf/po-render";
import { zipSync } from "fflate";
import {
  reservePoNumber,
  reserveInvoiceNumber,
  poNumberExists,
  isPoNumberLocked,
} from "../lib/numbering";
import { poLinkedPayments, recomputeInvoiceTotals, summarisePayments } from "../services/payment-links";

const num = (v: any) => (v === undefined || v === null || v === "" ? 0 : Number(v) || 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Recompute every derived money field for one ticket row. */
/** PNR guard: uppercase alphanumerics only, max 12 chars. */
/** AL code guard: uppercase, letters + digits only, max 3 characters. */
function sanitizeAlCode(v: any): string | null {
  const cleaned = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
  return cleaned || null;
}

function sanitizePnr(v: any): string | null {
  const out = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  return out === "" ? null : out;
}

/** Segment counter: CMB-MAA = 1, CMB-MAA-CMB = 2, CMB/DXB/LHR/DXB/CMB = 4. */
function countSegments(sector: any): number {
  const codes = String(sector ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((x) => /^[A-Z]{3}$/.test(x));
  return Math.max(0, codes.length - 1);
}

function computeTicket(item: any, poId: number, idx: number) {
  const baseFare = num(item.baseFare);
  const commPercent = num(item.commPercent);
  const commAmount = r2((baseFare * commPercent) / 100);
  // The Com % sign sets the direction of the commission:
  //   100,000 @ -7% -> Com Amt -7,000 -> Net Fare  93,000
  //   100,000 @ +7% -> Com Amt +7,000 -> Net Fare 107,000
  const netFare = r2(baseFare + commAmount);
  // Tax lines, when present, are authoritative over the manual tax field, and
  // the Tax column carries the T/Tax Amount (tax after its own Com %).
  const taxLines = (item.taxLines ?? []) as any[];
  const netTaxTotal = r2(
    taxLines.reduce((s: number, x: any) => s + num(x.amount) + r2((num(x.amount) * num(x.commPercent)) / 100), 0)
  );
  const tax = taxLines.length > 0 ? netTaxTotal : num(item.tax);
  const voidFee = num(item.voidFee);
  const markup = num(item.markup);
  const balancePayable = r2(netFare + tax + voidFee);
  // Combined Ticket Total = Net Payable (Supplier) + Markup.
  const lineTotal = r2(balancePayable + markup);
  return {
    poId,
    paxType: item.paxType ?? "Adult",
    alCode: item.alCode ?? null,
    documentNo: item.documentNo ?? null,
    sector: item.sector ?? null,
    passengerName: item.passengerName ?? null,
    airline: sanitizeAlCode(item.airline),
    gds: item.gds ?? null,
    segmentCount: countSegments(item.sector),
    cos: item.cos ?? "Economy",
    baseFare,
    commPercent,
    commAmount,
    netFare,
    tax,
    balancePayable,
    voidFee,
    markup,
    lineTotal,
    ticketStatus: item.ticketStatus ?? "New Issue",
    sortOrder: idx,
  };
}

function computeTax(t: any, poId: number, paxIndex: number, idx: number) {
  const amount = num(t.amount);
  const commPercent = num(t.commPercent);
  const commAmount = r2((amount * commPercent) / 100);
  return {
    poId,
    ticketItemId: null as number | null,
    paxIndex,
    taxCode: (t.taxCode ?? "").toUpperCase(),
    amount,
    commPercent,
    commAmount,
    // T/Tax Amount = Tax + Com Amt (the Com % sign sets the direction).
    netTax: r2(amount + commAmount),
    sortOrder: idx,
  };
}

function computeBaggage(b: any, poId: number, idx: number) {
  const price = num(b.price);
  const tax = num(b.tax);
  const serviceFee = num(b.serviceFee);
  return {
    poId,
    type: b.type ?? "Extra Baggage",
    description: b.description ?? null,
    passengerRef: b.passengerRef ?? null,
    refNumber: b.refNumber ?? null,
    note: b.note ?? null,
    price,
    tax,
    serviceFee,
    lineTotal: r2(price + tax + serviceFee),
    sortOrder: idx,
  };
}

function computeService(s: any, poId: number, idx: number) {
  const price = num(s.price);
  const tax = num(s.tax);
  const otherFee = num(s.otherFee);
  const serviceFee = num(s.serviceFee);
  return {
    poId,
    type: s.type ?? "Visa Processing",
    description: s.description ?? null,
    passengerName: s.passengerName ?? null,
    refNumber: s.refNumber ?? null,
    price,
    tax,
    otherFee,
    serviceFee,
    lineTotal: r2(price + tax + otherFee + serviceFee),
    sortOrder: idx,
  };
}

function computePayment(p: any, poId: number, idx: number) {
  const amount = num(p.amount);
  const ccFeePercent = num(p.ccFeePercent);
  const ccFeeAmount = p.ccFeeAmount !== undefined && p.ccFeeAmount !== null && p.ccFeeAmount !== ""
    ? num(p.ccFeeAmount)
    : r2((amount * ccFeePercent) / 100);
  return {
    poId,
    date: p.date,
    paymentType: p.paymentType ?? "Customer Payment",
    mode: p.mode ?? "Bank Transfer",
    bankAccount: p.bankAccount ?? null,
    referenceNo: p.referenceNo ?? null,
    amount,
    ccFeePercent,
    ccFeeAmount,
    netAmount: r2(amount - ccFeeAmount),
    remark: p.remark ?? null,
    sortOrder: idx,
  };
}

/** Roll the child rows up into the PO's financial audit summary. */
function rollUp(
  tickets: ReturnType<typeof computeTicket>[],
  taxes: ReturnType<typeof computeTax>[],
  baggage: ReturnType<typeof computeBaggage>[],
  services: ReturnType<typeof computeService>[],
  payments: ReturnType<typeof computePayment>[]
) {
  const baseFareTotal = r2(tickets.reduce((s, t) => s + t.baseFare, 0));
  // Commission Taken keeps the Com % sign.
  const commissionTotal = r2(
    tickets.reduce((s, t) => s + t.commAmount, 0) + taxes.reduce((s, t) => s + t.commAmount, 0)
  );
  const markupTotal = r2(tickets.reduce((s, t) => s + t.markup, 0));
  const ticketTaxTotal = r2(tickets.reduce((s, t) => s + t.tax, 0));
  const taxTotal = ticketTaxTotal;
  const voidFeeTotal = r2(tickets.reduce((s, t) => s + t.voidFee, 0));
  const baggageTotal = r2(baggage.reduce((s, b) => s + b.lineTotal, 0));
  const otherServicesTotal = r2(services.reduce((s, x) => s + x.lineTotal, 0));
  const combinedTicketTotal = r2(tickets.reduce((s, t) => s + t.lineTotal, 0));
  const netPayableSupplier = r2(tickets.reduce((s, t) => s + t.balancePayable, 0));
  const grandTotalCustomer = r2(combinedTicketTotal + baggageTotal + otherServicesTotal);
  const serviceProfit = r2(
    baggage.reduce((s, b) => s + b.serviceFee, 0) + services.reduce((s, x) => s + x.serviceFee, 0)
  );
  /**
   * Profit / Loss is never entered manually — it is the signed Markup total
   * from the Ticket Items Detailed Ledger. Positive = PROFIT, negative = LOSS.
   */
  const profitTotal = markupTotal;
  const totalReceived = r2(
    payments.filter((p) => p.paymentType === "Customer Payment" || p.paymentType === "Advance" || p.paymentType === "Deposit")
      .reduce((s, p) => s + p.amount, 0)
  );
  const totalPaid = r2(
    payments.filter((p) => p.paymentType === "Supplier Payment" || p.paymentType === "BSP Settlement" || p.paymentType === "Refund")
      .reduce((s, p) => s + p.amount, 0)
  );
  return {
    baseFareTotal,
    commissionTotal,
    markupTotal,
    taxTotal,
    baggageTotal,
    otherServicesTotal,
    voidFeeTotal,
    combinedTicketTotal,
    netPayableSupplier,
    grandTotalCustomer,
    profitTotal,
    totalReceived,
    totalPaid,
    outstandingDebt: r2(grandTotalCustomer - totalReceived),
    segmentCount: tickets.reduce((s, t) => s + (t.segmentCount ?? 0), 0),
  };
}

function poHeaderFields(body: any) {
  return {
    customerId: body.customerId ? Number(body.customerId) : null,
    customerName: body.customerName ?? null,
    customerCode: body.customerCode ?? null,
    customerPhone: body.customerPhone ?? null,
    contactName: body.contactName ?? null,
    customerRemark: body.customerRemark ?? null,
    customerNotes: body.customerNotes ?? null,
    pnr: sanitizePnr(body.pnr),
    bookingPnr: sanitizePnr(body.bookingPnr),
    notes: body.notes ?? null,
    targetService: body.targetService ?? "Ticket Issue",
    airlineSelection: body.airlineSelection ?? null,
    carrierSupplier: body.carrierSupplier ?? null,
    gds: body.gds ?? null,
    bookingAgent: body.bookingAgent ?? null,
    bookingPurpose: body.bookingPurpose ?? "Ticket Issue",
    issueDate: body.issueDate ?? null,
    dueDate: body.dueDate ?? null,
    useCustomDueDate: !!body.useCustomDueDate,
    invoiceNumber: body.invoiceNumber ?? null,
    postBspStockRegister: body.postBspStockRegister ?? true,
    postSegmentCenter: body.postSegmentCenter ?? true,
    postTicketSalesLedger: body.postTicketSalesLedger ?? true,
    postBspSettlementLedger: body.postBspSettlementLedger ?? true,
    baseCurrency: body.baseCurrency ?? "LKR",
    gdsItinerary: body.gdsItinerary ?? null,
  };
}

async function replaceChildren(poId: number, body: any) {
  const tickets = (body.ticketItems ?? []).map((t: any, i: number) => computeTicket(t, poId, i));
  const taxes: ReturnType<typeof computeTax>[] = [];
  (body.ticketItems ?? []).forEach((t: any, pi: number) => {
    (t.taxLines ?? []).forEach((tx: any, i: number) => {
      if (!tx.taxCode && !num(tx.amount)) return;
      taxes.push(computeTax(tx, poId, pi, i));
    });
  });
  const baggage = (body.baggageItems ?? []).map((b: any, i: number) => computeBaggage(b, poId, i));
  const services = (body.otherServices ?? []).map((s: any, i: number) => computeService(s, poId, i));
  const payments = (body.payments ?? [])
    .filter((p: any) => p.date)
    .map((p: any, i: number) => computePayment(p, poId, i));
  const passengers = (body.passengers ?? []).map((p: any, i: number) => ({
    poId,
    ticketItemId: null as number | null,
    travellerName: p.travellerName ?? null,
    nationality: p.nationality ?? null,
    surname: p.surname ?? null,
    givenName: p.givenName ?? null,
    passportNumber: p.passportNumber ?? null,
    issuingCountry: p.issuingCountry ?? null,
    dateOfBirth: p.dateOfBirth ?? null,
    gender: p.gender ?? null,
    passportExpiry: p.passportExpiry ?? null,
    passportType: p.passportType ?? "Regular",
    placeOfIssue: p.placeOfIssue ?? null,
    passportIssueDate: p.passportIssueDate ?? null,
    passportScanKey: p.passportScanKey ?? null,
    passportRemarks: p.passportRemarks ?? null,
    identityDocType: p.identityDocType ?? "National ID",
    nationalId: p.nationalId ?? null,
    secondaryDocType: p.secondaryDocType ?? null,
    secondaryDocNumber: p.secondaryDocNumber ?? null,
    frequentFlyerAirline: p.frequentFlyerAirline ?? null,
    frequentFlyerNumber: p.frequentFlyerNumber ?? null,
    visaNumber: p.visaNumber ?? null,
    identityScanKey: p.identityScanKey ?? null,
    identityRemarks: p.identityRemarks ?? null,
    sortOrder: i,
  }));

  await db.delete(schema.poTicketTaxes).where(eq(schema.poTicketTaxes.poId, poId));
  await db.delete(schema.poTicketItems).where(eq(schema.poTicketItems.poId, poId));
  await db.delete(schema.poBaggageItems).where(eq(schema.poBaggageItems.poId, poId));
  await db.delete(schema.poOtherServices).where(eq(schema.poOtherServices.poId, poId));
  await db.delete(schema.poPassengers).where(eq(schema.poPassengers.poId, poId));
  await db.delete(schema.poPayments).where(eq(schema.poPayments.poId, poId));

  let inserted: any[] = [];
  if (tickets.length) inserted = await db.insert(schema.poTicketItems).values(tickets).returning();
  if (taxes.length) {
    const linked = taxes.map((t) => ({ ...t, ticketItemId: inserted[t.paxIndex]?.id ?? null }));
    await db.insert(schema.poTicketTaxes).values(linked);
  }
  if (baggage.length) await db.insert(schema.poBaggageItems).values(baggage);
  if (services.length) await db.insert(schema.poOtherServices).values(services);
  if (passengers.length) await db.insert(schema.poPassengers).values(passengers);
  if (payments.length) await db.insert(schema.poPayments).values(payments);

  return rollUp(tickets, taxes, baggage, services, payments);
}

async function loadFull(id: number) {
  const [po] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
  if (!po) return null;
  const [ticketItems, taxLines, baggageItems, otherServices, passengers, payments] = await Promise.all([
    db.select().from(schema.poTicketItems).where(eq(schema.poTicketItems.poId, id)).orderBy(asc(schema.poTicketItems.sortOrder)),
    db.select().from(schema.poTicketTaxes).where(eq(schema.poTicketTaxes.poId, id)).orderBy(asc(schema.poTicketTaxes.sortOrder)),
    db.select().from(schema.poBaggageItems).where(eq(schema.poBaggageItems.poId, id)).orderBy(asc(schema.poBaggageItems.sortOrder)),
    db.select().from(schema.poOtherServices).where(eq(schema.poOtherServices.poId, id)).orderBy(asc(schema.poOtherServices.sortOrder)),
    db.select().from(schema.poPassengers).where(eq(schema.poPassengers.poId, id)).orderBy(asc(schema.poPassengers.sortOrder)),
    db.select().from(schema.poPayments).where(eq(schema.poPayments.poId, id)).orderBy(asc(schema.poPayments.sortOrder)),
  ]);
  return {
    ...po,
    ticketItems: ticketItems.map((t) => ({
      ...t,
      taxLines: taxLines.filter((x) => x.ticketItemId === t.id),
    })),
    baggageItems,
    otherServices,
    passengers,
    payments,
  };
}

type FullPo = NonNullable<Awaited<ReturnType<typeof loadFull>>>;

const RECEIVED_TYPES = ["Customer Payment", "Advance", "Deposit", "Cheque Collection"];

/**
 * Single source of truth for translating a purchase order into invoice data.
 * Used both when the invoice is first issued and on every later PO save, so a
 * changed PO always leaves the invoice, its line items and its payments in sync.
 */
async function buildInvoicePayload(full: FullPo) {
  const issueDate = full.issueDate ?? new Date().toISOString().slice(0, 10);
  const dueDate = full.dueDate ?? issueDate;

  let customer: typeof schema.customers.$inferSelect | undefined;
  if (full.customerId) {
    [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, full.customerId));
  }

  // ---- Baggage & add-ons ----------------------------------------------------
  // Every baggage record is mirrored onto the invoice as its own section between
  // the air tickets and the other services, so nothing is hidden inside a ticket
  // line and the master sales ledger sees each add-on individually.
  const baggageTotal = r2(full.baggageItems.reduce((s2, b) => s2 + b.lineTotal, 0));

  const ticketSubtotal = r2(
    full.ticketItems.reduce((s2, t) => s2 + t.netFare + t.tax + t.markup + t.voidFee, 0),
  );
  const otherServicesTotal = r2(full.otherServices.reduce((s2, x) => s2 + x.lineTotal, 0));
  const invoiceTotal = r2(ticketSubtotal + baggageTotal + otherServicesTotal);
  const received = full.payments.filter((p) => RECEIVED_TYPES.includes(p.paymentType ?? ""));

  const header = {
    poId: full.id,
    poNumber: full.poNumber,
    customerId: full.customerId ?? null,
    customerName: full.customerName ?? customer?.name ?? "Walk-in Customer",
    customerCompany: customer?.company ?? null,
    customerAddress: customer?.address ?? null,
    customerPhone: full.customerPhone || customer?.phone || null,
    customerEmail: customer?.email ?? null,
    contactName: full.contactName ?? null,
    customerRemark: full.customerRemark ?? null,
    customerNotes: full.customerNotes ?? null,
    pnr: full.pnr ?? null,
    gds: full.gds ?? null,
    agent: full.bookingAgent ?? null,
    bookingRef: full.bookingPnr ?? null,
    issueDate,
    dueDate,
    ticketSubtotal,
    baggageTotal,
    otherServicesTotal,
    invoiceTotal,
  };

  const ticketRows = (invoiceId: number) =>
    full.ticketItems.map((t, idx) => {
      // Baggage lives in its own invoice section now — never folded into a ticket.
      const bAddons = 0;
      // The invoice line TOTAL mirrors the Ticket Items Detailed Ledger "Total"
      // column (net fare + tax + markup + void fee) — never the supplier-side
      // Balance Payable, which stays internal to the purchase order.
      const total = r2(t.netFare + t.tax + t.markup + t.voidFee);
      return {
        invoiceId,
        pnr: full.pnr ?? null,
        alCode: t.alCode ?? null,
        ticketNo: t.documentNo ?? null,
        passengerName: t.passengerName || "PASSENGER",
        sector: t.sector ?? null,
        // No header fallback — a blank AL on the ticket stays blank on the invoice.
        airline: sanitizeAlCode(t.airline),
        cos: t.cos ?? null,
        type: t.ticketStatus === "Void" ? "Void" : t.ticketStatus === "Refund" ? "Refund" : "Ticket",
        baseFare: t.baseFare,
        commPercent: t.commPercent,
        commAmount: t.commAmount,
        netFare: t.netFare,
        tax: t.tax,
        total,
        bAddons,
        otherServices: 0,
        voidFee: t.voidFee,
        markup: t.markup,
        invAmount: r2(total + bAddons),
        bspStatus: "OPEN",
        sortOrder: idx,
      };
    });

  const serviceRows = (invoiceId: number) =>
    full.otherServices.map((s2, idx) => ({
      invoiceId,
      serviceType: s2.type ?? "Other",
      description: s2.description ?? s2.type ?? "Service",
      passengerName: s2.passengerName ?? null,
      detail: s2.refNumber ?? null,
      total: r2(s2.lineTotal),
      sortOrder: idx,
    }));

  const baggageRows = (invoiceId: number) =>
    full.baggageItems.map((b, idx) => ({
      invoiceId,
      type: b.type ?? "Extra Baggage",
      description: b.description ?? null,
      passengerName: b.passengerRef ?? null,
      refNumber: b.refNumber ?? null,
      note: b.note ?? null,
      price: b.price,
      tax: b.tax,
      serviceFee: b.serviceFee,
      total: r2(b.lineTotal),
      sortOrder: idx,
    }));

  const paymentRows = (invoiceId: number) =>
    received.map((p) => ({
      invoiceId,
      date: p.date,
      bank: p.bankAccount ?? null,
      method: p.mode ?? "Bank Transfer",
      reference: p.referenceNo ?? null,
      amount: p.amount,
      remark: p.remark ?? null,
      source: "PO",
    }));

  return { header, ticketRows, baggageRows, serviceRows, paymentRows, invoiceTotal, issueDate };
}

/** Re-total an invoice from every credit source: invoice payments + receipt allocations. */
async function retotalInvoice(invoiceId: number, invoiceTotal: number) {
  const totals = await recomputeInvoiceTotals(invoiceId, invoiceTotal);
  return (
    totals ?? { paymentsReceivedTotal: 0, balanceDue: r2(invoiceTotal), status: "Sent" }
  );
}

/**
 * AUTOMATION FLOW — when a PO reaches ISSUED status an invoice is generated
 * instantly, numbered INV-ATDDMMYY-NNNNN and hard-linked back to the PO.
 * Idempotent: a PO that already carries an invoice number is never re-invoiced.
 */
async function issueInvoiceForPo(poId: number) {
  const full = await loadFull(poId);
  if (!full) return null;

  const existing = await db.select().from(schema.invoices).where(eq(schema.invoices.poId, poId));
  if (existing.length) {
    await db
      .update(schema.purchaseOrders)
      .set({ invoiceNumber: existing[0].invoiceNumber, updatedAt: new Date() })
      .where(eq(schema.purchaseOrders.id, poId));
    return existing[0].invoiceNumber;
  }
  if (full.invoiceNumber) return full.invoiceNumber;

  const payload = await buildInvoicePayload(full);
  const invoiceNumber = await reserveInvoiceNumber(payload.issueDate);

  const [invoice] = await db
    .insert(schema.invoices)
    .values({ invoiceNumber, ...payload.header, paymentsReceivedTotal: 0, balanceDue: payload.invoiceTotal, status: "Sent" })
    .returning();

  const tickets = payload.ticketRows(invoice.id);
  if (tickets.length) await db.insert(schema.invoiceTicketItems).values(tickets);
  const baggage = payload.baggageRows(invoice.id);
  if (baggage.length) await db.insert(schema.invoiceBaggageItems).values(baggage);
  const services = payload.serviceRows(invoice.id);
  if (services.length) await db.insert(schema.invoiceServiceItems).values(services);
  const payments = payload.paymentRows(invoice.id);
  if (payments.length) await db.insert(schema.invoicePayments).values(payments);

  await retotalInvoice(invoice.id, payload.invoiceTotal);

  await db.insert(schema.invoiceAuditLog).values({
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerName: invoice.customerName,
    action: "Created",
    performedBy: "System",
    detail: `Auto-issued from purchase order ${full.poNumber} — Total LKR ${payload.invoiceTotal.toFixed(2)}`,
  });

  await db
    .update(schema.purchaseOrders)
    .set({ invoiceNumber, updatedAt: new Date() })
    .where(eq(schema.purchaseOrders.id, poId));

  return invoiceNumber;
}

/**
 * PROPAGATION — a saved change on a travel-sales purchase order rewrites the
 * linked invoice: header, ticket lines, service lines and PO-sourced payments.
 * Payments recorded directly against the invoice and receipt allocations are
 * preserved; only the mirrored PO payments are replaced.
 */
async function syncInvoiceForPo(poId: number) {
  const full = await loadFull(poId);
  if (!full) return null;

  const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.poId, poId));
  if (!invoice) return null;

  const payload = await buildInvoicePayload(full);

  await db
    .update(schema.invoices)
    .set({ ...payload.header, poNumber: full.poNumber, updatedAt: new Date() })
    .where(eq(schema.invoices.id, invoice.id));

  await db.delete(schema.invoiceTicketItems).where(eq(schema.invoiceTicketItems.invoiceId, invoice.id));
  await db.delete(schema.invoiceBaggageItems).where(eq(schema.invoiceBaggageItems.invoiceId, invoice.id));
  await db.delete(schema.invoiceServiceItems).where(eq(schema.invoiceServiceItems.invoiceId, invoice.id));
  const poPayments = await db
    .select()
    .from(schema.invoicePayments)
    .where(eq(schema.invoicePayments.invoiceId, invoice.id));
  for (const p of poPayments) {
    if (p.source === "PO") await db.delete(schema.invoicePayments).where(eq(schema.invoicePayments.id, p.id));
  }

  const tickets = payload.ticketRows(invoice.id);
  if (tickets.length) await db.insert(schema.invoiceTicketItems).values(tickets);
  const baggage = payload.baggageRows(invoice.id);
  if (baggage.length) await db.insert(schema.invoiceBaggageItems).values(baggage);
  const services = payload.serviceRows(invoice.id);
  if (services.length) await db.insert(schema.invoiceServiceItems).values(services);
  const payments = payload.paymentRows(invoice.id);
  if (payments.length) await db.insert(schema.invoicePayments).values(payments);

  const totals = await retotalInvoice(invoice.id, payload.invoiceTotal);

  // Receipt allocations carry the invoice number for reporting — keep them aligned.
  await db
    .update(schema.receiptAllocations)
    .set({ invoiceNumber: invoice.invoiceNumber })
    .where(eq(schema.receiptAllocations.invoiceId, invoice.id));

  await db.insert(schema.invoiceAuditLog).values({
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerName: payload.header.customerName,
    action: "Updated",
    performedBy: "System",
    detail:
      `Re-synced from purchase order ${full.poNumber} — ${tickets.length} ticket line(s), ` +
      `${baggage.length} baggage line(s), ${services.length} service line(s), total LKR ${payload.invoiceTotal.toFixed(2)}, ` +
      `balance LKR ${totals.balanceDue.toFixed(2)}`,
  });

  return invoice.invoiceNumber;
}

/**
 * CASCADE DELETE — removing a purchase order removes everything derived from it:
 * ticket items, tax lines, baggage, other services, passengers and PO payments
 * (database-level cascade), plus every linked invoice with its ticket lines,
 * service lines, payments and receipt allocations. An archive audit row is kept.
 */
async function deletePoCascade(poId: number) {
  const [po] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, poId));
  if (!po) return null;

  const linkedInvoices = await db.select().from(schema.invoices).where(eq(schema.invoices.poId, poId));
  const removed = { invoices: 0, ticketLines: 0, serviceLines: 0, payments: 0, allocations: 0, receiptsFreed: 0 };
  const touchedReceipts = new Set<number>();

  for (const inv of linkedInvoices) {
    const [tl, sl, pl, al] = await Promise.all([
      db.select().from(schema.invoiceTicketItems).where(eq(schema.invoiceTicketItems.invoiceId, inv.id)),
      db.select().from(schema.invoiceServiceItems).where(eq(schema.invoiceServiceItems.invoiceId, inv.id)),
      db.select().from(schema.invoicePayments).where(eq(schema.invoicePayments.invoiceId, inv.id)),
      db.select().from(schema.receiptAllocations).where(eq(schema.receiptAllocations.invoiceId, inv.id)),
    ]);
    removed.ticketLines += tl.length;
    removed.serviceLines += sl.length;
    removed.payments += pl.length;
    removed.allocations += al.length;
    al.forEach((a) => touchedReceipts.add(a.receiptId));

    await db.insert(schema.invoiceAuditLog).values({
      // No FK on this column — the archive row deliberately outlives the invoice.
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      action: "Deleted",
      performedBy: "System",
      reason: `Purchase order ${po.poNumber} deleted`,
      detail:
        `Cascade delete with PO ${po.poNumber} — ${tl.length} ticket line(s), ${sl.length} service line(s), ` +
        `${pl.length} payment(s), ${al.length} receipt allocation(s), invoice total LKR ${inv.invoiceTotal.toFixed(2)}`,
    });

    // invoice_ticket_items / invoice_service_items / invoice_payments /
    // receipt_allocations all cascade on invoice delete.
    await db.delete(schema.invoices).where(eq(schema.invoices.id, inv.id));
    removed.invoices += 1;
  }

  // Receipts that were set off against the deleted invoices get their credit back.
  for (const receiptId of touchedReceipts) {
    const [r] = await db.select().from(schema.receipts).where(eq(schema.receipts.id, receiptId));
    if (!r) continue;
    const allocs = await db
      .select()
      .from(schema.receiptAllocations)
      .where(eq(schema.receiptAllocations.receiptId, receiptId));
    const allocated = r2(allocs.reduce((s, a) => s + a.amountApplied, 0));
    const status =
      allocated <= 0.009 ? "Unallocated" : allocated >= r.amount - 0.009 ? "Allocated" : "Partially Allocated";
    await db.update(schema.receipts).set({ status }).where(eq(schema.receipts.id, receiptId));
    removed.receiptsFreed += 1;
  }

  // Any stray invoice that only carries the PO number loses the reference.
  if (po.poNumber) {
    await db.update(schema.invoices).set({ poId: null }).where(eq(schema.invoices.poId, poId));
  }

  const [tickets, taxes, baggage, services, passengers, payments] = await Promise.all([
    db.select().from(schema.poTicketItems).where(eq(schema.poTicketItems.poId, poId)),
    db.select().from(schema.poTicketTaxes).where(eq(schema.poTicketTaxes.poId, poId)),
    db.select().from(schema.poBaggageItems).where(eq(schema.poBaggageItems.poId, poId)),
    db.select().from(schema.poOtherServices).where(eq(schema.poOtherServices.poId, poId)),
    db.select().from(schema.poPassengers).where(eq(schema.poPassengers.poId, poId)),
    db.select().from(schema.poPayments).where(eq(schema.poPayments.poId, poId)),
  ]);

  // po_* children cascade on purchase order delete.
  await db.delete(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, poId));

  return {
    poNumber: po.poNumber,
    deleted: {
      ...removed,
      poTicketItems: tickets.length,
      poTaxLines: taxes.length,
      poBaggageItems: baggage.length,
      poOtherServices: services.length,
      poPassengers: passengers.length,
      poPayments: payments.length,
    },
  };
}

export const purchaseOrders = new Hono()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.purchaseOrders)
      .orderBy(asc(schema.purchaseOrders.issueDate), asc(schema.purchaseOrders.id));

    const summary = {
      count: rows.length,
      grandTotal: r2(rows.reduce((s, r) => s + r.grandTotalCustomer, 0)),
      supplierPayable: r2(rows.reduce((s, r) => s + r.netPayableSupplier, 0)),
      profit: r2(rows.reduce((s, r) => s + r.profitTotal, 0)),
      outstanding: r2(rows.reduce((s, r) => s + r.outstandingDebt, 0)),
      draft: rows.filter((r) => r.status === "Draft").length,
      issued: rows.filter((r) => r.status === "Issued").length,
    };
    return c.json({ purchaseOrders: rows, summary }, 200);
  })
  .get("/next-number", async (c) => {
    const poNumber = await reservePoNumber(c.req.query("issueDate"));
    return c.json({ poNumber }, 200);
  })
  // Bulk download — one separate PDF per PO, never merged.
  // Single selection streams PO_<no>.pdf; several come back as Selected_Purchase_Orders.zip.
  // Registered before "/:id" so the literal path wins over the param route.
  .get("/bulk-pdf", async (c) => {
    const ids = (c.req.query("ids") ?? "")
      .split(",")
      .map((v) => Number(v.trim()))
      .filter((v) => Number.isFinite(v) && v > 0);
    if (ids.length === 0) return c.json({ error: "No purchase order ids provided" }, 400);
    if (ids.length > 200) return c.json({ error: "Too many purchase orders selected (max 200)" }, 400);

    const copy = (c.req.query("copy") ?? "supplier") as "supplier" | "customer" | "office";

    const loaded: any[] = [];
    for (const id of ids) {
      const full = await loadFull(id);
      if (!full) continue;
      const linkedPayments = await poLinkedPayments(full.id);
      loaded.push({ ...full, linkedPayments });
    }
    if (loaded.length === 0) return c.json({ error: "Not found" }, 404);

    /** PO_AT-31-08-26-00110.pdf — filesystem-safe, PO number preserved as-is. */
    const pdfName = (poNumber: string) =>
      `PO_${String(poNumber || "Unnumbered").replace(/[\\/:*?"<>|]/g, "-").trim()}.pdf`;

    if (loaded.length === 1) {
      const buf = await renderPoPdf(loaded[0] as any, copy);
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${pdfName(loaded[0].poNumber)}"`,
        },
      });
    }

    const entries: Record<string, Uint8Array> = {};
    for (const full of loaded) {
      const buf = await renderPoPdf(full as any, copy);
      let name = pdfName(full.poNumber);
      // Guard against two POs sharing a number — never overwrite an entry.
      if (entries[name]) {
        let n = 2;
        while (entries[name.replace(/\.pdf$/, `_${n}.pdf`)]) n++;
        name = name.replace(/\.pdf$/, `_${n}.pdf`);
      }
      entries[name] = new Uint8Array(buf);
    }

    const zipped = zipSync(entries, { level: 6 });
    return new Response(new Uint8Array(zipped), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="Selected_Purchase_Orders.zip"`,
      },
    });
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const full = await loadFull(id);
    if (!full) return c.json({ error: "Not found" }, 404);
    // PAYMENT DETAILS feed: PO lines + receipt set-offs against the linked
    // invoice + Daily Cash Flow entries pointed at this PO or its invoice.
    const linkedPayments = await poLinkedPayments(id);
    return c.json(
      { purchaseOrder: { ...full, linkedPayments }, linkedPayments, paymentsSummary: summarisePayments(linkedPayments) },
      200,
    );
  })
  .get("/:id/linked-payments", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await poLinkedPayments(id);
    return c.json({ linkedPayments: rows, summary: summarisePayments(rows) }, 200);
  })
  .get("/:id/pdf", async (c) => {
    const full = await loadFull(Number(c.req.param("id")));
    if (!full) return c.json({ error: "Not found" }, 404);
    const copy = (c.req.query("copy") ?? "supplier") as "supplier" | "customer" | "office";
    // PAYMENTS RECEIVED block mirrors the PO builder: PO lines + receipts + cash.
    const linkedPayments = await poLinkedPayments(full.id);
    const buf = await renderPoPdf({ ...full, linkedPayments } as any, copy);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${full.poNumber}-${copy}.pdf"`,
      },
    });
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const requested = String(body.poNumber ?? "").trim();
    if (requested && (await poNumberExists(requested))) {
      return c.json({ error: `Purchase Order Number ${requested} already exists.` }, 409);
    }
    const poNumber = requested || (await reservePoNumber(body.issueDate));
    const status = body.status ?? "Draft";
    const [row] = await db
      .insert(schema.purchaseOrders)
      .values({
        poNumber,
        status,
        ...poHeaderFields(body),
        issuedAt: status === "Issued" ? new Date() : null,
      })
      .returning();
    const totals = await replaceChildren(row.id, body);
    await db
      .update(schema.purchaseOrders)
      .set({ ...totals, updatedAt: new Date() })
      .where(eq(schema.purchaseOrders.id, row.id));
    if (status === "Issued") await issueInvoiceForPo(row.id);
    const [updated] = await db
      .select()
      .from(schema.purchaseOrders)
      .where(eq(schema.purchaseOrders.id, row.id));
    return c.json({ purchaseOrder: updated }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [current] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
    if (!current) return c.json({ error: "Not found" }, 404);

    const requested = String(body.poNumber ?? "").trim();
    // The PO number is frozen once the order has been issued.
    let poNumber = current.poNumber;
    if (requested && requested !== current.poNumber) {
      if (isPoNumberLocked(current.status)) {
        return c.json(
          { error: `Purchase Order Number is locked once the order is ${current.status}.` },
          409,
        );
      }
      if (await poNumberExists(requested, id)) {
        return c.json({ error: `Purchase Order Number ${requested} already exists.` }, 409);
      }
      poNumber = requested;
    }

    const totals = await replaceChildren(id, body);
    const status = body.status ?? "Draft";
    await db
      .update(schema.purchaseOrders)
      .set({
        poNumber,
        status,
        ...poHeaderFields(body),
        invoiceNumber: current.invoiceNumber ?? body.invoiceNumber ?? null,
        ...totals,
        issuedAt: status === "Issued" ? (current.issuedAt ?? new Date()) : null,
        updatedAt: new Date(),
      })
      .where(eq(schema.purchaseOrders.id, id));
    if (status === "Issued") await issueInvoiceForPo(id);
    // Any saved change flows straight through to the linked invoice.
    await syncInvoiceForPo(id);
    const [row] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
    return c.json({ purchaseOrder: row }, 200);
  })
  .patch("/:id/status", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [current] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
    if (!current) return c.json({ error: "Not found" }, 404);
    await db
      .update(schema.purchaseOrders)
      .set({
        status: body.status,
        issuedAt: body.status === "Issued" ? (current.issuedAt ?? new Date()) : null,
        updatedAt: new Date(),
      })
      .where(eq(schema.purchaseOrders.id, id));
    if (body.status === "Issued") await issueInvoiceForPo(id);
    await syncInvoiceForPo(id);
    const [row] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
    return c.json({ purchaseOrder: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const result = await deletePoCascade(id);
    if (!result) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true, ...result }, 200);
  });
