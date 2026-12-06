import { Hono } from "hono";
import { eq, desc, asc, and } from "drizzle-orm";
import { db } from "../database";
import * as schema from "../database/schema";
import { extractPdfText, parseBspStatementText, normaliseDate } from "../lib/bsp-parser";
import { buildLedgerRows } from "./ledger";
import { renderBspCheckPdf } from "../pdf/bsp-check-render";
import { renderBspCheckExcel } from "../excel/bsp-check-excel";

export type BspMatchStatus =
  | "Matched"
  | "Amount Mismatch"
  | "Missing in Ledger"
  | "Missing in BSP"
  | "Manual Review";

export type BspCheckRow = {
  id: string;
  bspTicketNo: string;
  ledgerTicketNo: string;
  trnc: string;
  issueDate: string;
  ledgerTotal: number;
  bspBalancePayable: number;
  difference: number;
  status: BspMatchStatus;
  confidence: "high" | "low";
  parseNote: string | null;
  /** Drill-down targets for the "View Ledger Entry" action. */
  invoiceId: number | null;
  poId: number | null;
  invoiceNumber: string | null;
  poNumber: string | null;
  customer: string | null;
  passenger: string | null;
  /** PAYMENT STATUS carried by the matched Master Ledger row. */
  paymentStatus: string | null;
  bspStatus: string | null;
  /** Issue date exactly as printed on the BSP statement. */
  bspIssueDate: string;
  /** Automatic result — a manual decision never overwrites it. */
  autoStatus: BspMatchStatus;
  manualVerified: boolean;
  manualDecision: ManualDecision | null;
  linkedTicketNo: string | null;
  reviewer: string | null;
  reviewNotes: string | null;
  reviewedAt: string | null;
  fareAmount: number;
  taxAmount: number;
  coblAmount: number;
  commission: number;
  transactionAmount: number;
};

export type ManualDecision = "match" | "mismatch" | "linked" | "pending";

export type BspLedgerCandidate = {
  ticketNo: string;
  issueDate: string;
  ledgerTotal: number;
  poNumber: string | null;
  invoiceNumber: string | null;
  customer: string | null;
  passenger: string | null;
  paymentStatus: string | null;
  invoiceId: number | null;
  poId: number | null;
};

export type BspCheckSummary = {
  totalBspRecords: number;
  matched: number;
  amountMismatch: number;
  missingInLedger: number;
  missingInBsp: number;
  manualReview: number;
  bspTotalBalancePayable: number;
  ledgerTotal: number;
  totalDifference: number;
  manuallyVerified: number;
};

export type BspStatementMeta = {
  id: number;
  fileName: string;
  billingPeriod: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  recordCount: number;
  totalBalancePayable: number;
  lowConfidenceCount: number;
  uploadedAt: string | null;
};

const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

/**
 * Ticket numbers are compared on the COMPLETE number including the airline
 * prefix ("603-2903674362"). Only spaces and hyphens are ignored — every digit
 * still has to be identical, so tickets that differ in the final digit can
 * never match each other.
 */
const ticketKey = (value: string | null | undefined) =>
  String(value ?? "")
    .replace(/[\s-]/g, "")
    .replace(/\D/g, "");

/** The 10-digit document number, i.e. the ticket number without its airline prefix. */
const docKey = (value: string | null | undefined) => {
  const digits = ticketKey(value);
  return digits.length > 10 ? digits.slice(-10) : digits;
};

type LedgerRow = Awaited<ReturnType<typeof buildLedgerRows>>[number];

/**
 * Rebuilding every ledger row is expensive, so the reconciliation, the manual
 * check search and the exports share a short-lived cache.
 */
let ledgerCache: { at: number; rows: LedgerRow[] } | null = null;
async function ticketLedgerRows(force = false) {
  if (!force && ledgerCache && Date.now() - ledgerCache.at < 60_000) return ledgerCache.rows;
  const rows = (await buildLedgerRows()).filter((r) => ticketKey(r.ticketNo).length >= 8);
  ledgerCache = { at: Date.now(), rows };
  return rows;
}

function candidateOf(row: LedgerRow): BspLedgerCandidate {
  return {
    ticketNo: row.ticketNo ?? "",
    issueDate: String(row.issueDate ?? "").slice(0, 10),
    ledgerTotal: r2(row.ticketTotal),
    poNumber: row.poNumber ?? null,
    invoiceNumber: row.invoiceNumber ?? null,
    customer: row.customer ?? null,
    passenger: row.passenger ?? null,
    paymentStatus: row.paymentStatus ?? null,
    invoiceId: row.invoiceId ?? null,
    poId: row.poId ?? null,
  };
}

