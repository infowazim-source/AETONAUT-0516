import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, desc, asc } from "drizzle-orm";
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3 } from "../lib/s3";
import { renderStatementPdf } from "../pdf/statement-render";
import { renderStatementExcel } from "../excel/statement-excel";
import { renderInvoiceStatementPdf } from "../pdf/invoice-statement-render";
import { renderInvoiceStatementExcel } from "../excel/invoice-statement-excel";
import { renderCustomerReportPdf } from "../pdf/customer-report-render";
import { renderCustomerReportExcel } from "../excel/customer-report-excel";
import { liveStatus } from "./invoices";

async function generateCustomerCode() {
  const count = await db.select().from(schema.customers);
  const seq = String(count.length + 1).padStart(5, "0");
  return `CUST-${seq}`;
}

/** Normalise a free-text field for duplicate matching: case/space/punctuation insensitive. */
function norm(v: unknown) {
  return String(v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9@.]/g, "");
}

/** Phone match ignores spaces, dashes, brackets and a leading country code. */
function normPhone(v: unknown) {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.length > 9 ? d.slice(-9) : d;
}

/**
 * Look for an existing client that is the same person/company as `body`.
 * Matches on name (+company), email, or phone. `excludeId` skips the record
 * being edited so a plain update never collides with itself.
 */
async function findDuplicate(body: any, excludeId?: number) {
  const rows = await db.select().from(schema.customers);
  const name = norm(body.name);
  const company = norm(body.company);
  const email = norm(body.email);
  const phone = normPhone(body.phone);

  return (
    rows.find((r) => {
      if (excludeId && r.id === excludeId) return false;
      // Same name counts as a duplicate unless both records name a *different* company.
      if (name && norm(r.name) === name) {
        const rc = norm(r.company);
        if (!rc || !company || rc === company) return true;
      }
      if (email && norm(r.email) === email) return true;
      if (phone && normPhone(r.phone) === phone) return true;
      return false;
    }) ?? null
  );
}

function duplicateMessage(dup: { name: string; customerCode: string | null }) {
  return `This client already exists in the registry — ${dup.name} (${dup.customerCode ?? "no code"}). Open that profile and edit it instead of creating a duplicate.`;
}

/**
 * Unapplied receipt credit for a customer: money received but not yet set off
 * against any invoice. This is real spendable credit on the account, so it must
 * feed Available Credit — otherwise a customer who paid in advance shows zero.
 */
async function unappliedReceiptCredit(customerId: number) {
  const rows = await db.select().from(schema.receipts).where(eq(schema.receipts.customerId, customerId));
  if (!rows.length) return 0;

  const allocs = await db.select().from(schema.receiptAllocations);
  const total = rows.reduce((sum, r) => {
    const applied = allocs
      .filter((a) => a.receiptId === r.id)
      .reduce((s, a) => s + a.amountApplied, 0);
    return sum + Math.max(0, r.amount - applied);
  }, 0);

  return Math.round(total * 100) / 100;
}

async function computeFinancials(customerId: number) {
  const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, customerId));

  const custInvoices = await db
    .select()
    .from(schema.invoices)
    .where(eq(schema.invoices.customerId, customerId));

  const totalSales = custInvoices.reduce((s, i) => s + i.invoiceTotal, 0);
  const invoiceBalance = custInvoices.reduce((s, i) => s + i.balanceDue, 0);
  // Manual starting balance entered at account setup — Debit adds to what the customer
  // owes, Credit reduces it — folded into every Outstanding Debt / Owed figure so a
  // starting balance actually moves the number everywhere it's shown, not just on the
  // Customer Report tab.
  const startingBalanceSigned = customer
    ? (customer.balanceType === "Credit" ? -1 : 1) * (customer.startingBalance || 0)
    : 0;
  const outstandingBalance = invoiceBalance + startingBalanceSigned;
  const openInvoices = custInvoices.filter((i) => i.balanceDue > 0).length;

  let lastPaymentDate: string | null = null;
  for (const inv of custInvoices) {
    const payments = await db
      .select()
      .from(schema.invoicePayments)
      .where(eq(schema.invoicePayments.invoiceId, inv.id));
    for (const p of payments) {
      if (!lastPaymentDate || p.date > lastPaymentDate) lastPaymentDate = p.date;
    }
  }

  const unappliedCredit = await unappliedReceiptCredit(customerId);

  return {
    totalSales,
    outstandingBalance,
    openInvoices,
    lastPaymentDate,
    invoiceCount: custInvoices.length,
    unappliedCredit,
  };
}

/** Approved limit left, plus any advance credit already sitting on the account. */
function availableCreditFor(creditLimit: number, fin: { outstandingBalance: number; unappliedCredit: number }) {
  return Math.round((creditLimit - fin.outstandingBalance + fin.unappliedCredit) * 100) / 100;
}

