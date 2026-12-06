import { Hono } from "hono";
import { eq, desc, asc, like, or } from "drizzle-orm";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderRefundPdf } from "../pdf/refund-render";
import { renderCashReportPdf } from "../pdf/cash-report-render";
import { renderCashReportExcel } from "../excel/cash-report-excel";
import type { ReportPayload } from "./cashbook";

const r2 = (v: number) => Math.round(v * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const num = (v: any) => (v === undefined || v === null || v === "" ? 0 : Number(v) || 0);
const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const REFUND_TYPES = [
  "Flight Cancellation",
  "Schedule Change",
  "Medical",
  "Visa Refusal",
  "Passenger Request",
  "Duplicate Booking",
  "Airline Operational",
  "Ticket Void",
  "Other",
];

export const REFUND_METHODS = [
  "Credit Note",
  "Cash Refund",
  "Bank Transfer",
  "BSP Refund",
  "Airline Credit Shell",
];

export const TICKET_UTILIZATION = ["Fully Utilized", "Partially Utilized", "Not Utilized"];
export const CLASS_OF_SERVICE = ["Economy", "Premium Economy", "Business", "First"];

/** Ordered workflow — index drives the horizontal timeline. */
export const REFUND_STAGES = [
  "Draft",
  "Pending Documents",
  "Under Review",
  "Manager Approved",
  "Submitted to Airline",
  "Awaiting Refund",
  "Refund Received",
  "Credit Note Issued",
  "Completed",
];

const TERMINAL = ["Rejected", "Cancelled"];

export const DOCUMENT_CATEGORIES = [
  "Original E-Ticket",
  "Airline Cancellation Notice",
  "PNR History",
  "Waiver Letter",
  "Refund Approval",
  "BSP Report",
  "Other",
];

const stageIndex = (s: string) => {
  const i = REFUND_STAGES.indexOf(s);
  return i < 0 ? -1 : i;
};

/* ------------------------------------------------------------------ numbering */

async function nextNumber(prefix: string, column: "refundNo" | "creditNoteNumber" | "refundVoucherNumber" | "journalNumber") {
  const rows = await db.select().from(schema.refunds);
  let max = 0;
  const re = new RegExp(`^${prefix}-\\d{8}-(\\d{5})$`);
  for (const row of rows) {
    const value = (row as any)[column] as string | null;
    const m = re.exec(value ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${today().replace(/-/g, "")}-${String(max + 1).padStart(5, "0")}`;
}

async function reserveRefundNo() {
  let candidate = await nextNumber("RF", "refundNo");
  for (let guard = 0; guard < 50; guard += 1) {
    const [hit] = await db.select({ id: schema.refunds.id }).from(schema.refunds).where(eq(schema.refunds.refundNo, candidate));
    if (!hit) return candidate;
    const seq = Number(candidate.slice(-5)) + 1;
    candidate = `${candidate.slice(0, -5)}${String(seq).padStart(5, "0")}`;
  }
  return candidate;
}

/* ------------------------------------------------------------------ audit / timeline */

async function logAudit(refundId: number | null, refundNo: string, action: string, detail: string, performedBy = "Admin User", ip?: string | null) {
  await db.insert(schema.refundAuditLog).values({
    refundId,
    refundNo,
    action,
    detail,
    performedBy,
    ipAddress: ip ?? null,
  });
}

async function pushStage(refundId: number, stage: string, staff = "Admin User", note?: string | null) {
  await db.insert(schema.refundTimeline).values({
    refundId,
    stage,
    staff,
    note: note ?? null,
    stageOrder: stageIndex(stage),
  });
}

function clientIp(c: any) {
  return (
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    c.req.header("x-real-ip") ||
    "127.0.0.1"
  );
}

/* ------------------------------------------------------------------ calculation */

type TaxLine = { taxCode: string; amount: number; sortOrder?: number };

function calcTotals(body: any, originalTaxes: TaxLine[], usedTaxes: TaxLine[]) {
  const originalBaseFare = r2(num(body.originalBaseFare));
  const usedBaseFare = r2(num(body.usedBaseFare));
  const originalTax = r2(originalTaxes.reduce((s, t) => s + num(t.amount), 0));
  const usedTax = r2(usedTaxes.reduce((s, t) => s + num(t.amount), 0));
  const airlinePenalty = r2(num(body.airlinePenalty));
  const serviceFee = r2(num(body.serviceFee));
  const adminCharge = r2(num(body.adminCharge));
  const bspFee = r2(num(body.bspFee));

  const refundBaseFare = r2(originalBaseFare - usedBaseFare);
  const refundTax = r2(originalTax - usedTax);
  const deductions = r2(airlinePenalty + serviceFee + adminCharge + bspFee);

  return {
    originalBaseFare,
    originalTax,
    originalTicketValue: r2(originalBaseFare + originalTax),
    usedBaseFare,
    usedTax,
    usedTicketValue: r2(usedBaseFare + usedTax),
    airlinePenalty,
    serviceFee,
    adminCharge,
    bspFee,
    refundBaseFare,
    refundTax,
    deductions,
    totalRefund: r2(refundBaseFare + refundTax - deductions),
  };
}

/** Customer, Passenger and Ticket Number identify a refund on the register. */
function missingCoreFields(fields: { customerName?: string | null; passengerName?: string | null; ticketNumber?: string | null }) {
  const missing: string[] = [];
  if (!String(fields.customerName ?? "").trim()) missing.push("Customer Name");
  if (!String(fields.passengerName ?? "").trim()) missing.push("Passenger Name");
  if (!String(fields.ticketNumber ?? "").trim()) missing.push("Ticket Number");
  return missing;
}

function refundFields(body: any) {
  const originalTaxes: TaxLine[] = Array.isArray(body.originalTaxes) ? body.originalTaxes : [];
  const usedTaxes: TaxLine[] = Array.isArray(body.usedTaxes) ? body.usedTaxes : [];
  const totals = calcTotals(body, originalTaxes, usedTaxes);
  return {
    fields: {
      customerId: body.customerId ? Number(body.customerId) : null,
      customerName: body.customerName || null,
      customerType: body.customerType || "Individual",
      servicingAgent: body.servicingAgent || null,
      contactNumber: body.contactNumber || null,
      email: body.email || null,
      requestDate: body.requestDate || today(),
      ticketIssueDate: body.ticketIssueDate || null,
      outboundDate: body.outboundDate || null,
      sector: body.sector || null,
      cos: body.cos || "Economy",
      ticketUtilization: body.ticketUtilization || "Not Utilized",
      validatingAirline: body.validatingAirline || null,
      gdsPnr: body.gdsPnr || null,
      airlinePnr: body.airlinePnr || null,
      passengerName: body.passengerName || null,
      ticketNumber: body.ticketNumber || null,
      couponsToRefund: body.couponsToRefund || null,
      conjunctionTickets: Array.isArray(body.conjunctionTickets)
        ? body.conjunctionTickets.filter(Boolean).join(", ")
        : body.conjunctionTickets || null,
      refundType: body.refundType || "Passenger Request",
      filingChannel: body.filingChannel || null,
      filingSupplierId: body.filingSupplierId ? Number(body.filingSupplierId) : null,
      refundMethod: body.refundMethod || "Bank Transfer",
      expectedRefund: r2(num(body.expectedRefund)),
      refundReason: body.refundReason || null,
      internalRemarks: body.internalRemarks || null,
      approvalManager: body.approvalManager || null,
      approvalComments: body.approvalComments || null,
      paymentMethod: body.paymentMethod || null,
      bankReference: body.bankReference || null,
      refundDate: body.refundDate || null,
      actualRefund: body.actualRefund === undefined || body.actualRefund === null || body.actualRefund === "" ? totals.totalRefund : r2(num(body.actualRefund)),
      ...totals,
    },
    originalTaxes,
    usedTaxes,
  };
}

async function replaceTaxes(refundId: number, originalTaxes: TaxLine[], usedTaxes: TaxLine[]) {
  await db.delete(schema.refundTaxes).where(eq(schema.refundTaxes.refundId, refundId));
  const rows = [
    ...originalTaxes.map((t, i) => ({ refundId, side: "original", taxCode: t.taxCode || "", amount: r2(num(t.amount)), sortOrder: i })),
    ...usedTaxes.map((t, i) => ({ refundId, side: "used", taxCode: t.taxCode || "", amount: r2(num(t.amount)), sortOrder: i })),
  ].filter((r) => r.taxCode !== "" || r.amount !== 0);
  if (rows.length) await db.insert(schema.refundTaxes).values(rows);
}

/* ------------------------------------------------------------------ loaders */

async function loadFull(id: number) {
  const [refund] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
  if (!refund) return null;
  const taxes = await db.select().from(schema.refundTaxes).where(eq(schema.refundTaxes.refundId, id)).orderBy(asc(schema.refundTaxes.sortOrder));
  const documents = await db.select().from(schema.refundDocuments).where(eq(schema.refundDocuments.refundId, id)).orderBy(asc(schema.refundDocuments.id));
  const timeline = await db.select().from(schema.refundTimeline).where(eq(schema.refundTimeline.refundId, id)).orderBy(asc(schema.refundTimeline.id));
  const audit = await db.select().from(schema.refundAuditLog).where(eq(schema.refundAuditLog.refundId, id)).orderBy(desc(schema.refundAuditLog.id));
  return {
    ...refund,
    originalTaxes: taxes.filter((t) => t.side === "original").map((t) => ({ id: t.id, taxCode: t.taxCode, amount: t.amount })),
    usedTaxes: taxes.filter((t) => t.side === "used").map((t) => ({ id: t.id, taxCode: t.taxCode, amount: t.amount })),
    documents: documents.map((d) => ({ id: d.id, name: d.name, size: d.size, mimeType: d.mimeType, category: d.category, uploadedBy: d.uploadedBy, createdAt: d.createdAt })),
    timeline,
    audit,
  };
}

type RegisterQuery = {
  q?: string;
  status?: string;
  refundType?: string;
  method?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: string;
  dir?: string;
  page?: string;
  pageSize?: string;
};

async function registerRows(q: RegisterQuery) {
  const all = await db.select().from(schema.refunds).orderBy(desc(schema.refunds.id));
  const term = (q.q || "").trim().toLowerCase();
  let rows = all.filter((r) => {
    if (q.status && q.status !== "All" && r.status !== q.status) return false;
    if (q.refundType && q.refundType !== "All" && r.refundType !== q.refundType) return false;
    if (q.method && q.method !== "All" && r.refundMethod !== q.method) return false;
    if (q.dateFrom && r.requestDate < q.dateFrom) return false;
    if (q.dateTo && r.requestDate > q.dateTo) return false;
    if (term) {
      const hay = [r.refundNo, r.customerName, r.passengerName, r.ticketNumber, r.validatingAirline, r.gdsPnr, r.airlinePnr, r.creditNoteNumber, r.refundVoucherNumber]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  const sort = q.sort || "requestDate";
  const dir = q.dir === "asc" ? 1 : -1;
  rows = rows.sort((a: any, b: any) => {
    const av = a[sort] ?? "";
    const bv = b[sort] ?? "";
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
    return String(av).localeCompare(String(bv)) * dir;
  });
  return rows;
}

async function kpis() {
  const rows = await db.select().from(schema.refunds);
  const done = rows.filter((r) => r.status === "Completed");
  const processing = done
    .map((r) => {
      const start = new Date(r.requestDate).getTime();
      const end = new Date(r.refundDate || r.requestDate).getTime();
      return Math.max(0, Math.round((end - start) / 86400000));
    })
    .filter((n) => Number.isFinite(n));
  return {
    totalRequests: rows.length,
    pendingApproval: rows.filter((r) => ["Draft", "Pending Documents", "Under Review"].includes(r.status)).length,
    submittedToAirline: rows.filter((r) => r.status === "Submitted to Airline").length,
    awaitingRefund: rows.filter((r) => r.status === "Awaiting Refund").length,
    completed: done.length,
    rejected: rows.filter((r) => r.status === "Rejected").length,
    totalValue: r2(rows.reduce((s, r) => s + (r.status === "Completed" ? r.actualRefund : r.totalRefund), 0)),
    avgProcessingDays: processing.length ? Math.round((processing.reduce((s, n) => s + n, 0) / processing.length) * 10) / 10 : 0,
  };
}

/* ------------------------------------------------------------------ accounting integration */

async function postToAccounts(refundId: number, user: string, ip: string) {
  const [refund] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, refundId));
  if (!refund || refund.postedToAccounts) return refund;

  const amount = r2(refund.actualRefund || refund.totalRefund);
  const refundDate = refund.refundDate || today();
  const voucherNo = refund.refundVoucherNumber || (await nextNumber("RFV", "refundVoucherNumber"));
  const journalNo = refund.journalNumber || (await nextNumber("JV", "journalNumber"));
  const method = refund.paymentMethod || refund.refundMethod || "Bank Transfer";

  // Daily Cash Flow / Bank Ledger — cash out, unless settled as a credit note.
  const isCashMovement = !["Credit Note", "Airline Credit Shell"].includes(refund.refundMethod || "");
  if (isCashMovement && amount > 0) {
    await db.insert(schema.cashbookEntries).values({
      documentNumber: voucherNo,
      direction: "out",
      date: refundDate,
      referenceCode: refund.bankReference || refund.refundNo,
      linkedModule: "Refund",
      linkedRecordId: refund.id,
      linkedRecordNumber: refund.refundNo,
      counterpartyType: "Customer",
      counterpartyId: refund.customerId,
      counterpartyName: refund.customerName,
      amount,
      paymentMethod: method === "Cash Refund" ? "Cash" : method === "BSP Refund" ? "Bank Transfer" : method,
      account: method === "Cash Refund" ? "Cash In Hand" : "Bank Account",
      category: "Refund",
      remarks: `Refund ${refund.refundNo} — ${refund.passengerName ?? ""} ${refund.ticketNumber ?? ""}`.trim(),
      status: "Posted",
      createdBy: user,
    });
  }

  // Customer Ledger — credit the customer for the refunded value.
  if (refund.customerId && amount > 0) {
    const prior = await db.select().from(schema.customerLedger).where(eq(schema.customerLedger.customerId, refund.customerId));
    const balance = prior.reduce((s, r) => s + r.debit - r.credit, 0);
    await db.insert(schema.customerLedger).values({
      customerId: refund.customerId,
      date: refundDate,
      description: `Refund ${refund.refundNo} — ${refund.ticketNumber ?? "ticket"} (${refund.refundMethod})`,
      debit: 0,
      credit: amount,
      balance: r2(balance - amount),
    });
  }

  // Supplier Ledger — the filing channel owes / has settled the refund.
  if (refund.filingSupplierId && amount > 0) {
    await db.insert(schema.supplierLedger).values({
      supplierId: refund.filingSupplierId,
      date: refundDate,
      documentType: "Refund",
      documentNumber: refund.refundNo,
      description: `Refund received — ${refund.ticketNumber ?? ""} ${refund.passengerName ?? ""}`.trim(),
      airline: refund.validatingAirline,
      debit: amount,
      credit: 0,
      status: "Posted",
    });
  }

  const [updated] = await db
    .update(schema.refunds)
    .set({
      postedToAccounts: true,
      refundVoucherNumber: voucherNo,
      journalNumber: journalNo,
      refundDate,
      paymentMethod: method,
      actualRefund: amount,
      updatedBy: user,
      updatedAt: new Date(),
    })
    .where(eq(schema.refunds.id, refundId))
    .returning();

  await logAudit(refundId, refund.refundNo, "Posted to Accounts", `Voucher ${voucherNo} · Journal ${journalNo} · LKR ${money(amount)} posted to cash flow, customer ledger${refund.filingSupplierId ? ", supplier ledger" : ""}.`, user, ip);
  return updated;
}

/* ------------------------------------------------------------------ reports */

async function buildRegisterReport(q: RegisterQuery): Promise<ReportPayload> {
  const rows = await registerRows(q);
  const k = await kpis();
  return {
    title: "Refund Register",
    subtitle: q.dateFrom || q.dateTo ? `${q.dateFrom || "Beginning"} to ${q.dateTo || today()}` : "All dates",
    columns: [
      { key: "refundNo", label: "REFUND NO", width: 92 },
      { key: "requestDate", label: "REQUEST", width: 62 },
      { key: "customerName", label: "CUSTOMER", width: 110 },
      { key: "passengerName", label: "PASSENGER", width: 105 },
      { key: "ticketNumber", label: "TICKET NO", width: 90 },
      { key: "validatingAirline", label: "AIRLINE", width: 70 },
      { key: "refundType", label: "TYPE", width: 88 },
      { key: "expectedRefund", label: "EXPECTED", width: 74, money: true, align: "right" },
      { key: "actualRefund", label: "ACTUAL", width: 74, money: true, align: "right" },
      { key: "status", label: "STATUS", width: 84 },
      { key: "preparedBy", label: "PREPARED BY", width: 76 },
      { key: "approvedBy", label: "APPROVED BY", width: 76 },
    ],
    rows: rows.map((r) => ({ ...r, approvedBy: r.approvedBy ?? "—" })),
    totals: [
      { label: "Total Requests", value: String(k.totalRequests) },
      { label: "Pending Approval", value: String(k.pendingApproval) },
      { label: "Completed", value: String(k.completed) },
      { label: "Rejected", value: String(k.rejected) },
      { label: "Total Refund Value", value: `LKR ${money(k.totalValue)}` },
    ],
  };
}

/* ------------------------------------------------------------------ routes */

export const refunds = new Hono()
  .get("/options", async (c) => {
    const customerRows = await db.select().from(schema.customers).orderBy(asc(schema.customers.name));
    const supplierRows = await db.select().from(schema.suppliers).orderBy(asc(schema.suppliers.name));
    const agentRows = await db.select().from(schema.agents).orderBy(asc(schema.agents.name));
    const banks = await db.select().from(schema.bankAccounts).orderBy(asc(schema.bankAccounts.sortOrder));
    return c.json(
      {
        refundTypes: REFUND_TYPES,
        refundMethods: REFUND_METHODS,
        utilization: TICKET_UTILIZATION,
        classes: CLASS_OF_SERVICE,
        stages: REFUND_STAGES,
        documentCategories: DOCUMENT_CATEGORIES,
        customers: customerRows.map((r) => ({
          id: r.id,
          name: r.name,
          customerType: r.customerType,
          phone: r.phone,
          email: r.email,
          company: r.company,
        })),
        suppliers: supplierRows.map((r) => ({ id: r.id, name: r.name, type: r.supplierType })),
        agents: agentRows.map((r) => ({ id: r.id, name: r.name })),
        bankAccounts: banks.map((b) => ({ id: b.id, label: `${b.bankName} — ${b.accountNumber}` })),
      },
      200,
    );
  })
  .get("/kpis", async (c) => c.json(await kpis(), 200))
  .get("/next-number", async (c) => c.json({ refundNo: await nextNumber("RF", "refundNo") }, 200))
  /** Ticket lookup so a refund can be raised straight off an issued ticket. */
  .get("/lookup/tickets", async (c) => {
    const term = (c.req.query("q") || "").trim().toLowerCase();
    const items = await db.select().from(schema.invoiceTicketItems).orderBy(desc(schema.invoiceTicketItems.id));
    const invoiceRows = await db.select().from(schema.invoices);
    const byInvoice = new Map(invoiceRows.map((i) => [i.id, i]));
    const out = items
      .map((t) => {
        const inv = byInvoice.get(t.invoiceId);
        return {
          id: t.id,
          ticketNumber: t.ticketNo,
          passengerName: t.passengerName,
          sector: t.sector,
          airline: t.airline,
          cos: t.cos,
          pnr: t.pnr,
          baseFare: t.baseFare,
          tax: t.tax,
          invoiceNumber: inv?.invoiceNumber ?? null,
          invoiceDate: inv?.invoiceDate ?? null,
          customerId: inv?.customerId ?? null,
          customerName: inv?.customerName ?? null,
        };
      })
      .filter((t) => {
        if (!term) return true;
        return [t.ticketNumber, t.passengerName, t.pnr, t.customerName, t.airline]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(term);
      })
      .slice(0, 60);
    return c.json({ tickets: out }, 200);
  })
  .get("/", async (c) => {
    const q = c.req.query() as RegisterQuery;
    const rows = await registerRows(q);
    const page = Math.max(1, Number(q.page) || 1);
    const pageSize = Math.max(5, Number(q.pageSize) || 10);
    const start = (page - 1) * pageSize;
    return c.json(
      {
        rows: rows.slice(start, start + pageSize),
        total: rows.length,
        page,
        pageSize,
        pageCount: Math.max(1, Math.ceil(rows.length / pageSize)),
        kpis: await kpis(),
      },
      200,
    );
  })
  .get("/:id", async (c) => {
    const full = await loadFull(Number(c.req.param("id")));
    if (!full) return c.json({ error: "Refund not found" }, 404);
    return c.json(full, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const { fields, originalTaxes, usedTaxes } = refundFields(body);
    const missing = missingCoreFields(fields);
    if (missing.length) return c.json({ error: `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} required.` }, 400);
    const refundNo = await reserveRefundNo();
    const status = REFUND_STAGES.includes(body.status) ? body.status : "Draft";
    const [row] = await db
      .insert(schema.refunds)
      .values({ ...fields, refundNo, status, preparedBy: body.user || "Admin User" })
      .returning();

    await replaceTaxes(row.id, originalTaxes, usedTaxes);
    if (Array.isArray(body.documents) && body.documents.length) {
      await db.insert(schema.refundDocuments).values(
        body.documents.map((d: any) => ({
          refundId: row.id,
          name: d.name,
          size: Number(d.size) || 0,
          mimeType: d.mimeType || null,
          category: d.category || "Supporting Document",
          data: d.data || null,
          uploadedBy: body.user || "Admin User",
        })),
      );
    }
    await pushStage(row.id, status, body.user || "Admin User", "Refund request created");
    await logAudit(row.id, refundNo, "Created", `Refund raised for ${fields.passengerName ?? "passenger"} — expected LKR ${money(fields.expectedRefund)}, computed LKR ${money(fields.totalRefund)}.`, body.user || "Admin User", clientIp(c));
    return c.json(await loadFull(row.id), 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const body = await c.req.json();
    const { fields, originalTaxes, usedTaxes } = refundFields(body);
    const status = REFUND_STAGES.includes(body.status) || TERMINAL.includes(body.status) ? body.status : existing.status;

    await db
      .update(schema.refunds)
      .set({ ...fields, status, updatedBy: body.user || "Admin User", updatedAt: new Date() })
      .where(eq(schema.refunds.id, id));
    await replaceTaxes(id, originalTaxes, usedTaxes);

    if (Array.isArray(body.documents)) {
      const keepIds = body.documents.filter((d: any) => d.id).map((d: any) => Number(d.id));
      const current = await db.select().from(schema.refundDocuments).where(eq(schema.refundDocuments.refundId, id));
      for (const doc of current) {
        if (!keepIds.includes(doc.id)) await db.delete(schema.refundDocuments).where(eq(schema.refundDocuments.id, doc.id));
      }
      const fresh = body.documents.filter((d: any) => !d.id);
      if (fresh.length) {
        await db.insert(schema.refundDocuments).values(
          fresh.map((d: any) => ({
            refundId: id,
            name: d.name,
            size: Number(d.size) || 0,
            mimeType: d.mimeType || null,
            category: d.category || "Supporting Document",
            data: d.data || null,
            uploadedBy: body.user || "Admin User",
          })),
        );
      }
    }

    if (status !== existing.status) await pushStage(id, status, body.user || "Admin User", "Status updated");
    await logAudit(id, existing.refundNo, "Updated", `Refund updated — total LKR ${money(fields.totalRefund)}${status !== existing.status ? `, status ${existing.status} → ${status}` : ""}.`, body.user || "Admin User", clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    await logAudit(null, existing.refundNo, "Deleted", `Refund ${existing.refundNo} deleted (status ${existing.status}, value LKR ${money(existing.totalRefund)}).`, "Admin User", clientIp(c));
    await db.delete(schema.refunds).where(eq(schema.refunds.id, id));
    return c.json({ ok: true }, 200);
  })
  /** Workflow transitions -------------------------------------------------- */
  .post("/:id/status", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const stage = body.stage as string;
    if (!REFUND_STAGES.includes(stage) && !TERMINAL.includes(stage)) return c.json({ error: `Unknown stage "${stage}"` }, 400);
    const user = body.user || "Admin User";

    const patch: any = { status: stage, updatedBy: user, updatedAt: new Date() };
    if (stage === "Refund Received" && !existing.refundDate) patch.refundDate = today();
    if (stage === "Completed") {
      patch.refundDate = existing.refundDate || today();
      patch.actualRefund = existing.actualRefund || existing.totalRefund;
    }
    await db.update(schema.refunds).set(patch).where(eq(schema.refunds.id, id));
    await pushStage(id, stage, user, body.note ?? null);
    await logAudit(id, existing.refundNo, "Stage Advanced", `${existing.status} → ${stage}`, user, clientIp(c));
    if (stage === "Completed") await postToAccounts(id, user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/submit", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const docs = await db.select().from(schema.refundDocuments).where(eq(schema.refundDocuments.refundId, id));
    const stage = docs.length ? "Under Review" : "Pending Documents";
    const user = body.user || "Admin User";
    await db.update(schema.refunds).set({ status: stage, approvalStatus: "Pending", updatedBy: user, updatedAt: new Date() }).where(eq(schema.refunds.id, id));
    await pushStage(id, stage, user, docs.length ? "Submitted for manager approval" : "Awaiting supporting documents");
    await logAudit(id, existing.refundNo, "Submitted for Approval", `${docs.length} supporting document(s) attached.`, user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/approve", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const user = body.user || body.manager || "Admin User";
    await db
      .update(schema.refunds)
      .set({
        status: "Manager Approved",
        approvalStatus: "Approved",
        approvalDate: body.approvalDate || today(),
        approvalManager: body.manager || existing.approvalManager || user,
        approvalComments: body.comments ?? existing.approvalComments,
        approvedBy: user,
        updatedBy: user,
        updatedAt: new Date(),
      })
      .where(eq(schema.refunds.id, id));
    await pushStage(id, "Manager Approved", user, body.comments ?? "Approved by manager");
    await logAudit(id, existing.refundNo, "Approved", `Approved by ${user} — LKR ${money(existing.totalRefund)}.`, user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/reject", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const user = body.user || body.manager || "Admin User";
    await db
      .update(schema.refunds)
      .set({
        status: "Rejected",
        approvalStatus: "Rejected",
        approvalDate: body.approvalDate || today(),
        approvalManager: body.manager || existing.approvalManager || user,
        approvalComments: body.comments ?? existing.approvalComments,
        updatedBy: user,
        updatedAt: new Date(),
      })
      .where(eq(schema.refunds.id, id));
    await pushStage(id, "Rejected", user, body.comments ?? "Rejected by manager");
    await logAudit(id, existing.refundNo, "Rejected", body.comments || "Refund rejected.", user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/return", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const user = body.user || body.manager || "Admin User";
    await db
      .update(schema.refunds)
      .set({ status: "Pending Documents", approvalStatus: "Returned", approvalComments: body.comments ?? existing.approvalComments, updatedBy: user, updatedAt: new Date() })
      .where(eq(schema.refunds.id, id));
    await pushStage(id, "Pending Documents", user, body.comments ?? "Returned for correction");
    await logAudit(id, existing.refundNo, "Returned for Correction", body.comments || "Returned to preparer.", user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/credit-note", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const user = body.user || "Admin User";
    const creditNoteNumber = existing.creditNoteNumber || (await nextNumber("CN", "creditNoteNumber"));
    const journalNumber = existing.journalNumber || (await nextNumber("JV", "journalNumber"));
    await db
      .update(schema.refunds)
      .set({
        creditNoteNumber,
        journalNumber,
        status: stageIndex(existing.status) >= stageIndex("Credit Note Issued") ? existing.status : "Credit Note Issued",
        updatedBy: user,
        updatedAt: new Date(),
      })
      .where(eq(schema.refunds.id, id));
    await pushStage(id, "Credit Note Issued", user, `Credit note ${creditNoteNumber}`);
    await logAudit(id, existing.refundNo, "Credit Note Issued", `${creditNoteNumber} for LKR ${money(existing.totalRefund)}.`, user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/complete", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const missing = missingCoreFields(existing);
    if (missing.length) return c.json({ error: `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} required before completion.` }, 400);
    const user = body.user || "Admin User";
    await db
      .update(schema.refunds)
      .set({
        status: "Completed",
        refundDate: body.refundDate || existing.refundDate || today(),
        bankReference: body.bankReference ?? existing.bankReference,
        paymentMethod: body.paymentMethod ?? existing.paymentMethod ?? existing.refundMethod,
        actualRefund: body.actualRefund !== undefined && body.actualRefund !== "" ? r2(num(body.actualRefund)) : existing.actualRefund || existing.totalRefund,
        updatedBy: user,
        updatedAt: new Date(),
      })
      .where(eq(schema.refunds.id, id));
    await pushStage(id, "Completed", user, "Refund completed and posted");
    await postToAccounts(id, user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/dispatch", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const user = body.user || "Admin User";
    const stamp = new Date().toISOString();
    await db.update(schema.refunds).set({ dispatchedAt: stamp, updatedBy: user, updatedAt: new Date() }).where(eq(schema.refunds.id, id));
    await logAudit(id, existing.refundNo, "Acknowledgment Dispatched", `Acknowledgment dispatched to ${existing.email || existing.customerName || "customer"}.`, user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .post("/:id/cancel", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}) as any);
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (!existing) return c.json({ error: "Refund not found" }, 404);
    const user = body.user || "Admin User";
    await db.update(schema.refunds).set({ status: "Cancelled", updatedBy: user, updatedAt: new Date() }).where(eq(schema.refunds.id, id));
    await pushStage(id, "Cancelled", user, body.reason ?? "Cancelled");
    await logAudit(id, existing.refundNo, "Cancelled", body.reason || "Refund cancelled.", user, clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .get("/:id/audit", async (c) => {
    const rows = await db.select().from(schema.refundAuditLog).where(eq(schema.refundAuditLog.refundId, Number(c.req.param("id")))).orderBy(desc(schema.refundAuditLog.id));
    return c.json({ rows }, 200);
  })
  /** Documents ------------------------------------------------------------- */
  .post("/:id/documents", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const docs: any[] = Array.isArray(body.documents) ? body.documents : [body];
    if (!docs.length) return c.json({ error: "No documents supplied." }, 400);
    await db.insert(schema.refundDocuments).values(
      docs.map((d) => ({
        refundId: id,
        name: d.name,
        size: Number(d.size) || 0,
        mimeType: d.mimeType || null,
        category: d.category || "Supporting Document",
        data: d.data || null,
        uploadedBy: body.user || "Admin User",
      })),
    );
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (existing) await logAudit(id, existing.refundNo, "Documents Uploaded", docs.map((d) => d.name).join(", "), body.user || "Admin User", clientIp(c));
    return c.json(await loadFull(id), 201);
  })
  .delete("/:id/documents/:docId", async (c) => {
    const id = Number(c.req.param("id"));
    const docId = Number(c.req.param("docId"));
    const [doc] = await db.select().from(schema.refundDocuments).where(eq(schema.refundDocuments.id, docId));
    await db.delete(schema.refundDocuments).where(eq(schema.refundDocuments.id, docId));
    const [existing] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, id));
    if (existing && doc) await logAudit(id, existing.refundNo, "Document Removed", doc.name, "Admin User", clientIp(c));
    return c.json(await loadFull(id), 200);
  })
  .get("/:id/documents/:docId", async (c) => {
    const [doc] = await db.select().from(schema.refundDocuments).where(eq(schema.refundDocuments.id, Number(c.req.param("docId"))));
    if (!doc || !doc.data) return c.json({ error: "Document not found" }, 404);
    const match = /^data:([^;]+);base64,(.*)$/s.exec(doc.data);
    if (!match) return c.json({ error: "Unsupported document payload" }, 400);
    const buf = Buffer.from(match[2], "base64");
    c.header("Content-Type", match[1]);
    c.header("Content-Disposition", `inline; filename="${doc.name}"`);
    return c.body(buf as any, 200);
  })
  /** PDFs ------------------------------------------------------------------ */
  .get("/:id/pdf", async (c) => {
    const id = Number(c.req.param("id"));
    const full = await loadFull(id);
    if (!full) return c.json({ error: "Refund not found" }, 404);
    const kindParam = (c.req.query("doc") || "form").toLowerCase();
    const kind =
      kindParam === "credit-note"
        ? "credit-note"
        : kindParam === "acknowledgment"
          ? "acknowledgment"
          : kindParam === "acknowledgment-customer"
            ? "acknowledgment-customer"
            : "form";
    const buf = await renderRefundPdf(full as any, kind as any);
    const label =
      kind === "credit-note"
        ? "Credit-Note"
        : kind === "acknowledgment"
          ? "Acknowledgment"
          : kind === "acknowledgment-customer"
            ? "Acknowledgment-Customer-Copy"
            : "Refund-Form";
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="${label}-${full.refundNo}.pdf"`);
    return c.body(buf as any, 200);
  })
  .get("/reports/register/pdf", async (c) => {
    const payload = await buildRegisterReport(c.req.query() as RegisterQuery);
    const buf = await renderCashReportPdf(payload);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="Refund-Register.pdf"`);
    return c.body(buf as any, 200);
  })
  .get("/reports/register/excel", async (c) => {
    const payload = await buildRegisterReport(c.req.query() as RegisterQuery);
    const buf = await renderCashReportExcel(payload);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="Refund-Register.xlsx"`);
    return c.body(buf as any, 200);
  });