function statementMeta(row: any): BspStatementMeta {
  return {
    id: row.id,
    fileName: row.fileName,
    billingPeriod: row.billingPeriod ?? null,
    periodFrom: row.periodFrom ?? null,
    periodTo: row.periodTo ?? null,
    recordCount: row.recordCount ?? 0,
    totalBalancePayable: r2(row.totalBalancePayable ?? 0),
    lowConfidenceCount: row.lowConfidenceCount ?? 0,
    uploadedAt: row.uploadedAt instanceof Date ? row.uploadedAt.toISOString() : (row.uploadedAt ?? null),
  };
}

/**
 * Reconcile one stored BSP statement against the Master Ledger.
 * Read-only: no ledger, invoice or purchase order row is touched.
 */
async function buildReconciliation(statementId: number) {
  const [statement] = await db
    .select()
    .from(schema.bspStatements)
    .where(eq(schema.bspStatements.id, statementId));
  if (!statement) return null;

  const records = await db
    .select()
    .from(schema.bspStatementRecords)
    .where(eq(schema.bspStatementRecords.statementId, statementId))
    .orderBy(asc(schema.bspStatementRecords.sortOrder));

  const manualReviews = await db
    .select()
    .from(schema.bspManualReviews)
    .where(eq(schema.bspManualReviews.statementId, statementId));
  const reviewByRow = new Map(manualReviews.map((m) => [m.rowKey, m]));

  // Master Ledger ticket rows — TICKET NO is already "AL Code-Document No".
  const ledgerRows = await ticketLedgerRows();
  const ledgerByKey = new Map<string, LedgerRow>();
  const ledgerByDoc = new Map<string, LedgerRow[]>();
  for (const row of ledgerRows) {
    const key = ticketKey(row.ticketNo);
    if (!ledgerByKey.has(key)) ledgerByKey.set(key, row);
    const doc = docKey(row.ticketNo);
    const list = ledgerByDoc.get(doc) ?? [];
    list.push(row);
    ledgerByDoc.set(doc, list);
  }

  /**
   * Full ticket number first. A BSP line whose airline prefix could not be read
   * falls back to an exact 10-digit document-number match, and only when that
   * document number is unique in the ledger.
   */
  const findLedger = (ticket: string | null | undefined) => {
    const full = ticketKey(ticket);
    if (full.length < 8) return undefined;
    const direct = ledgerByKey.get(full);
    if (direct) return direct;
    if (full.length <= 10) {
      const byDoc = ledgerByDoc.get(full);
      if (byDoc && byDoc.length === 1) return byDoc[0];
    }
    return undefined;
  };

  const periodFrom = statement.periodFrom ? normaliseDate(statement.periodFrom) : "";
  const periodTo = statement.periodTo ? normaliseDate(statement.periodTo) : "";
  const inPeriod = (iso: string) => {
    const d = String(iso ?? "").slice(0, 10);
    if (!d) return false;
    if (periodFrom && d < periodFrom) return false;
    if (periodTo && d > periodTo) return false;
    return Boolean(periodFrom || periodTo);
  };

  const rows: BspCheckRow[] = [];
  const usedLedgerKeys = new Set<string>();

  for (const rec of records) {
    const bspTicketNo =
      rec.ticketNo || [rec.airCode, rec.documentNumber].filter(Boolean).join("-") || "—";
    const rowKey = `bsp-${rec.id}`;
    const review = reviewByRow.get(rowKey);

    let ledger = findLedger(bspTicketNo);
    let linkedTicketNo: string | null = null;
    if (review?.decision === "linked" && review.linkedTicketNo) {
      const manual = ledgerByKey.get(ticketKey(review.linkedTicketNo));
      if (manual) {
        ledger = manual;
        linkedTicketNo = review.linkedTicketNo;
      }
    }
    if (ledger) usedLedgerKeys.add(ticketKey(ledger.ticketNo));

    const bspAmount = r2(rec.balancePayable ?? 0);
    const ledgerTotal = ledger ? r2(ledger.ticketTotal) : 0;
    // Difference = BSP Balance Payable - Master Ledger Total.
    const difference = ledger ? r2(bspAmount - ledgerTotal) : 0;

    let autoStatus: BspMatchStatus;
    if (rec.confidence === "low") autoStatus = "Manual Review";
    else if (!ledger) autoStatus = "Missing in Ledger";
    else if (Math.abs(difference) < 0.005) autoStatus = "Matched";
    else autoStatus = "Amount Mismatch";

    let status = autoStatus;
    if (review?.decision === "match") status = "Matched";
    else if (review?.decision === "mismatch") status = "Amount Mismatch";
    else if (review?.decision === "pending") status = "Manual Review";
    else if (review?.decision === "linked")
      status = !ledger ? "Missing in Ledger" : Math.abs(difference) < 0.005 ? "Matched" : "Amount Mismatch";

    rows.push({
      id: rowKey,
      bspTicketNo,
      ledgerTicketNo: ledger?.ticketNo ?? "—",
      trnc: rec.trnc ?? "",
      // Issue date is taken from the matched Master Ledger record, falling back
      // to the date printed on the BSP statement.
      issueDate: String(ledger?.issueDate ?? "").slice(0, 10) || (rec.issueDate ?? ""),
      ledgerTotal,
      bspBalancePayable: bspAmount,
      difference,
      status,
      confidence: (rec.confidence as "high" | "low") ?? "high",
      parseNote: rec.parseNote ?? null,
      invoiceId: ledger?.invoiceId ?? null,
      poId: ledger?.poId ?? null,
      invoiceNumber: ledger?.invoiceNumber ?? null,
      poNumber: ledger?.poNumber ?? null,
      customer: ledger?.customer ?? null,
      passenger: ledger?.passenger ?? null,
      paymentStatus: ledger?.paymentStatus ?? null,
      bspStatus: ledger?.bspStatus ?? null,
      bspIssueDate: rec.issueDate ?? "",
      autoStatus,
      manualVerified: review ? review.decision !== "pending" : false,
      manualDecision: (review?.decision as ManualDecision | undefined) ?? null,
      linkedTicketNo,
      reviewer: review?.reviewer ?? null,
      reviewNotes: review?.notes ?? null,
      reviewedAt: review?.reviewedAt ?? null,
      fareAmount: r2(rec.fareAmount ?? 0),
      taxAmount: r2(rec.taxAmount ?? 0),
      coblAmount: r2(rec.coblAmount ?? 0),
      commission: r2(rec.commission ?? 0),
      transactionAmount: r2(rec.transactionAmount ?? 0),
    });
  }

  // Missing in BSP — a ticket sitting in the Master Ledger inside the statement's
  // billing period that the BSP statement never billed.
  for (const row of ledgerRows) {
    const key = ticketKey(row.ticketNo);
    if (usedLedgerKeys.has(key)) continue;
    if (!inPeriod(row.issueDate)) continue;
    const rowKey = `ledger-${key}-${row.invoiceId ?? 0}`;
    const review = reviewByRow.get(rowKey);
    let status: BspMatchStatus = "Missing in BSP";
    if (review?.decision === "match") status = "Matched";
    else if (review?.decision === "mismatch") status = "Amount Mismatch";
    else if (review?.decision === "pending" || review?.decision === "linked") status = "Manual Review";
    rows.push({
      id: rowKey,
      bspTicketNo: "—",
      ledgerTicketNo: row.ticketNo ?? "—",
      trnc: "",
      issueDate: String(row.issueDate ?? "").slice(0, 10),
      ledgerTotal: r2(row.ticketTotal),
      bspBalancePayable: 0,
      difference: r2(0 - row.ticketTotal),
      status,
      confidence: "high",
      parseNote: null,
      invoiceId: row.invoiceId,
      poId: row.poId,
      invoiceNumber: row.invoiceNumber ?? null,
      poNumber: row.poNumber ?? null,
      customer: row.customer ?? null,
      passenger: row.passenger ?? null,
      paymentStatus: row.paymentStatus ?? null,
      bspStatus: row.bspStatus ?? null,
      bspIssueDate: "",
      autoStatus: "Missing in BSP",
      manualVerified: review ? review.decision !== "pending" : false,
      manualDecision: (review?.decision as ManualDecision | undefined) ?? null,
      linkedTicketNo: review?.linkedTicketNo ?? null,
      reviewer: review?.reviewer ?? null,
      reviewNotes: review?.notes ?? null,
      reviewedAt: review?.reviewedAt ?? null,
      fareAmount: 0,
      taxAmount: 0,
      coblAmount: 0,
      commission: 0,
      transactionAmount: 0,
    });
  }

  const count = (s: BspMatchStatus) => rows.filter((r) => r.status === s).length;
  const summary: BspCheckSummary = {
    totalBspRecords: records.length,
    matched: count("Matched"),
    amountMismatch: count("Amount Mismatch"),
    missingInLedger: count("Missing in Ledger"),
    missingInBsp: count("Missing in BSP"),
    manualReview: count("Manual Review"),
    bspTotalBalancePayable: r2(rows.reduce((s, r) => s + r.bspBalancePayable, 0)),
    ledgerTotal: r2(rows.reduce((s, r) => s + r.ledgerTotal, 0)),
    totalDifference: 0,
    manuallyVerified: rows.filter((r) => r.manualVerified).length,
  };
  summary.totalDifference = r2(summary.bspTotalBalancePayable - summary.ledgerTotal);

  return { statement: statementMeta(statement), rows, summary };
}