async function buildStatement(customerId: number) {
  const entries = await db
    .select()
    .from(schema.customerLedger)
    .where(eq(schema.customerLedger.customerId, customerId))
    .orderBy(asc(schema.customerLedger.date), asc(schema.customerLedger.id));

  const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
  const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
  const openingBalance = entries.length ? entries[0].balance - entries[0].debit + entries[0].credit : 0;
  const closingBalance = entries.length ? entries[entries.length - 1].balance : openingBalance;

  return { entries, openingBalance, totalDebit, totalCredit, closingBalance };
}

/** "YYYY-MM" -> inclusive {from, to} bounds for that calendar month. */
function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Monthly Starting/Closing Balance carry-forward, computed live (never cached) so any
 * change to a prior invoice, payment or adjustment automatically ripples forward.
 *
 * Model: the manually-entered Starting Balance is the account's opening balance as at
 * `startingBalanceDate` (its "inception"). Every invoice issued, payment received and
 * adjustment posted since then accrues on top of it — so the balance at any date is
 * simply: manual starting balance + everything that happened between inception and
 * that date. A period's Starting Balance is the balance immediately before the period
 * began; the following period's Starting Balance is this period's Closing Balance —
 * automatically, because it is the same running total, just evaluated later.
 */
async function computeBalanceLedger(
  customerId: number,
  period: { from: string | null; to: string | null }
) {
  const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, customerId));

  const allInvoices = await db
    .select()
    .from(schema.invoices)
    .where(eq(schema.invoices.customerId, customerId))
    .orderBy(asc(schema.invoices.issueDate));

  const invoiceIds = allInvoices.map((i) => i.id);
  let allPayments: { date: string; amount: number }[] = [];
  if (invoiceIds.length) {
    const paymentRows = await db.select().from(schema.invoicePayments);
    allPayments = paymentRows
      .filter((p) => invoiceIds.includes(p.invoiceId))
      .map((p) => ({ date: p.date, amount: p.amount }));
  }

  const allAdjustments = await db
    .select()
    .from(schema.customerAdjustments)
    .where(eq(schema.customerAdjustments.customerId, customerId))
    .orderBy(asc(schema.customerAdjustments.date));

  const today = new Date().toISOString().slice(0, 10);
  const inception =
    customer?.startingBalanceDate ||
    allInvoices[0]?.issueDate ||
    allAdjustments[0]?.date ||
    period.from ||
    today;

  const signedManual = customer
    ? (customer.balanceType === "Credit" ? -1 : 1) * (customer.startingBalance || 0)
    : 0;

  const periodFrom = period.from || inception;
  const periodTo = period.to || today;

  const signedAdjustment = (a: { type: string; amount: number }) =>
    (a.type === "Credit" ? -1 : 1) * a.amount;

  // Balance immediately before `date` — everything from inception up to (not including) it.
  const balanceBefore = (date: string) => {
    const inv = allInvoices
      .filter((i) => i.issueDate >= inception && i.issueDate < date)
      .reduce((s, i) => s + i.invoiceTotal, 0);
    const pay = allPayments
      .filter((p) => p.date >= inception && p.date < date)
      .reduce((s, p) => s + p.amount, 0);
    const adj = allAdjustments
      .filter((a) => a.date >= inception && a.date < date)
      .reduce((s, a) => s + signedAdjustment(a), 0);
    return signedManual + inv - pay + adj;
  };

  const openingBalance = round2(periodFrom <= inception ? signedManual : balanceBefore(periodFrom));

  const periodInvoices = allInvoices.filter((i) => i.issueDate >= periodFrom && i.issueDate <= periodTo);
  const periodPayments = allPayments.filter((p) => p.date >= periodFrom && p.date <= periodTo);
  const periodAdjustments = allAdjustments.filter((a) => a.date >= periodFrom && a.date <= periodTo);

  const totalInvoicedPeriod = round2(periodInvoices.reduce((s, i) => s + i.invoiceTotal, 0));
  const totalPaymentsPeriod = round2(periodPayments.reduce((s, p) => s + p.amount, 0));
  const totalAdjustments = round2(periodAdjustments.reduce((s, a) => s + signedAdjustment(a), 0));

  const closingBalance = round2(openingBalance + totalInvoicedPeriod - totalPaymentsPeriod + totalAdjustments);

  return {
    periodFrom,
    periodTo,
    openingBalance,
    startingBalance: Math.abs(openingBalance),
    startingBalanceType: openingBalance < 0 ? "Credit" : "Debit",
    totalInvoicedPeriod,
    totalPaymentsPeriod,
    totalAdjustments,
    periodAdjustments,
    closingBalance: Math.abs(closingBalance),
    closingBalanceType: closingBalance < 0 ? "Credit" : "Debit",
    closingBalanceSigned: closingBalance,
  };
}

