import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, asc, desc } from "drizzle-orm";

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

async function generateSupplierCode() {
  const rows = await db.select().from(schema.suppliers);
  let max = 0;
  for (const s of rows) {
    const m = /SUP-(\d+)/.exec(s.supplierCode ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `SUP-${String(max + 1).padStart(5, "0")}`;
}

function headerFields(b: Record<string, unknown>) {
  const s = (k: string) => (b[k] === undefined || b[k] === null ? null : String(b[k]));
  const num = (k: string) => (b[k] === undefined || b[k] === null ? 0 : Number(b[k]) || 0);
  return {
    name: String(b.name ?? "").trim(),
    supplierType: s("supplierType") ?? "Airline",
    iataCode: s("iataCode"),
    country: s("country") ?? "Sri Lanka",
    currency: s("currency") ?? "LKR",
    paymentTerms: s("paymentTerms") ?? "Credit",
    creditDays: Math.round(num("creditDays")),
    status: s("status") ?? "Active",
    contactPerson: s("contactPerson"),
    department: s("department"),
    mobile: s("mobile"),
    officeNumber: s("officeNumber"),
    email: s("email"),
    website: s("website"),
    emergencyContact: s("emergencyContact"),
    address: s("address"),
    bankName: s("bankName"),
    accountName: s("accountName"),
    accountNumber: s("accountNumber"),
    branch: s("branch"),
    swift: s("swift"),
    iban: s("iban"),
    bankCurrency: s("bankCurrency") ?? "LKR",
    paymentMethod: s("paymentMethod") ?? "Bank Transfer",
    creditLimit: num("creditLimit"),
    internalRemarks: s("internalRemarks"),
    updatedAt: new Date(),
  };
}

/** Purchase orders belonging to this supplier (matched on carrier/supplier or airline name). */
async function supplierPurchaseOrders(supplier: typeof schema.suppliers.$inferSelect) {
  const all = await db.select().from(schema.purchaseOrders).orderBy(desc(schema.purchaseOrders.id));
  const keys = [supplier.name, supplier.supplierCode, supplier.iataCode]
    .filter(Boolean)
    .map((k) => String(k).toLowerCase());
  return all.filter((po) => {
    if (po.status === "Cancelled") return false;
    const hay = [po.carrierSupplier, po.airlineSelection].filter(Boolean).map((v) => String(v).toLowerCase());
    return hay.some((h) => keys.some((k) => h === k || h.includes(k)));
  });
}

async function loadFull(id: number) {
  const [supplier] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, id));
  if (!supplier) return null;

  const [manualLedger, payments, refunds, creditNotes, bspEvents, documents, notes] = await Promise.all([
    db.select().from(schema.supplierLedger).where(eq(schema.supplierLedger.supplierId, id)),
    db
      .select()
      .from(schema.supplierPayments)
      .where(eq(schema.supplierPayments.supplierId, id))
      .orderBy(desc(schema.supplierPayments.paymentDate)),
    db.select().from(schema.supplierRefunds).where(eq(schema.supplierRefunds.supplierId, id)),
    db.select().from(schema.supplierCreditNotes).where(eq(schema.supplierCreditNotes.supplierId, id)),
    db.select().from(schema.supplierBspEvents).where(eq(schema.supplierBspEvents.supplierId, id)),
    db.select().from(schema.supplierDocuments).where(eq(schema.supplierDocuments.supplierId, id)),
    db.select().from(schema.supplierNotes).where(eq(schema.supplierNotes.supplierId, id)).orderBy(desc(schema.supplierNotes.id)),
  ]);

  const pos = await supplierPurchaseOrders(supplier);

  // ---- Purchase history (7)
  const purchaseHistory = pos.map((po) => ({
    id: po.id,
    poNumber: po.poNumber,
    invoice: po.invoiceNumber ?? "—",
    date: po.issueDate ?? "",
    service: po.targetService ?? "Air Ticket",
    amount: r2(po.netPayableSupplier),
    status: po.status,
  }));

  // ---- Financial summary (5)
  const purchaseDocTypes = new Set(["Supplier Bill", "Debit Note", "Adjustment", "ADM"]);
  const totalPurchases = r2(
    purchaseHistory.reduce((s, p) => s + p.amount, 0) +
      manualLedger.filter((l) => purchaseDocTypes.has(l.documentType)).reduce((s, l) => s + l.debit, 0) +
      bspEvents.filter((e) => e.eventType === "ADM").reduce((s, e) => s + e.amount, 0),
  );
  const totalPayments = r2(payments.reduce((s, p) => s + p.amount, 0));
  const totalRefundCredits = r2(
    refunds.filter((x) => x.status === "Approved").reduce((s, x) => s + x.amount, 0),
  );
  const totalCreditNotes = r2(creditNotes.reduce((s, x) => s + x.amount, 0));

  // ---- Carrier ledger (6): merged + running balance
  type Row = {
    date: string;
    document: string;
    documentNumber: string;
    description: string;
    airline: string;
    debit: number;
    credit: number;
    status: string;
    balance: number;
    source: string;
  };
  const rows: Row[] = [];
  for (const po of pos) {
    rows.push({
      date: po.issueDate ?? "",
      document: "Purchase Order",
      documentNumber: po.poNumber,
      description: `${po.targetService ?? "Air Ticket"} — ${po.customerName ?? "House"}${po.bookingPnr ? ` (${po.bookingPnr})` : ""}`,
      airline: po.airlineSelection ?? po.carrierSupplier ?? "",
      debit: r2(po.netPayableSupplier),
      credit: 0,
      status: po.status,
      balance: 0,
      source: "po",
    });
  }
  for (const p of payments) {
    rows.push({
      date: p.paymentDate,
      document: "Payment",
      documentNumber: p.reference ?? `PAY-${p.id}`,
      description: `${p.method}${p.bank ? ` — ${p.bank}` : ""}${p.remark ? ` — ${p.remark}` : ""}`,
      airline: "",
      debit: 0,
      credit: r2(p.amount),
      status: "Settled",
      balance: 0,
      source: "payment",
    });
  }
  for (const cn of creditNotes) {
    rows.push({
      date: cn.date,
      document: "Credit Note",
      documentNumber: cn.cnNumber,
      description: cn.appliedTo ? `Applied to ${cn.appliedTo}` : "Credit note issued by supplier",
      airline: "",
      debit: 0,
      credit: r2(cn.amount),
      status: "Posted",
      balance: 0,
      source: "credit-note",
    });
  }
  for (const rf of refunds.filter((x) => x.status === "Approved")) {
    rows.push({
      date: rf.refundDate ?? "",
      document: "Refund Credit",
      documentNumber: rf.refundNo,
      description: `Refund ${rf.ticketNumber ?? ""} ${rf.passenger ?? ""}`.trim(),
      airline: rf.airline ?? "",
      debit: 0,
      credit: r2(rf.amount),
      status: rf.status,
      balance: 0,
      source: "refund",
    });
  }
  for (const ev of bspEvents) {
    const isDebit = ev.eventType === "ADM" || ev.eventType === "Settlement";
    rows.push({
      date: ev.date ?? "",
      document: ev.eventType === "Settlement" ? "BSP Settlement" : ev.eventType,
      documentNumber: ev.reference ?? "",
      description: ev.note ?? (ev.eventType === "ADM" ? "Agency Debit Memo" : ev.eventType === "ACM" ? "Agency Credit Memo" : "BSP settlement"),
      airline: supplier.name,
      debit: isDebit && ev.status !== "Paid" ? r2(ev.amount) : ev.eventType === "ADM" ? r2(ev.amount) : 0,
      credit: ev.eventType === "ACM" ? r2(ev.amount) : ev.eventType === "Settlement" && ev.status === "Paid" ? r2(ev.amount) : 0,
      status: ev.status,
      balance: 0,
      source: "bsp",
    });
  }
  for (const l of manualLedger) {
    rows.push({
      date: l.date,
      document: l.documentType,
      documentNumber: l.documentNumber ?? "",
      description: l.description,
      airline: l.airline ?? "",
      debit: r2(l.debit),
      credit: r2(l.credit),
      status: l.status,
      balance: 0,
      source: `manual:${l.id}`,
    });
  }
  rows.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  let run = 0;
  for (const row of rows) {
    run = r2(run + row.debit - row.credit);
    row.balance = run;
  }

  const outstandingBalance = r2(run);
  const netAccountsPayable = r2(totalPurchases - totalPayments - totalRefundCredits - totalCreditNotes);
  const availableCredit = r2(supplier.creditLimit - outstandingBalance);
  const creditUtilization = supplier.creditLimit > 0 ? r2((outstandingBalance / supplier.creditLimit) * 100) : 0;
  const creditStatus = creditUtilization >= 100 ? "Blocked" : creditUtilization >= 75 ? "Warning" : "Normal";

  // ---- BSP / airline summary (11)
  let ticketsIssued = 0;
  for (const po of pos) {
    const tickets = await db
      .select()
      .from(schema.poTicketItems)
      .where(eq(schema.poTicketItems.poId, po.id));
    ticketsIssued += tickets.length;
  }
  const bspSummary = {
    ticketsIssued,
    refundsFiled: refunds.length,
    refundApproved: refunds.filter((x) => x.status === "Approved").length,
    refundPending: refunds.filter((x) => x.status === "Pending" || x.status === "Filed").length,
    adms: bspEvents.filter((x) => x.eventType === "ADM").length,
    admAmount: r2(bspEvents.filter((x) => x.eventType === "ADM").reduce((s, x) => s + x.amount, 0)),
    acms: bspEvents.filter((x) => x.eventType === "ACM").length,
    acmAmount: r2(bspEvents.filter((x) => x.eventType === "ACM").reduce((s, x) => s + x.amount, 0)),
    settlementDue: r2(
      bspEvents.filter((x) => x.eventType === "Settlement" && x.status !== "Paid").reduce((s, x) => s + x.amount, 0),
    ),
    settlementPaid: r2(
      bspEvents.filter((x) => x.eventType === "Settlement" && x.status === "Paid").reduce((s, x) => s + x.amount, 0),
    ),
  };

  return {
    supplier,
    exposure: {
      creditLimit: r2(supplier.creditLimit),
      outstandingExposure: outstandingBalance,
      availableCredit,
      creditUtilization,
      creditStatus,
    },
    financials: {
      totalPurchases,
      totalPayments,
      totalRefundCredits,
      totalCreditNotes,
      outstandingBalance,
      netAccountsPayable,
    },
    carrierLedger: rows,
    purchaseHistory,
    payments,
    refunds,
    creditNotes,
    bspEvents,
    bspSummary,
    documents,
    notes,
  };
}

