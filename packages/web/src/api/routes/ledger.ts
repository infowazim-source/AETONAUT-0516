import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderLedgerPdf, renderBspStatementPdf } from "../pdf/ledger-render";
import { renderLedgerExcel } from "../excel/ledger-excel";
import { renderBspStatementExcel } from "../excel/bsp-statement-excel";
import { renderAccountLedgerPdf } from "../pdf/account-ledger-render";
import { renderAccountLedgerExcel } from "../excel/account-ledger-excel";

export type LedgerRow = {
  /** Row-level drill-down targets so the UI can link straight to the source record. */
  invoiceId: number | null;
  poId: number | null;
  issueDate: string;
  type: string;
  poNumber: string | null;
  invoiceNumber: string;
  bookingRef: string | null;
  /** Carrier Supplier from the source PO's "Purchase Information & Bookings" block. */
  carrierSupplier: string | null;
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

/** The database is remote; a dropped socket mid-query is retried instead of failing the whole export. */
async function retry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 300 * (i + 1)));
    }
  }
  throw last;
}

export async function buildLedgerRows(): Promise<LedgerRow[]> {
  const invoices = await retry(() => db.select().from(schema.invoices));
  // Carrier Supplier is captured on the purchase order, so map it in by PO id
  // (falling back to the PO number for invoices linked only by number).
  const pos = await retry(() => db.select().from(schema.purchaseOrders));
  const carrierById = new Map<number, string | null>();
  const carrierByNumber = new Map<string, string | null>();
  for (const po of pos) {
    carrierById.set(po.id, po.carrierSupplier ?? null);
    if (po.poNumber) carrierByNumber.set(po.poNumber, po.carrierSupplier ?? null);
  }
  const carrierFor = (poId: number | null, poNumber: string | null) =>
    (poId != null ? carrierById.get(poId) : undefined) ?? (poNumber ? carrierByNumber.get(poNumber) ?? null : null);
  // TICKET NO is printed as "AL Code-Document No" (e.g. 603-12345678910). The AL code
  // lives on the invoice ticket line, and for rows that came from a purchase order it
  // is also held in section 3 "Ticket Items Detailed Ledger", so fall back to that.
  const allPoTickets = await retry(() => db.select().from(schema.poTicketItems));
  const poAlByKey = new Map<string, string>();
  const poAlByDoc = new Map<string, string>();
  for (const t of allPoTickets) {
    const doc = (t.documentNo ?? "").trim();
    const al = (t.alCode ?? "").trim();
    if (!doc || !al) continue;
    poAlByKey.set(`${t.poId}::${doc}`, al);
    if (!poAlByDoc.has(doc)) poAlByDoc.set(doc, al);
  }
  /** "603" + "12345678910" -> "603-12345678910"; never double-prefixes. */
  const withAlCode = (ticketNo: string | null, alCode: string | null, poId: number | null) => {
    const doc = (ticketNo ?? "").trim();
    if (!doc) return ticketNo;
    const al =
      (alCode ?? "").trim() ||
      (poId != null ? poAlByKey.get(`${poId}::${doc}`) ?? "" : "") ||
      poAlByDoc.get(doc) ||
      "";
    if (!al) return doc;
    if (doc.startsWith(`${al}-`) || doc.startsWith(al)) return doc.startsWith(`${al}-`) ? doc : `${al}-${doc.slice(al.length).replace(/^-/, "")}`;
    return `${al}-${doc}`;
  };
  // Baggage & add-ons are their own invoice section, so each one becomes its own
  // ledger row with its money reported in the B & ADD-ONS column.
  const allBaggage = await retry(() => db.select().from(schema.invoiceBaggageItems));
  const baggageByInvoice = new Map<number, typeof allBaggage>();
  for (const b of allBaggage) {
    const list = baggageByInvoice.get(b.invoiceId) ?? [];
    list.push(b);
    baggageByInvoice.set(b.invoiceId, list);
  }
  // Fetch all line items in two queries instead of two per invoice (the DB is remote,
  // so per-invoice round trips made the export take over a minute and time out).
  const allTickets = await retry(() => db.select().from(schema.invoiceTicketItems));
  const allServices = await retry(() => db.select().from(schema.invoiceServiceItems));
  const ticketsByInvoice = new Map<number, typeof allTickets>();
  for (const t of allTickets) {
    const l = ticketsByInvoice.get(t.invoiceId) ?? [];
    l.push(t);
    ticketsByInvoice.set(t.invoiceId, l);
  }
  const servicesByInvoice = new Map<number, typeof allServices>();
  for (const sv of allServices) {
    const l = servicesByInvoice.get(sv.invoiceId) ?? [];
    l.push(sv);
    servicesByInvoice.set(sv.invoiceId, l);
  }
  const rows: LedgerRow[] = [];

  for (const inv of invoices) {
    const ticketItems = ticketsByInvoice.get(inv.id) ?? [];
    const serviceItems = servicesByInvoice.get(inv.id) ?? [];

    const baggageItems = (baggageByInvoice.get(inv.id) ?? []).slice();
    baggageItems.sort((a, b) => a.sortOrder - b.sortOrder);
    // Baggage money is carried by the baggage rows; anything still folded into a
    // ticket line (legacy / manual invoices) stays where it is.
    const ticketAmount = (t: (typeof ticketItems)[number]) => r2(t.invAmount);

    const invoiceLineSum =
      [
        ...ticketItems.map(ticketAmount),
        ...serviceItems.map((s) => s.total),
        ...baggageItems.map((b) => b.total),
      ].reduce((s, v) => s + v, 0) || 1;
    // Credit allocation: spread the invoice's receipts across its lines in proportion to
    // each line's value, rounded to cents and never exceeding the line itself — an
    // overpaid invoice must not push a line's DUE negative.
    const allocate = (lineAmount: number) => {
      const share = invoiceLineSum > 0 ? lineAmount / invoiceLineSum : 0;
      const paid = Math.min(r2(r2(inv.paymentsReceivedTotal) * share), r2(lineAmount));
      return { paid, due: r2(r2(lineAmount) - paid) };
    };

    const paymentStatusFor = (due: number) => {
      if (due <= 0) return "PAID";
      if (inv.paymentsReceivedTotal > 0) return "PARTIAL";
      return "UNPAID";
    };

    for (const t of ticketItems) {
      const invAmount = ticketAmount(t);
      const { paid, due } = allocate(invAmount);
      // Always derive the fare chain instead of trusting stored columns, so legacy
      // rows saved under the old commission formula still report correctly:
      //   Com Amt = Base Fare x Com %   (the sign of Com % sets the direction)
      //   Net Fare = Base Fare + Com Amt
      //   TICKET TOTAL = Net Fare + Tax  -- supplier / GDS cost, excludes markup
      //   and void fee, which are separate columns of their own.
      const commAmount = r2((r2(t.baseFare) * r2(t.commPercent)) / 100);
      const netFare = r2(r2(t.baseFare) + commAmount);
      const ticketTotal = r2(netFare + r2(t.tax));
      rows.push({
        invoiceId: inv.id,
        poId: inv.poId ?? null,
        issueDate: inv.issueDate,
        type: t.type,
        poNumber: inv.poNumber,
        invoiceNumber: inv.invoiceNumber,
        bookingRef: inv.bookingRef,
        carrierSupplier: carrierFor(inv.poId ?? null, inv.poNumber),
        gds: inv.gds,
        airline: t.airline,
        agent: inv.agent,
        customer: inv.customerName,
        ticketNo: withAlCode(t.ticketNo, t.alCode, inv.poId ?? null),
        passenger: t.passengerName,
        sector: t.sector,
        cos: t.cos,
        baseFare: t.baseFare,
        commPercent: t.commPercent,
        commAmount,
        netFare,
        tax: t.tax,
        ticketTotal,
        bAddons: t.bAddons,
        otherServices: t.otherServices,
        voidFee: t.voidFee,
        markup: t.markup,
        invAmount,
        paid,
        due,
        dueDate: inv.dueDate,
        bspStatus: t.bspStatus,
        paymentStatus: paymentStatusFor(due),
      });
    }

    // ---- Baggage & Add-ons rows ------------------------------------------
    for (const b of baggageItems) {
      const { paid, due } = allocate(b.total);
      rows.push({
        invoiceId: inv.id,
        poId: inv.poId ?? null,
        issueDate: inv.issueDate,
        type: "Baggage",
        poNumber: inv.poNumber,
        invoiceNumber: inv.invoiceNumber,
        bookingRef: inv.bookingRef,
        carrierSupplier: carrierFor(inv.poId ?? null, inv.poNumber),
        gds: inv.gds,
        airline: null,
        agent: inv.agent,
        customer: inv.customerName,
        ticketNo: b.refNumber,
        passenger: b.passengerName || b.description || b.type,
        sector: b.type,
        cos: null,
        baseFare: 0,
        commPercent: 0,
        commAmount: 0,
        netFare: 0,
        tax: b.tax,
        ticketTotal: 0,
        bAddons: b.total,
        otherServices: 0,
        voidFee: 0,
        markup: b.serviceFee,
        invAmount: b.total,
        paid,
        due,
        dueDate: inv.dueDate,
        bspStatus: "N/A",
        paymentStatus: paymentStatusFor(due),
      });
    }

    for (const s of serviceItems) {
      const { paid, due } = allocate(s.total);
      rows.push({
        invoiceId: inv.id,
        poId: inv.poId ?? null,
        issueDate: inv.issueDate,
        type: "Service",
        poNumber: inv.poNumber,
        invoiceNumber: inv.invoiceNumber,
        bookingRef: inv.bookingRef,
        carrierSupplier: carrierFor(inv.poId ?? null, inv.poNumber),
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
      [r.invoiceNumber, r.poNumber, r.bookingRef, r.carrierSupplier, r.ticketNo, r.passenger, r.customer]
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
  if (q.carrierSupplier)
    result = result.filter((r) => (r.carrierSupplier || "") === q.carrierSupplier);
  if (q.ticketNo) result = result.filter((r) => (r.ticketNo || "").toLowerCase().includes(q.ticketNo!.toLowerCase()));
  if (q.passenger) result = result.filter((r) => r.passenger.toLowerCase().includes(q.passenger!.toLowerCase()));
  if (q.sector) result = result.filter((r) => (r.sector || "").toLowerCase().includes(q.sector!.toLowerCase()));
  if (q.cos) result = result.filter((r) => r.cos === q.cos);

  return result;
}

async function bspStatementRows(q: Record<string, string | undefined>) {
  const filtered = applyFilters(await buildLedgerRows(), q as any);
  filtered.sort((a, b) => (a.issueDate < b.issueDate ? -1 : a.issueDate > b.issueDate ? 1 : 0));
  return filtered;
}

function bspPeriodLabel(q: Record<string, string | undefined>, rows: LedgerRow[]) {
  const from = q.dateFrom || rows[0]?.issueDate;
  const to = q.dateTo || rows[rows.length - 1]?.issueDate;
  if (!from && !to) return "No entries";
  return from === to ? `${from}` : `${from ?? "…"} to ${to ?? "…"}`;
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
  /** Drill-down targets: invoice detail and the originating purchase order. */
  invoiceId: number | null;
  invoiceNumber: string | null;
  poId: number | null;
  poNumber: string | null;
  /** Receipt drill-down: the Receipt Number is the primary link on payment rows. */
  receiptId: number | null;
  receiptNumber: string | null;
  paymentNumber: string | null;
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
  const [invoices, invPayments, receipts] = await Promise.all([
    retry(() => db.select().from(schema.invoices)),
    retry(() => db.select().from(schema.invoicePayments)),
    retry(() => db.select().from(schema.receipts)),
  ]);

  const invoiceById = new Map(invoices.map((i) => [i.id, i]));
  // Receipt / payment numbers keyed for reference matching (case-insensitive).
  const receiptByRef = new Map<string, (typeof receipts)[number]>();
  for (const r of receipts) {
    receiptByRef.set(r.receiptNumber.toUpperCase(), r);
    if (r.paymentNumber) receiptByRef.set(r.paymentNumber.toUpperCase(), r);
    if (r.referenceNumber) receiptByRef.set(r.referenceNumber.trim().toUpperCase(), r);
  }
  const rows: Omit<AccountLedgerRow, "balance">[] = [];

  for (const inv of invoices) {
    const status =
      inv.balanceDue <= 0 ? "PAID" : inv.paymentsReceivedTotal > 0 ? "PARTIAL" : "UNPAID";
    rows.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      poId: inv.poId ?? null,
      poNumber: inv.poNumber ?? null,
      receiptId: null,
      receiptNumber: null,
      paymentNumber: null,
      date: inv.issueDate,
      reference: inv.invoiceNumber,
      // PO number now has its own clickable column, so it is no longer repeated here.
      description: `Invoice raised — ${inv.customerName}`,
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
      invoiceId: inv?.id ?? null,
      invoiceNumber: inv?.invoiceNumber ?? null,
      poId: inv?.poId ?? null,
      poNumber: inv?.poNumber ?? null,
      // A manual/PO payment may quote a receipt number in its reference — link it.
      receiptId: receiptByRef.get(String(p.reference || "").trim().toUpperCase())?.id ?? null,
      receiptNumber: receiptByRef.get(String(p.reference || "").trim().toUpperCase())?.receiptNumber ?? null,
      paymentNumber: receiptByRef.get(String(p.reference || "").trim().toUpperCase())?.paymentNumber ?? null,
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
      invoiceId: null,
      invoiceNumber: null,
      poId: null,
      poNumber: null,
      receiptId: r.id,
      receiptNumber: r.receiptNumber,
      paymentNumber: r.paymentNumber,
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
      [r.reference, r.description, r.customer, r.poNumber ?? "", r.receiptNumber ?? "", r.paymentNumber ?? ""].some(
        (v) => String(v).toLowerCase().includes(t)
      )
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
    filtered.sort((a, b) => (a.issueDate < b.issueDate ? -1 : 1));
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
        carrierSuppliers: uniq(allRows.map((r) => r.carrierSupplier)),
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
    filtered.sort((a, b) => (a.issueDate < b.issueDate ? -1 : 1));
    const pdfBuffer = await renderLedgerPdf(filtered, computeSummary(filtered), copy);
    const name = copy === "customer" ? "Master-Sales-Ledger-Customer-Copy" : "Master-Sales-Ledger-Office-Copy";
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="${name}.pdf"`);
    return c.body(pdfBuffer as any, 200);
  })
  .get("/bsp-statement/pdf", async (c) => {
    const q = c.req.query();
    const rows = await bspStatementRows(q);
    const buf = await renderBspStatementPdf(rows, bspPeriodLabel(q, rows));
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", 'inline; filename="BSP-Statement-Report.pdf"');
    return c.body(buf as any, 200);
  })
  .get("/bsp-statement/excel", async (c) => {
    const q = c.req.query();
    const rows = await bspStatementRows(q);
    const buf = await renderBspStatementExcel(rows, bspPeriodLabel(q, rows));
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", 'attachment; filename="BSP-Statement-Report.xlsx"');
    return c.body(buf as any, 200);
  })
  .get("/excel", async (c) => {
    const q = c.req.query();
    const copy = q.copy === "customer" ? "customer" : "office";
    const allRows = await buildLedgerRows();
    const filtered = applyFilters(allRows, q as any);
    filtered.sort((a, b) => (a.issueDate < b.issueDate ? -1 : 1));
    const buffer = await renderLedgerExcel(filtered, computeSummary(filtered), copy);
    const name = copy === "customer" ? "Master-Sales-Ledger-Customer-Copy" : "Master-Sales-Ledger-Office-Copy";
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="${name}.xlsx"`);
    return c.body(buffer as any, 200);
  });