async function buildInvoiceStatement(
  customerId: number,
  filters: { dateFrom?: string; dateTo?: string; status?: string }
) {
  let rows = await db
    .select()
    .from(schema.invoices)
    .where(eq(schema.invoices.customerId, customerId))
    .orderBy(asc(schema.invoices.issueDate));

  // Displayed status is always the live balance/due-date fact, not the
  // possibly-stale stored snapshot — this is what "Overdue" means everywhere.
  rows = rows.map((r) => ({ ...r, status: liveStatus(r) }));

  if (filters.dateFrom) rows = rows.filter((r) => r.issueDate >= filters.dateFrom!);
  if (filters.dateTo) rows = rows.filter((r) => r.issueDate <= filters.dateTo!);
  if (filters.status) rows = rows.filter((r) => r.status === filters.status);

  let running = 0;
  const withRunning = rows.map((r) => {
    running += r.balanceDue;
    return { ...r, runningBalance: running };
  });

  const totalInvoices = withRunning.length;
  const totalSales = withRunning.reduce((s, r) => s + r.invoiceTotal, 0);
  const totalPayments = withRunning.reduce((s, r) => s + r.paymentsReceivedTotal, 0);
  const outstandingBalance = withRunning.reduce((s, r) => s + r.balanceDue, 0);
  // Overdue = balance > 0 AND due date before today — a balance/due-date
  // fact, computed live and never derived from the stored status label.
  const todayIso = new Date().toISOString().slice(0, 10);
  const overdueAmount = withRunning
    .filter((r) => r.balanceDue > 0.004 && r.dueDate && r.dueDate.slice(0, 10) < todayIso)
    .reduce((s, r) => s + r.balanceDue, 0);
  const creditBalance = await unappliedReceiptCredit(customerId);

  // Sort latest first for display, keep runningBalance computed chronologically
  const displayRows = [...withRunning].sort((a, b) => (a.issueDate < b.issueDate ? 1 : -1));

  return {
    rows: displayRows,
    summary: { totalInvoices, totalSales, totalPayments, outstandingBalance, overdueAmount, creditBalance },
  };
}


/* ============================================================
 * CUSTOMER SALES REPORT
 * One row per invoice line item (ticket / baggage add-on / other service)
 * on the left, receipts recorded against the customer on the right.
 * ==========================================================*/

export type ReportSalesRow = {
  date: string;
  invoiceNumber: string;
  itemDescription: string;
  name: string;
  sector: string;
  total: number;
  remark: string;
};

export type ReportPaymentRow = {
  date: string;
  amount: number;
  account: string;
  ref: string;
};