export const suppliers = new Hono()
  .get("/", async (c) => {
    const rows = await db.select().from(schema.suppliers).orderBy(asc(schema.suppliers.name));
    const list = [];
    for (const s of rows) {
      const full = await loadFull(s.id);
      list.push({
        ...s,
        outstanding: full?.financials.outstandingBalance ?? 0,
        totalPurchases: full?.financials.totalPurchases ?? 0,
        totalPayments: full?.financials.totalPayments ?? 0,
        availableCredit: full?.exposure.availableCredit ?? s.creditLimit,
        creditUtilization: full?.exposure.creditUtilization ?? 0,
        creditStatus: full?.exposure.creditStatus ?? "Normal",
      });
    }
    const summary = {
      count: list.length,
      active: list.filter((s) => s.status === "Active").length,
      creditLimit: r2(list.reduce((a, s) => a + s.creditLimit, 0)),
      outstanding: r2(list.reduce((a, s) => a + s.outstanding, 0)),
      purchases: r2(list.reduce((a, s) => a + s.totalPurchases, 0)),
      payments: r2(list.reduce((a, s) => a + s.totalPayments, 0)),
    };
    return c.json({ suppliers: list, summary }, 200);
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const full = await loadFull(id);
    if (!full) return c.json({ error: "Supplier not found" }, 404);
    return c.json(full, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const fields = headerFields(body);
    if (!fields.name) return c.json({ error: "Supplier name is required" }, 400);
    const supplierCode = body.supplierCode?.trim() || (await generateSupplierCode());
    const [created] = await db
      .insert(schema.suppliers)
      .values({ ...fields, supplierCode })
      .returning();
    await db.insert(schema.supplierNotes).values({
      supplierId: created.id,
      kind: "Audit",
      actor: "System",
      content: `Supplier ${created.supplierCode} created.`,
    });
    return c.json(created, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const fields = headerFields(body);
    if (!fields.name) return c.json({ error: "Supplier name is required" }, 400);
    const [updated] = await db
      .update(schema.suppliers)
      .set(fields)
      .where(eq(schema.suppliers.id, id))
      .returning();
    if (!updated) return c.json({ error: "Supplier not found" }, 404);
    await db.insert(schema.supplierNotes).values({
      supplierId: id,
      kind: "Audit",
      actor: "System",
      content: `Supplier profile updated.`,
    });
    return c.json(updated, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.delete(schema.suppliers).where(eq(schema.suppliers.id, id));
    return c.json({ ok: true }, 200);
  })
  // ---- carrier ledger manual entries
  .post("/:id/ledger", async (c) => {
    const supplierId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.supplierLedger)
      .values({
        supplierId,
        date: String(b.date ?? new Date().toISOString().slice(0, 10)),
        documentType: String(b.documentType ?? "Adjustment"),
        documentNumber: b.documentNumber ? String(b.documentNumber) : null,
        description: String(b.description ?? "Adjustment"),
        airline: b.airline ? String(b.airline) : null,
        debit: Number(b.debit) || 0,
        credit: Number(b.credit) || 0,
        status: String(b.status ?? "Posted"),
      })
      .returning();
    return c.json(row, 201);
  })
  .delete("/:id/ledger/:rowId", async (c) => {
    await db.delete(schema.supplierLedger).where(eq(schema.supplierLedger.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  // ---- payments
  .post("/:id/payments", async (c) => {
    const supplierId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.supplierPayments)
      .values({
        supplierId,
        paymentDate: String(b.paymentDate ?? new Date().toISOString().slice(0, 10)),
        method: String(b.method ?? "Bank Transfer"),
        bank: b.bank ? String(b.bank) : null,
        reference: b.reference ? String(b.reference) : null,
        amount: Number(b.amount) || 0,
        remark: b.remark ? String(b.remark) : null,
      })
      .returning();
    return c.json(row, 201);
  })
  .delete("/:id/payments/:rowId", async (c) => {
    await db.delete(schema.supplierPayments).where(eq(schema.supplierPayments.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  // ---- refunds
  .post("/:id/refunds", async (c) => {
    const supplierId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.supplierRefunds)
      .values({
        supplierId,
        refundNo: String(b.refundNo ?? ""),
        refundDate: b.refundDate ? String(b.refundDate) : null,
        ticketNumber: b.ticketNumber ? String(b.ticketNumber) : null,
        passenger: b.passenger ? String(b.passenger) : null,
        airline: b.airline ? String(b.airline) : null,
        amount: Number(b.amount) || 0,
        status: String(b.status ?? "Filed"),
      })
      .returning();
    return c.json(row, 201);
  })
  .patch("/:id/refunds/:rowId", async (c) => {
    const b = await c.req.json();
    const [row] = await db
      .update(schema.supplierRefunds)
      .set({ status: String(b.status) })
      .where(eq(schema.supplierRefunds.id, Number(c.req.param("rowId"))))
      .returning();
    return c.json(row, 200);
  })
  .delete("/:id/refunds/:rowId", async (c) => {
    await db.delete(schema.supplierRefunds).where(eq(schema.supplierRefunds.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  // ---- credit notes
  .post("/:id/credit-notes", async (c) => {
    const supplierId = Number(c.req.param("id"));
    const b = await c.req.json();
    const amount = Number(b.amount) || 0;
    const [row] = await db
      .insert(schema.supplierCreditNotes)
      .values({
        supplierId,
        cnNumber: String(b.cnNumber ?? ""),
        date: String(b.date ?? new Date().toISOString().slice(0, 10)),
        amount,
        appliedTo: b.appliedTo ? String(b.appliedTo) : null,
        balance: b.balance !== undefined ? Number(b.balance) || 0 : amount,
      })
      .returning();
    return c.json(row, 201);
  })
  .delete("/:id/credit-notes/:rowId", async (c) => {
    await db
      .delete(schema.supplierCreditNotes)
      .where(eq(schema.supplierCreditNotes.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  // ---- BSP events
  .post("/:id/bsp-events", async (c) => {
    const supplierId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.supplierBspEvents)
      .values({
        supplierId,
        eventType: String(b.eventType ?? "ADM"),
        reference: b.reference ? String(b.reference) : null,
        date: b.date ? String(b.date) : null,
        amount: Number(b.amount) || 0,
        status: String(b.status ?? "Due"),
        note: b.note ? String(b.note) : null,
      })
      .returning();
    return c.json(row, 201);
  })
  .patch("/:id/bsp-events/:rowId", async (c) => {
    const b = await c.req.json();
    const [row] = await db
      .update(schema.supplierBspEvents)
      .set({ status: String(b.status) })
      .where(eq(schema.supplierBspEvents.id, Number(c.req.param("rowId"))))
      .returning();
    return c.json(row, 200);
  })
  .delete("/:id/bsp-events/:rowId", async (c) => {
    await db.delete(schema.supplierBspEvents).where(eq(schema.supplierBspEvents.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  // ---- notes
  .post("/:id/notes", async (c) => {
    const supplierId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.supplierNotes)
      .values({
        supplierId,
        kind: String(b.kind ?? "Note"),
        actor: String(b.actor ?? "Staff"),
        content: String(b.content ?? ""),
      })
      .returning();
    return c.json(row, 201);
  })
  .delete("/:id/notes/:rowId", async (c) => {
    await db.delete(schema.supplierNotes).where(eq(schema.supplierNotes.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  // ---- documents (metadata only; upload handled via existing S3 helper elsewhere)
  .post("/:id/documents", async (c) => {
    const supplierId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.supplierDocuments)
      .values({
        supplierId,
        category: String(b.category ?? "Contract"),
        fileName: String(b.fileName ?? "document"),
        fileKey: String(b.fileKey ?? ""),
        contentType: b.contentType ? String(b.contentType) : null,
      })
      .returning();
    return c.json(row, 201);
  })
  .delete("/:id/documents/:rowId", async (c) => {
    await db.delete(schema.supplierDocuments).where(eq(schema.supplierDocuments.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  });
