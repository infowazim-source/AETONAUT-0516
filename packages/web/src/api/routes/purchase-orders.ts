import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, desc, asc } from "drizzle-orm";
import { renderPoPdf } from "../pdf/po-render";
import {
  reservePoNumber,
  reserveInvoiceNumber,
  poNumberExists,
  isPoNumberLocked,
} from "../lib/numbering";

const num = (v: any) => (v === undefined || v === null || v === "" ? 0 : Number(v) || 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Recompute every derived money field for one ticket row. */
/** PNR guard: uppercase alphanumerics only, max 12 chars. */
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
  // Commission % > 0 adds to the net fare, < 0 subtracts (ADM / debit).
  const netFare = r2(baseFare + commAmount);
  // Tax lines, when present, are authoritative over the manual tax field.
  const taxLinesTotal = r2((item.taxLines ?? []).reduce((s: number, x: any) => s + num(x.amount), 0));
  const tax = taxLinesTotal > 0 ? taxLinesTotal : num(item.tax);
  const voidFee = num(item.voidFee);
  const markup = num(item.markup);
  const balancePayable = r2(netFare + tax);
  const lineTotal = r2(netFare + tax + markup + voidFee);
  return {
    poId,
    paxType: item.paxType ?? "Adult",
    alCode: item.alCode ?? null,
    documentNo: item.documentNo ?? null,
    sector: item.sector ?? null,
    passengerName: item.passengerName ?? null,
    airline: item.airline ?? null,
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
    netTax: r2(amount - commAmount),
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
  const netPayableSupplier = r2(tickets.reduce((s, t) => s + t.balancePayable, 0) + voidFeeTotal);
  const grandTotalCustomer = r2(combinedTicketTotal + baggageTotal + otherServicesTotal);
  const serviceProfit = r2(
    baggage.reduce((s, b) => s + b.serviceFee, 0) + services.reduce((s, x) => s + x.serviceFee, 0)
  );
  const profitTotal = r2(markupTotal + commissionTotal + serviceProfit);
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

/**
 * AUTOMATION FLOW — when a PO reaches ISSUED status an invoice is generated
 * instantly, numbered INV-ATDDMMYY-NNNNN and hard-linked back to the PO.
 * Idempotent: a PO that already carries an invoice number is never re-invoiced.
 */
async function issueInvoiceForPo(poId: number) {
  const full = await loadFull(poId);
  if (!full) return null;
  if (full.invoiceNumber) return full.invoiceNumber;

  const existing = await db.select().from(schema.invoices).where(eq(schema.invoices.poId, poId));
  if (existing.length) {
    await db
      .update(schema.purchaseOrders)
      .set({ invoiceNumber: existing[0].invoiceNumber, updatedAt: new Date() })
      .where(eq(schema.purchaseOrders.id, poId));
    return existing[0].invoiceNumber;
  }

  const issueDate = full.issueDate ?? new Date().toISOString().slice(0, 10);
  const dueDate = full.dueDate ?? issueDate;
  const invoiceNumber = await reserveInvoiceNumber(issueDate);

  let customer: typeof schema.customers.$inferSelect | undefined;
  if (full.customerId) {
    [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, full.customerId));
  }

  const baggageByPax = new Map<string, number>();
  for (const b of full.baggageItems) {
    const key = (b.passengerName ?? "").trim().toUpperCase();
    baggageByPax.set(key, r2((baggageByPax.get(key) ?? 0) + b.total));
  }

  const ticketSubtotal = r2(
    full.ticketItems.reduce((s, t) => s + t.netFare + t.tax + t.markup + t.voidFee, 0) + full.baggageTotal,
  );
  const otherServicesTotal = r2(full.otherServicesTotal);
  const invoiceTotal = r2(ticketSubtotal + otherServicesTotal);
  const received = full.payments.filter((p) =>
    ["Customer Payment", "Advance", "Deposit", "Cheque Collection"].includes(p.paymentType ?? ""),
  );
  const paymentsReceivedTotal = r2(received.reduce((s, p) => s + p.amount, 0));
  const balanceDue = r2(invoiceTotal - paymentsReceivedTotal);

  const [invoice] = await db
    .insert(schema.invoices)
    .values({
      invoiceNumber,
      poId,
      poNumber: full.poNumber,
      customerId: full.customerId ?? null,
      customerName: full.customerName ?? customer?.name ?? "Walk-in Customer",
      customerCompany: customer?.company ?? null,
      customerAddress: customer?.address ?? null,
      customerPhone: customer?.phone ?? null,
      customerEmail: customer?.email ?? null,
      pnr: full.pnr ?? null,
      gds: full.gds ?? null,
      agent: full.bookingAgent ?? null,
      bookingRef: full.bookingPnr ?? null,
      issueDate,
      dueDate,
      ticketSubtotal,
      otherServicesTotal,
      invoiceTotal,
      paymentsReceivedTotal,
      balanceDue,
      status: balanceDue <= 0 ? "Paid" : paymentsReceivedTotal > 0 ? "Partial" : "Sent",
    })
    .returning();

  if (full.ticketItems.length) {
    await db.insert(schema.invoiceTicketItems).values(
      full.ticketItems.map((t, idx) => {
        const bAddons = baggageByPax.get((t.passengerName ?? "").trim().toUpperCase()) ?? 0;
        const total = r2(t.netFare + t.tax);
        return {
          invoiceId: invoice.id,
          pnr: full.pnr ?? null,
          ticketNo: t.documentNo ?? null,
          passengerName: t.passengerName || "PASSENGER",
          sector: t.sector ?? null,
          airline: t.airline ?? full.airlineSelection ?? null,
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
          invAmount: r2(total + bAddons + t.markup - t.voidFee),
          bspStatus: "OPEN",
          sortOrder: idx,
        };
      }),
    );
  }

  if (full.otherServices.length) {
    await db.insert(schema.invoiceServiceItems).values(
      full.otherServices.map((s2, idx) => ({
        invoiceId: invoice.id,
        serviceType: s2.serviceType ?? "Other",
        description: s2.description ?? s2.serviceType ?? "Service",
        passengerName: s2.passengerName ?? null,
        detail: s2.reference ?? null,
        total: s2.total,
        sortOrder: idx,
      })),
    );
  }

  if (received.length) {
    await db.insert(schema.invoicePayments).values(
      received.map((p) => ({
        invoiceId: invoice.id,
        date: p.date,
        bank: p.bank ?? null,
        method: p.paymentMode ?? "Bank Transfer",
        reference: p.reference ?? null,
        amount: p.amount,
        remark: p.remark ?? null,
      })),
    );
  }

  await db.insert(schema.invoiceAuditLog).values({
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerName: invoice.customerName,
    action: "Created",
    performedBy: "System",
    detail: `Auto-issued from purchase order ${full.poNumber} — Total LKR ${invoiceTotal.toFixed(2)}`,
  });

  await db
    .update(schema.purchaseOrders)
    .set({ invoiceNumber, updatedAt: new Date() })
    .where(eq(schema.purchaseOrders.id, poId));

  return invoiceNumber;
}

export const purchaseOrders = new Hono()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.purchaseOrders)
      .orderBy(desc(schema.purchaseOrders.createdAt));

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
  .get("/:id", async (c) => {
    const full = await loadFull(Number(c.req.param("id")));
    if (!full) return c.json({ error: "Not found" }, 404);
    return c.json({ purchaseOrder: full }, 200);
  })
  .get("/:id/pdf", async (c) => {
    const full = await loadFull(Number(c.req.param("id")));
    if (!full) return c.json({ error: "Not found" }, 404);
    const copy = (c.req.query("copy") ?? "supplier") as "supplier" | "customer" | "office";
    const buf = await renderPoPdf(full as any, copy);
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
    const [row] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
    return c.json({ purchaseOrder: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.update(schema.invoices).set({ poId: null }).where(eq(schema.invoices.poId, id));
    await db.delete(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
    return c.json({ ok: true }, 200);
  });