/** Inclusive ISO window for a full year, or a single month when `month` is given. */
function reportPeriod(year: number, month?: string) {
  if (month) {
    const m = Number(month);
    const last = new Date(year, m, 0).getDate();
    const mm = String(m).padStart(2, "0");
    return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
  }
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/** "603-1234567890" when the airline numeric code is known. */
function docNo(ticketNo: string | null, alCode: string | null) {
  const t = String(ticketNo ?? "").trim();
  const al = String(alCode ?? "").trim();
  if (!t) return "";
  if (!al || t.startsWith(al)) return t;
  return `${al}-${t}`;
}

async function buildCustomerReport(id: number, year: number, month?: string) {
  const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
  if (!customer) return null;

  const { from, to } = reportPeriod(year, month);
  const inPeriod = (d: string | null | undefined) => {
    const v = String(d ?? "").slice(0, 10);
    return !!v && v >= from && v <= to;
  };

  const invoices = (
    await db.select().from(schema.invoices).where(eq(schema.invoices.customerId, id))
  ).filter((inv) => inPeriod(inv.issueDate) && inv.status !== "Cancelled");

  const ids = invoices.map((i) => i.id);
  const byInvoice = new Map(invoices.map((i) => [i.id, i]));

  const [tickets, baggage, services] = ids.length
    ? await Promise.all([
        db.select().from(schema.invoiceTicketItems),
        db.select().from(schema.invoiceBaggageItems),
        db.select().from(schema.invoiceServiceItems),
      ])
    : [[], [], []];

  const salesRows: ReportSalesRow[] = [];

  for (const t of tickets as any[]) {
    const inv = byInvoice.get(t.invoiceId);
    if (!inv) continue;
    salesRows.push({
      date: inv.issueDate,
      invoiceNumber: inv.invoiceNumber,
      itemDescription: docNo(t.ticketNo, t.alCode) || t.type || "Ticket",
      name: t.passengerName ?? "",
      sector: t.sector ?? "",
      total: Number(t.invAmount ?? 0),
      remark: t.type && t.type !== "Ticket" ? t.type : "",
    });
  }

  for (const b of baggage as any[]) {
    const inv = byInvoice.get(b.invoiceId);
    if (!inv) continue;
    salesRows.push({
      date: inv.issueDate,
      invoiceNumber: inv.invoiceNumber,
      itemDescription: b.refNumber || b.type || "Extra Baggage",
      name: b.passengerName ?? "",
      sector: b.description ?? b.type ?? "",
      total: Number(b.total ?? 0),
      remark: b.note ?? "",
    });
  }

  for (const sv of services as any[]) {
    const inv = byInvoice.get(sv.invoiceId);
    if (!inv) continue;
    salesRows.push({
      date: inv.issueDate,
      invoiceNumber: inv.invoiceNumber,
      itemDescription: sv.description ?? sv.serviceType,
      name: sv.passengerName ?? "",
      sector: (sv.serviceType ?? "").toUpperCase(),
      total: Number(sv.total ?? 0),
      remark: sv.detail ?? "",
    });
  }

  salesRows.sort((a, b) =>
    a.date === b.date ? a.invoiceNumber.localeCompare(b.invoiceNumber) : a.date < b.date ? -1 : 1
  );

  const receiptRows = (
    await db.select().from(schema.receipts).where(eq(schema.receipts.customerId, id))
  ).filter((r) => inPeriod(r.paymentDate));

  const paymentRows: ReportPaymentRow[] = receiptRows
    .map((r) => ({
      date: r.paymentDate,
      amount: Number(r.amount ?? 0),
      account: r.bank || r.paymentMethod || "",
      ref: r.referenceNumber || r.receiptNumber || "",
    }))
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));

  const totalSales = salesRows.reduce((s, r) => s + r.total, 0);
  const totalPayments = paymentRows.reduce((s, r) => s + r.amount, 0);
  const startingBalance = Number(customer.startingBalance ?? 0);

  return {
    customer,
    header: {
      company: customer.company ?? "",
      contact: customer.name,
      phone: customer.phone ?? "",
      email: customer.email ?? "",
      businessType: customer.businessType ?? "",
      businessDetail: customer.businessDetail ?? "",
      businessRole: customer.businessRole ?? "",
      bankName: customer.bankName ?? "",
      bankAccountNumber: customer.bankAccountNumber ?? "",
      startingBalance,
      startingBalanceDate: customer.startingBalanceDate ?? "",
      periodFrom: from,
      periodTo: to,
      year,
      month: month ?? null,
      periodLabel: month ? `${from} to ${to}` : `Full Year ${year}`,
    },
    salesRows,
    paymentRows,
    totals: {
      startingBalance,
      totalSales,
      totalPayments,
      netMovement: totalSales - totalPayments,
      currentDue: startingBalance + totalSales - totalPayments,
    },
  };
}