export const bspCheck = new Hono()
  .get("/statements", async (c) => {
    const rows = await db.select().from(schema.bspStatements).orderBy(desc(schema.bspStatements.id));
    return c.json({ statements: rows.map(statementMeta) }, 200);
  })
  /** Upload one BSP statement PDF — extracted, stored, never modified. */
  .post("/statements/upload", async (c) => {
    const form = await c.req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return c.json({ error: "No PDF file uploaded" }, 400);
    if (file.size > 25 * 1024 * 1024) return c.json({ error: "PDF is larger than 25 MB" }, 400);

    let text = "";
    try {
      text = await extractPdfText(new Uint8Array(await file.arrayBuffer()));
    } catch {
      return c.json({ error: "Could not read this PDF. A text-based BSP statement is required." }, 400);
    }
    if (text.replace(/\s/g, "").length < 20) {
      return c.json(
        { error: "No text layer found in this PDF — it looks scanned. Upload the original BSP statement PDF." },
        400
      );
    }

    const parsed = parseBspStatementText(text);
    if (parsed.records.length === 0) {
      return c.json({ error: "No BSP transaction lines could be extracted from this statement." }, 400);
    }

    const lowConfidence = parsed.records.filter((r) => r.confidence === "low").length;
    const total = parsed.records.reduce((s, r) => s + r.balancePayable, 0);

    const [statement] = await db
      .insert(schema.bspStatements)
      .values({
        fileName: file.name || "bsp-statement.pdf",
        billingPeriod: parsed.billingPeriod,
        periodFrom: parsed.periodFrom,
        periodTo: parsed.periodTo,
        recordCount: parsed.records.length,
        totalBalancePayable: r2(total),
        lowConfidenceCount: lowConfidence,
        uploadedAt: new Date(),
      })
      .returning();

    await db.insert(schema.bspStatementRecords).values(
      parsed.records.map((r, i) => ({
        statementId: statement.id,
        airCode: r.airCode || null,
        trnc: r.trnc || null,
        documentNumber: r.documentNumber || null,
        ticketNo: r.ticketNo || null,
        issueDate: r.issueDate || null,
        transactionAmount: r2(r.transactionAmount),
        fareAmount: r2(r.fareAmount),
        taxAmount: r2(r.taxAmount),
        coblAmount: r2(r.coblAmount),
        commission: r2(r.commission),
        balancePayable: r2(r.balancePayable),
        confidence: r.confidence,
        parseNote: r.parseNote,
        rawLine: r.rawLine,
        sortOrder: i,
      }))
    );

    const result = await buildReconciliation(statement.id);
    if (!result) return c.json({ error: "Statement stored but reconciliation failed" }, 500);
    return c.json(result, 200);
  })
  .get("/statements/:id/reconciliation", async (c) => {
    const result = await buildReconciliation(Number(c.req.param("id")));
    if (!result) return c.json({ error: "Statement not found" }, 404);
    return c.json(result, 200);
  })
  .get("/statements/:id/reconciliation/pdf", async (c) => {
    const result = await buildReconciliation(Number(c.req.param("id")));
    if (!result) return c.json({ error: "Statement not found" }, 404);
    const buf = await renderBspCheckPdf(result.statement, result.rows, result.summary);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="BSP_Reconciliation_${
          result.statement.billingPeriod ?? result.statement.id
        }.pdf"`,
      },
    });
  })
  .get("/statements/:id/reconciliation/excel", async (c) => {
    const result = await buildReconciliation(Number(c.req.param("id")));
    if (!result) return c.json({ error: "Statement not found" }, 404);
    const buf = await renderBspCheckExcel(result.statement, result.rows, result.summary);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="BSP_Reconciliation_${
          result.statement.billingPeriod ?? result.statement.id
        }.xlsx"`,
      },
    });
  })
  /**
   * Manual Check search — suggested Master Ledger tickets for one BSP line.
   * Read-only lookup over the ledger; nothing is written.
   */
  .get("/ledger-candidates", async (c) => {
    const q = String(c.req.query("q") ?? "").trim();
    const ticket = String(c.req.query("ticket") ?? "").trim();
    const rows = await ticketLedgerRows();
    const norm = (v: unknown) => String(v ?? "").replace(/[\s-]/g, "").toLowerCase();
    const needle = norm(q);

    let list = rows;
    if (needle) {
      list = rows.filter((r) =>
        [r.ticketNo, r.passenger, r.customer, r.poNumber, r.invoiceNumber].some((v) =>
          norm(v).includes(needle)
        )
      );
    } else {
      const key = ticketKey(ticket);
      const tail = key.slice(-6);
      list = tail
        ? rows.filter((r) => {
            const k = ticketKey(r.ticketNo);
            return k === key || docKey(r.ticketNo) === docKey(key) || k.slice(-6) === tail;
          })
        : [];
      if (list.length === 0) list = rows.slice(0, 25);
    }
    return c.json({ candidates: list.slice(0, 25).map(candidateOf) }, 200);
  })
  /**
   * Save one manual review decision. The automatic result is always recomputed
   * and returned next to it, so a manual decision never silently replaces it.
   */
  .post("/statements/:id/manual-review", async (c) => {
    const statementId = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => null);
    const rowKey = String(body?.rowKey ?? "").trim();
    const decision = String(body?.decision ?? "").trim() as ManualDecision;
    if (!rowKey) return c.json({ error: "rowKey is required" }, 400);
    if (!["match", "mismatch", "linked", "pending"].includes(decision))
      return c.json({ error: "Unknown review decision" }, 400);
    const linkedTicketNo = body?.linkedTicketNo ? String(body.linkedTicketNo).trim() : null;
    if (decision === "linked" && !linkedTicketNo)
      return c.json({ error: "Select a Master Ledger ticket to link" }, 400);

    const values = {
      statementId,
      rowKey,
      bspTicketNo: body?.bspTicketNo ? String(body.bspTicketNo).trim() : null,
      decision,
      linkedTicketNo,
      reviewer: body?.reviewer ? String(body.reviewer).trim() : null,
      notes: body?.notes ? String(body.notes).trim() : null,
      reviewedAt: new Date().toISOString(),
    };

    const [existing] = await db
      .select()
      .from(schema.bspManualReviews)
      .where(
        and(eq(schema.bspManualReviews.statementId, statementId), eq(schema.bspManualReviews.rowKey, rowKey))
      );
    if (existing) {
      await db.update(schema.bspManualReviews).set(values).where(eq(schema.bspManualReviews.id, existing.id));
    } else {
      await db.insert(schema.bspManualReviews).values(values);
    }

    const result = await buildReconciliation(statementId);
    if (!result) return c.json({ error: "Statement not found" }, 404);
    return c.json(result, 200);
  })
  /** Clears a manual decision and restores the automatic result. */
  .delete("/statements/:id/manual-review", async (c) => {
    const statementId = Number(c.req.param("id"));
    const rowKey = String(c.req.query("rowKey") ?? "").trim();
    if (!rowKey) return c.json({ error: "rowKey is required" }, 400);
    await db
      .delete(schema.bspManualReviews)
      .where(
        and(eq(schema.bspManualReviews.statementId, statementId), eq(schema.bspManualReviews.rowKey, rowKey))
      );
    const result = await buildReconciliation(statementId);
    if (!result) return c.json({ error: "Statement not found" }, 404);
    return c.json(result, 200);
  })
  /** Removes the uploaded statement only — Master Ledger data is untouched. */
  .delete("/statements/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.delete(schema.bspManualReviews).where(eq(schema.bspManualReviews.statementId, id));
    await db.delete(schema.bspStatementRecords).where(eq(schema.bspStatementRecords.statementId, id));
    await db.delete(schema.bspStatements).where(eq(schema.bspStatements.id, id));
    return c.json({ ok: true }, 200);
  });