export const customers = new Hono()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.customers)
      .orderBy(desc(schema.customers.createdAt));

    const withFinancials = await Promise.all(
      rows.map(async (r) => {
        const fin = await computeFinancials(r.id);
        return {
          ...r,
          outstandingBalance: fin.outstandingBalance,
          availableCredit: availableCreditFor(r.creditLimit, fin),
          unappliedCredit: fin.unappliedCredit,
          totalInvoiced: fin.totalSales,
          invoiceCount: fin.invoiceCount,
        };
      })
    );

    return c.json({ customers: withFinancials }, 200);
  })
  /**
   * Credit-risk feed for the dashboard: customers whose outstanding balance has
   * breached (or is close to breaching) their approved credit limit, plus a
   * consolidated due / overdue roll-up.
   */
  .get("/credit-alerts", async (c) => {
    const today = new Date().toISOString().slice(0, 10);
    const rows = await db.select().from(schema.customers);
    const allInvoices = await db.select().from(schema.invoices);

    const alerts = [];
    for (const r of rows) {
      const fin = await computeFinancials(r.id);
      const custInvoices = allInvoices.filter((i) => i.customerId === r.id);
      const overdueAmount = custInvoices
        .filter((i) => i.balanceDue > 0 && i.dueDate && i.dueDate < today)
        .reduce((s, i) => s + i.balanceDue, 0);
      const oldestOverdue = custInvoices
        .filter((i) => i.balanceDue > 0 && i.dueDate && i.dueDate < today)
        .map((i) => i.dueDate)
        .sort()[0];
      const daysOverdue = oldestOverdue
        ? Math.floor((Date.parse(today) - Date.parse(oldestOverdue)) / 86400000)
        : 0;

      const availableCredit = availableCreditFor(r.creditLimit, fin);
      const utilisation = r.creditLimit > 0 ? (fin.outstandingBalance / r.creditLimit) * 100 : 0;
      const exceededBy = availableCredit < 0 ? Math.abs(availableCredit) : 0;

      let level: "EXCEEDED" | "AT_LIMIT" | "NEAR_LIMIT" | "OK" = "OK";
      if (r.creditLimit > 0 && exceededBy > 0) level = "EXCEEDED";
      else if (r.creditLimit > 0 && utilisation >= 100) level = "AT_LIMIT";
      else if (r.creditLimit > 0 && utilisation >= 80) level = "NEAR_LIMIT";

      if (level === "OK") continue;

      alerts.push({
        id: r.id,
        name: r.name,
        customerCode: r.customerCode,
        company: r.company,
        phone: r.phone,
        customerType: r.customerType,
        status: r.status,
        creditLimit: r.creditLimit,
        outstandingBalance: fin.outstandingBalance,
        availableCredit,
        unappliedCredit: fin.unappliedCredit,
        exceededBy,
        utilisation,
        overdueAmount,
        daysOverdue,
        openInvoices: fin.openInvoices,
        level,
      });
    }

    const order = { EXCEEDED: 0, AT_LIMIT: 1, NEAR_LIMIT: 2, OK: 3 } as const;
    alerts.sort((a, b) => order[a.level] - order[b.level] || b.exceededBy - a.exceededBy || b.outstandingBalance - a.outstandingBalance);

    const totalDue = allInvoices.reduce((s, i) => s + i.balanceDue, 0);
    const totalOverdue = allInvoices
      .filter((i) => i.balanceDue > 0 && i.dueDate && i.dueDate < today)
      .reduce((s, i) => s + i.balanceDue, 0);

    return c.json(
      {
        alerts,
        summary: {
          exceededCount: alerts.filter((a) => a.level === "EXCEEDED").length,
          atLimitCount: alerts.filter((a) => a.level === "AT_LIMIT").length,
          nearLimitCount: alerts.filter((a) => a.level === "NEAR_LIMIT").length,
          totalExceededBy: alerts.reduce((s, a) => s + a.exceededBy, 0),
          totalDue,
          totalOverdue,
          totalNotYetDue: totalDue - totalOverdue,
        },
      },
      200
    );
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!row) return c.json({ error: "Not found" }, 404);
    return c.json({ customer: row }, 200);
  })
  .get("/:id/summary", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!row) return c.json({ error: "Not found" }, 404);
    const fin = await computeFinancials(id);
    const availableCredit = availableCreditFor(row.creditLimit, fin);
    return c.json(
      {
        summary: {
          customerId: row.id,
          customerCode: row.customerCode,
          creditLimit: row.creditLimit,
          outstandingBalance: fin.outstandingBalance,
          availableCredit,
          unappliedCredit: fin.unappliedCredit,
          totalSales: fin.totalSales,
          lastPaymentDate: fin.lastPaymentDate,
          openInvoices: fin.openInvoices,
          status: row.status,
        },
      },
      200
    );
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    if (!String(body.name ?? "").trim()) {
      return c.json({ error: "Client name is required." }, 400);
    }
    const dup = await findDuplicate(body);
    if (dup) {
      return c.json({ error: duplicateMessage(dup), duplicateId: dup.id }, 409);
    }
    const customerCode = body.customerCode || (await generateCustomerCode());
    const [row] = await db
      .insert(schema.customers)
      .values({
        customerCode,
        name: body.name,
        company: body.company ?? null,
        address: body.address ?? null,
        phone: body.phone ?? null,
        email: body.email ?? null,
        customerType: body.customerType ?? "Individual",
        status: body.status ?? "Active",
        creditLimit: Number(body.creditLimit || 0),
        classification: body.classification ?? "Standard",
        priorityRank: body.priorityRank ?? "Normal",
        directTicketingProgram: Boolean(body.directTicketingProgram),
        lastBookingStatus: body.lastBookingStatus ?? null,
        businessType: body.businessType ?? null,
        businessDetail: body.businessDetail ?? null,
        businessRole: body.businessRole ?? null,
        bankName: body.bankName ?? null,
        bankAccountNumber: body.bankAccountNumber ?? null,
        startingBalance: Number(body.startingBalance || 0),
        balanceType: body.balanceType === "Credit" ? "Credit" : "Debit",
        startingBalanceDate: body.startingBalanceDate || null,
        openingBalanceRemarks: body.openingBalanceRemarks ?? null,
      })
      .returning();

    // Baseline audit entry so the account's opening balance history starts here.
    if (Number(body.startingBalance || 0) !== 0) {
      await db.insert(schema.customerBalanceAuditLog).values({
        customerId: row.id,
        customerName: row.name,
        oldAmount: 0,
        oldBalanceType: "Debit",
        oldDate: null,
        newAmount: Number(body.startingBalance || 0),
        newBalanceType: body.balanceType === "Credit" ? "Credit" : "Debit",
        newDate: body.startingBalanceDate || null,
        remarks: body.openingBalanceRemarks ?? null,
        performedBy: "Admin User",
      });
    }
    return c.json({ customer: row }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    if (!String(body.name ?? "").trim()) {
      return c.json({ error: "Client name is required." }, 400);
    }
    const dup = await findDuplicate(body, id);
    if (dup) {
      return c.json({ error: duplicateMessage(dup), duplicateId: dup.id }, 409);
    }
    const [row] = await db
      .update(schema.customers)
      .set({
        name: body.name,
        company: body.company ?? null,
        address: body.address ?? null,
        phone: body.phone ?? null,
        email: body.email ?? null,
        customerType: body.customerType ?? "Individual",
        status: body.status ?? "Active",
        creditLimit: Number(body.creditLimit || 0),
        classification: body.classification ?? "Standard",
        priorityRank: body.priorityRank ?? "Normal",
        directTicketingProgram: Boolean(body.directTicketingProgram),
        lastBookingStatus: body.lastBookingStatus ?? null,
        businessType: body.businessType ?? null,
        businessDetail: body.businessDetail ?? null,
        businessRole: body.businessRole ?? null,
        bankName: body.bankName ?? null,
        bankAccountNumber: body.bankAccountNumber ?? null,
        // Starting Balance is managed exclusively through PATCH /:id/starting-balance,
        // which keeps a full audit trail — the general profile edit never touches it.
      })
      .where(eq(schema.customers.id, id))
      .returning();
    return c.json({ customer: row }, 200);
  })
  .patch("/:id/credit-limit", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db
      .update(schema.customers)
      .set({ creditLimit: Number(body.creditLimit || 0) })
      .where(eq(schema.customers.id, id))
      .returning();
    return c.json({ customer: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.delete(schema.customers).where(eq(schema.customers.id, id));
    return c.json({ ok: true }, 200);
  })

  // Invoices linked to this customer
  .get("/:id/invoices", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.invoices)
      .where(eq(schema.invoices.customerId, id))
      .orderBy(desc(schema.invoices.createdAt));
    return c.json({ invoices: rows }, 200);
  })

  // Purchase orders linked to this customer
  .get("/:id/purchase-orders", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.purchaseOrders)
      .where(eq(schema.purchaseOrders.customerId, id))
      .orderBy(desc(schema.purchaseOrders.createdAt));
    return c.json({ purchaseOrders: rows }, 200);
  })

  // Customer Statement Center — live, invoice-driven
  .get("/:id/invoice-statement", async (c) => {
    const id = Number(c.req.param("id"));
    const { dateFrom, dateTo, status } = c.req.query();
    const result = await buildInvoiceStatement(id, { dateFrom, dateTo, status });
    return c.json(result, 200);
  })
  .get("/:id/invoice-statement/pdf", async (c) => {
    const id = Number(c.req.param("id"));
    const { dateFrom, dateTo, status } = c.req.query();
    const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!customer) return c.json({ error: "Not found" }, 404);
    const { rows, summary } = await buildInvoiceStatement(id, { dateFrom, dateTo, status });
    const periodLabel =
      dateFrom || dateTo ? `${dateFrom || "Inception"} to ${dateTo || "Present"}` : "All Time";
    const pdfBuffer = await renderInvoiceStatementPdf(customer, rows, summary, periodLabel);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="Customer-Statement-${customer.customerCode}.pdf"`);
    return c.body(pdfBuffer as any, 200);
  })
  .get("/:id/invoice-statement/excel", async (c) => {
    const id = Number(c.req.param("id"));
    const { dateFrom, dateTo, status } = c.req.query();
    const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!customer) return c.json({ error: "Not found" }, 404);
    const { rows, summary } = await buildInvoiceStatement(id, { dateFrom, dateTo, status });
    const excelPeriod =
      dateFrom || dateTo ? `${dateFrom || "Inception"} to ${dateTo || "Present"}` : "All Time";
    const excelBuffer = await renderInvoiceStatementExcel(customer, rows, summary, excelPeriod);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="Customer-Statement-${customer.customerCode}.xlsx"`);
    return c.body(excelBuffer as any, 200);
  })

  // Manual Starting Balance — set once at account setup, editable later by authorized users
  // with a full audit trail (old amount, new amount, date, time, user).
  .patch("/:id/starting-balance", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [existing] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!existing) return c.json({ error: "Not found" }, 404);

    const newAmount = Number(body.startingBalance || 0);
    const newType = body.balanceType === "Credit" ? "Credit" : "Debit";
    const newDate = body.startingBalanceDate || null;
    const newRemarks = body.openingBalanceRemarks ?? null;

    const [row] = await db
      .update(schema.customers)
      .set({
        startingBalance: newAmount,
        balanceType: newType,
        startingBalanceDate: newDate,
        openingBalanceRemarks: newRemarks,
      })
      .where(eq(schema.customers.id, id))
      .returning();

    await db.insert(schema.customerBalanceAuditLog).values({
      customerId: id,
      customerName: existing.name,
      oldAmount: existing.startingBalance ?? 0,
      oldBalanceType: existing.balanceType ?? "Debit",
      oldDate: existing.startingBalanceDate,
      newAmount,
      newBalanceType: newType,
      newDate,
      remarks: newRemarks,
      performedBy: body.performedBy || "Admin User",
    });

    return c.json({ customer: row }, 200);
  })
  .get("/:id/starting-balance/audit", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.customerBalanceAuditLog)
      .where(eq(schema.customerBalanceAuditLog.customerId, id))
      .orderBy(desc(schema.customerBalanceAuditLog.createdAt));
    return c.json({ audit: rows }, 200);
  })

  // Manual ledger adjustments — factored into the Starting/Closing Balance carry-forward.
  .get("/:id/adjustments", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.customerAdjustments)
      .where(eq(schema.customerAdjustments.customerId, id))
      .orderBy(desc(schema.customerAdjustments.date));
    return c.json({ adjustments: rows }, 200);
  })
  .post("/:id/adjustments", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    if (!body.date || !Number(body.amount)) {
      return c.json({ error: "Date and amount are required." }, 400);
    }
    const [row] = await db
      .insert(schema.customerAdjustments)
      .values({
        customerId: id,
        date: body.date,
        type: body.type === "Credit" ? "Credit" : "Debit",
        amount: Number(body.amount || 0),
        remark: body.remark ?? null,
        createdBy: body.createdBy || "Admin User",
      })
      .returning();
    return c.json({ adjustment: row }, 201);
  })
  .delete("/:id/adjustments/:adjId", async (c) => {
    const adjId = Number(c.req.param("adjId"));
    await db.delete(schema.customerAdjustments).where(eq(schema.customerAdjustments.id, adjId));
    return c.json({ ok: true }, 200);
  })

  // Ledger
  .get("/:id/ledger", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.customerLedger)
      .where(eq(schema.customerLedger.customerId, id))
      .orderBy(asc(schema.customerLedger.date), asc(schema.customerLedger.id));
    return c.json({ ledger: rows }, 200);
  })
  .post("/:id/ledger", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const existing = await db
      .select()
      .from(schema.customerLedger)
      .where(eq(schema.customerLedger.customerId, id))
      .orderBy(desc(schema.customerLedger.id))
      .limit(1);
    const prevBalance = existing[0]?.balance ?? 0;
    const debit = Number(body.debit || 0);
    const credit = Number(body.credit || 0);
    const balance = prevBalance + debit - credit;
    const [row] = await db
      .insert(schema.customerLedger)
      .values({ customerId: id, date: body.date, description: body.description, debit, credit, balance })
      .returning();
    return c.json({ entry: row }, 201);
  })
  .delete("/:id/ledger/:entryId", async (c) => {
    const entryId = Number(c.req.param("entryId"));
    await db.delete(schema.customerLedger).where(eq(schema.customerLedger.id, entryId));
    return c.json({ ok: true }, 200);
  })

  // Travelers
  .get("/:id/travelers", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.travelers)
      .where(eq(schema.travelers.customerId, id))
      .orderBy(desc(schema.travelers.createdAt));
    return c.json({ travelers: rows }, 200);
  })
  .post("/:id/travelers", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db
      .insert(schema.travelers)
      .values({
        customerId: id,
        surname: body.surname,
        otherNames: body.otherNames ?? null,
        passportNumber: body.passportNumber ?? null,
        nationality: body.nationality ?? null,
        dob: body.dob ?? null,
        expiryDate: body.expiryDate ?? null,
      })
      .returning();
    return c.json({ traveler: row }, 201);
  })
  .delete("/:id/travelers/:travelerId", async (c) => {
    const travelerId = Number(c.req.param("travelerId"));
    await db.delete(schema.travelers).where(eq(schema.travelers.id, travelerId));
    return c.json({ ok: true }, 200);
  })

  // Documents
  .get("/:id/documents", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.customerDocuments)
      .where(eq(schema.customerDocuments.customerId, id))
      .orderBy(desc(schema.customerDocuments.uploadedAt));

    const withUrls = await Promise.all(
      rows.map(async (r) => {
        const url = await getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: r.fileKey }),
          { expiresIn: 3600 }
        );
        return { ...r, url };
      })
    );

    return c.json({ documents: withUrls }, 200);
  })
  .post("/:id/documents/presign", async (c) => {
    const id = c.req.param("id");
    const { filename, contentType } = await c.req.json();
    const key = `customer-documents/${id}/${Date.now()}-${filename}`;
    const url = await getSignedUrl(
      s3,
      new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, ContentType: contentType }),
      { expiresIn: 600 }
    );
    return c.json({ url, key }, 200);
  })
  .post("/:id/documents", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db
      .insert(schema.customerDocuments)
      .values({
        customerId: id,
        category: body.category,
        fileName: body.fileName,
        fileKey: body.fileKey,
        contentType: body.contentType ?? null,
        expiryDate: body.expiryDate ?? null,
      })
      .returning();
    return c.json({ document: row }, 201);
  })
  .delete("/:id/documents/:docId", async (c) => {
    const docId = Number(c.req.param("docId"));
    const [doc] = await db.select().from(schema.customerDocuments).where(eq(schema.customerDocuments.id, docId));
    if (doc) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: doc.fileKey }));
      } catch {}
    }
    await db.delete(schema.customerDocuments).where(eq(schema.customerDocuments.id, docId));
    return c.json({ ok: true }, 200);
  })

  // Statement
  .get("/:id/statement", async (c) => {
    const id = Number(c.req.param("id"));
    const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!customer) return c.json({ error: "Not found" }, 404);
    const stmt = await buildStatement(id);
    return c.json({ customer, ...stmt }, 200);
  })
  .get("/:id/statement/pdf", async (c) => {
    const id = Number(c.req.param("id"));
    const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!customer) return c.json({ error: "Not found" }, 404);
    const stmt = await buildStatement(id);
    const pdfBuffer = await renderStatementPdf(customer, stmt);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="Statement-${customer.customerCode}.pdf"`);
    return c.body(pdfBuffer as any, 200);
  })
  .get("/:id/statement/excel", async (c) => {
    const id = Number(c.req.param("id"));
    const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, id));
    if (!customer) return c.json({ error: "Not found" }, 404);
    const stmt = await buildStatement(id);
    const excelBuffer = await renderStatementExcel(customer, stmt);
    c.header(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    c.header("Content-Disposition", `attachment; filename="Statement-${customer.customerCode}.xlsx"`);
    return c.body(excelBuffer as any, 200);
  })

  // Customer Sales Report — mirrors the client's Excel sales report layout
  .get("/:id/report", async (c) => {
    const id = Number(c.req.param("id"));
    const { year, month } = c.req.query();
    const y = Number(year) || new Date().getFullYear();
    const result = await buildCustomerReport(id, y, month || undefined);
    if (!result) return c.json({ error: "Not found" }, 404);
    return c.json(result, 200);
  })
  .get("/:id/report/pdf", async (c) => {
    const id = Number(c.req.param("id"));
    const { year, month } = c.req.query();
    const y = Number(year) || new Date().getFullYear();
    const result = await buildCustomerReport(id, y, month || undefined);
    if (!result) return c.json({ error: "Not found" }, 404);
    const pdfBuffer = await renderCustomerReportPdf(result);
    c.header("Content-Type", "application/pdf");
    c.header(
      "Content-Disposition",
      `inline; filename="Customer-Report-${result.customer.customerCode ?? id}-${y}.pdf"`
    );
    return c.body(pdfBuffer as any, 200);
  })
  .get("/:id/report/excel", async (c) => {
    const id = Number(c.req.param("id"));
    const { year, month } = c.req.query();
    const y = Number(year) || new Date().getFullYear();
    const result = await buildCustomerReport(id, y, month || undefined);
    if (!result) return c.json({ error: "Not found" }, 404);
    const excelBuffer = await renderCustomerReportExcel(result);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header(
      "Content-Disposition",
      `attachment; filename="Customer-Report-${result.customer.customerCode ?? id}-${y}.xlsx"`
    );
    return c.body(excelBuffer as any, 200);
  })

  // Notes
  .get("/:id/notes", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db
      .select()
      .from(schema.customerNotes)
      .where(eq(schema.customerNotes.customerId, id))
      .orderBy(desc(schema.customerNotes.createdAt));
    return c.json({ notes: rows }, 200);
  })
  .post("/:id/notes", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db
      .insert(schema.customerNotes)
      .values({ customerId: id, category: body.category ?? "Staff", content: body.content })
      .returning();
    return c.json({ note: row }, 201);
  })
  .delete("/:id/notes/:noteId", async (c) => {
    const noteId = Number(c.req.param("noteId"));
    await db.delete(schema.customerNotes).where(eq(schema.customerNotes.id, noteId));
    return c.json({ ok: true }, 200);
  });
