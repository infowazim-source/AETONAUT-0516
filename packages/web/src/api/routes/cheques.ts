/**
 * CHEQUES REGISTRY (PDC)
 * ---------------------------------------------------------------------------
 * Post-dated cheque control book for both directions of money:
 *   Receivable (Inflow)  — cheques customers hand us
 *   Payable   (Outflow)  — cheques we write to suppliers / agents
 *
 * Automation:
 *   • "Days to Clearing" and the alert window are derived on every read, so the
 *     due watchlist is always live without a background job.
 *   • Clearing a receivable cheque that is linked to an invoice posts a real
 *     invoice payment (method "Cheque") and re-runs the central invoice
 *     recompute; reversing the status removes that payment again. No cheque
 *     ever double-counts against an invoice.
 */
import { Hono } from "hono";
import { and, asc, desc, eq } from "drizzle-orm";
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3 } from "../lib/s3";
import { db } from "../database";
import * as schema from "../database/schema";
import { recomputeInvoiceTotals } from "../services/payment-links";
import { renderChequePdf } from "../pdf/cheque-render";

const today = () => new Date().toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;

export const CHEQUE_STATUSES = ["Pending", "Presented", "Cleared", "Bounced", "Cancelled"] as const;
export const FLOW_TYPES = ["Receivable", "Payable"] as const;
export const ALERT_WINDOWS = [1, 3, 5, 7, 14, 30] as const;

/** CHQ-000001 — global sequence, never reused. */
async function nextChequeRef() {
  const rows = await db.select({ n: schema.pdcCheques.chequeRef }).from(schema.pdcCheques);
  let max = 0;
  for (const r of rows) {
    const num = Number(String(r.n).replace(/\D/g, ""));
    if (num > max) max = num;
  }
  return `CHQ-${String(max + 1).padStart(6, "0")}`;
}

function daysBetween(from: string, to: string) {
  const a = new Date(`${from}T00:00:00Z`).getTime();
  const b = new Date(`${to}T00:00:00Z`).getTime();
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export type ChequeRow = typeof schema.pdcCheques.$inferSelect & {
  /** Negative once the cheque date has passed. */
  daysToClearing: number;
  /** Inside the configured alert window (or already overdue) and still open. */
  alertActive: boolean;
  overdue: boolean;
  /** Pending / Presented — money still in transit. */
  open: boolean;
  ageLabel: string;
};

function decorate(row: typeof schema.pdcCheques.$inferSelect): ChequeRow {
  const open = row.status === "Pending" || row.status === "Presented";
  const days = daysBetween(today(), row.chequeDate);
  const overdue = open && days < 0;
  return {
    ...row,
    daysToClearing: days,
    alertActive: open && days <= row.alertWindowDays,
    overdue,
    open,
    ageLabel:
      !open
        ? row.status
        : days === 0
          ? "Due today"
          : days > 0
            ? `In ${days} day${days === 1 ? "" : "s"}`
            : `Overdue ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`,
  };
}

function summarise(rows: ChequeRow[]) {
  const open = rows.filter((r) => r.open);
  const pick = (flow: string) => open.filter((r) => r.flowType === flow);
  return {
    count: rows.length,
    receivableOpen: r2(pick("Receivable").reduce((s, r) => s + r.amount, 0)),
    payableOpen: r2(pick("Payable").reduce((s, r) => s + r.amount, 0)),
    clearedTotal: r2(rows.filter((r) => r.status === "Cleared").reduce((s, r) => s + r.amount, 0)),
    bouncedTotal: r2(rows.filter((r) => r.status === "Bounced").reduce((s, r) => s + r.amount, 0)),
    dueSoon: open.filter((r) => r.alertActive).length,
    overdue: open.filter((r) => r.overdue).length,
    netPosition: r2(
      pick("Receivable").reduce((s, r) => s + r.amount, 0) - pick("Payable").reduce((s, r) => s + r.amount, 0)
    ),
  };
}

function bodyToValues(body: any) {
  const flowType = FLOW_TYPES.includes(body.flowType) ? body.flowType : "Receivable";
  return {
    flowType,
    counterpartyType: body.counterpartyType || "Customer",
    counterpartyId: body.counterpartyId ?? null,
    counterpartyName: String(body.counterpartyName ?? "").trim(),
    chequeLeafNumber: String(body.chequeLeafNumber ?? "").trim(),
    issuingBank: String(body.issuingBank ?? "").trim(),
    bankBranch: body.bankBranch?.trim() || null,
    amount: r2(Number(body.amount || 0)),
    issueDate: body.issueDate || today(),
    chequeDate: body.chequeDate || body.issueDate || today(),
    alertWindowDays: Number(body.alertWindowDays ?? 3),
    invoiceId: body.invoiceId ?? null,
    invoiceNumber: body.invoiceNumber?.trim() || null,
    memo: body.memo?.trim() || null,
    remark: body.remark?.trim() || null,
  };
}

/** Supporting documents with fresh signed view URLs, oldest first. */
async function listDocuments(chequeId: number) {
  const rows = await db
    .select()
    .from(schema.pdcChequeDocuments)
    .where(eq(schema.pdcChequeDocuments.chequeId, chequeId))
    .orderBy(asc(schema.pdcChequeDocuments.uploadedAt));

  return Promise.all(
    rows.map(async (r) => {
      let url: string | null = null;
      try {
        url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: r.fileKey }), {
          expiresIn: 3600,
        });
      } catch {}
      return { ...r, url };
    })
  );
}

/** Attach documents that were uploaded to S3 while the modal was open. */
async function saveDocuments(chequeId: number, docs: any[]) {
  const fresh = (docs ?? []).filter((d) => d && d.fileKey && !d.id);
  if (!fresh.length) return;
  await db.insert(schema.pdcChequeDocuments).values(
    fresh.map((d) => ({
      chequeId,
      category: d.category || "Cheque",
      fileName: String(d.fileName ?? "document"),
      fileKey: String(d.fileKey),
      contentType: d.contentType ?? null,
      fileSize: d.fileSize ?? null,
    }))
  );
}

/**
 * Posts / removes the invoice payment behind a cleared receivable cheque so the
 * invoice balance always matches the cheque register.
 */
async function syncClearedPayment(chequeId: number) {
  const [cheque] = await db.select().from(schema.pdcCheques).where(eq(schema.pdcCheques.id, chequeId));
  if (!cheque) return;

  const shouldPost = cheque.status === "Cleared" && cheque.flowType === "Receivable" && !!cheque.invoiceId;

  // Remove a stale payment row whenever the cheque is no longer a cleared inflow.
  if (!shouldPost) {
    if (cheque.linkedPaymentId) {
      const [old] = await db
        .select()
        .from(schema.invoicePayments)
        .where(eq(schema.invoicePayments.id, cheque.linkedPaymentId));
      await db.delete(schema.invoicePayments).where(eq(schema.invoicePayments.id, cheque.linkedPaymentId));
      await db
        .update(schema.pdcCheques)
        .set({ linkedPaymentId: null, updatedAt: new Date() })
        .where(eq(schema.pdcCheques.id, chequeId));
      if (old) await recomputeInvoiceTotals(old.invoiceId);
    }
    return;
  }

  const payload = {
    invoiceId: cheque.invoiceId!,
    date: cheque.clearedOn || cheque.chequeDate,
    bank: cheque.issuingBank,
    method: "Cheque",
    reference: `${cheque.chequeRef} · Cheque ${cheque.chequeLeafNumber}`,
    amount: cheque.amount,
    remark: cheque.memo ? `PDC cleared — ${cheque.memo}` : "PDC cheque cleared",
    source: "Manual",
  };

  if (cheque.linkedPaymentId) {
    await db
      .update(schema.invoicePayments)
      .set(payload)
      .where(eq(schema.invoicePayments.id, cheque.linkedPaymentId));
  } else {
    const [created] = await db.insert(schema.invoicePayments).values(payload).returning();
    await db
      .update(schema.pdcCheques)
      .set({ linkedPaymentId: created.id, updatedAt: new Date() })
      .where(eq(schema.pdcCheques.id, chequeId));
  }
  await recomputeInvoiceTotals(cheque.invoiceId!);
}

async function loadRows(q: Record<string, string | undefined>) {
  const all = await db
    .select()
    .from(schema.pdcCheques)
    .orderBy(asc(schema.pdcCheques.chequeDate), asc(schema.pdcCheques.id));
  let rows = all.map(decorate);

  if (q.search) {
    const t = q.search.toLowerCase();
    rows = rows.filter((r) =>
      [
        r.chequeRef,
        r.chequeLeafNumber,
        r.issuingBank,
        r.bankBranch ?? "",
        r.counterpartyName,
        r.invoiceNumber ?? "",
        r.memo ?? "",
        r.remark ?? "",
      ].some((v) => String(v).toLowerCase().includes(t))
    );
  }
  if (q.flowType) rows = rows.filter((r) => r.flowType === q.flowType);
  if (q.status) rows = rows.filter((r) => r.status === q.status);
  if (q.counterpartyType) rows = rows.filter((r) => r.counterpartyType === q.counterpartyType);
  if (q.bank) rows = rows.filter((r) => r.issuingBank === q.bank);
  if (q.dateFrom) rows = rows.filter((r) => r.chequeDate >= q.dateFrom!);
  if (q.dateTo) rows = rows.filter((r) => r.chequeDate <= q.dateTo!);
  // "Show Due Cheques Only" — inside the alert window or already overdue.
  if (q.dueOnly === "1" || q.dueOnly === "true") rows = rows.filter((r) => r.alertActive);

  return rows;
}

export const cheques = new Hono()
  .get("/", async (c) => {
    const rows = await loadRows(c.req.query());
    return c.json({ cheques: rows, summary: summarise(rows) }, 200);
  })
  .get("/next-ref", async (c) => c.json({ chequeRef: await nextChequeRef() }, 200))
  /** Contact Registry & Client Hub feed for the counterparty picker. */
  .get("/counterparties", async (c) => {
    const [customerRows, supplierRows, agentRows, invoiceRows] = await Promise.all([
      db.select().from(schema.customers).orderBy(asc(schema.customers.name)),
      db.select().from(schema.suppliers).orderBy(asc(schema.suppliers.name)),
      db.select().from(schema.agents).orderBy(asc(schema.agents.name)),
      db.select().from(schema.invoices).orderBy(asc(schema.invoices.issueDate)),
    ]);

    return c.json(
      {
        counterparties: [
          ...customerRows.map((r) => ({
            type: "Customer",
            id: r.id,
            name: r.name,
            code: r.customerCode ?? null,
            hint: [r.customerCode, r.company, r.phone].filter(Boolean).join(" · ") || null,
          })),
          ...supplierRows.map((r) => ({
            type: "Supplier",
            id: r.id,
            name: r.name,
            code: r.supplierCode ?? null,
            hint: [r.supplierCode, r.supplierType, r.mobile].filter(Boolean).join(" · ") || null,
          })),
          ...agentRows.map((r) => ({
            type: "Agent",
            id: r.id,
            name: r.name,
            code: r.agentCode ?? null,
            hint: [r.agentCode, r.company, r.mobile].filter(Boolean).join(" · ") || null,
          })),
        ],
        invoices: invoiceRows.map((i) => ({
          id: i.id,
          invoiceNumber: i.invoiceNumber,
          customerId: i.customerId,
          customerName: i.customerName,
          invoiceTotal: i.invoiceTotal,
          balanceDue: i.balanceDue,
          issueDate: i.issueDate,
          status: i.status,
        })),
        banks: Array.from(new Set((await db.select().from(schema.bankAccounts)).map((b) => b.bankName))),
      },
      200
    );
  })
  /**
   * Dashboard "Cheque Due Date Alert" feed — three live buckets per direction:
   * cheque date already passed, due today, due tomorrow. Only open cheques
   * (Pending / Presented) can ever be due.
   */
  .get("/alerts", async (c) => {
    const rows = (await db.select().from(schema.pdcCheques).orderBy(asc(schema.pdcCheques.chequeDate))).map(decorate);
    const t = today();
    const tomorrow = new Date(new Date(`${t}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);

    const bucket = (list: ChequeRow[]) => ({
      count: list.length,
      amount: r2(list.reduce((s, r) => s + r.amount, 0)),
      cheques: list.map((r) => ({
        id: r.id,
        chequeRef: r.chequeRef,
        chequeLeafNumber: r.chequeLeafNumber,
        issuingBank: r.issuingBank,
        counterpartyName: r.counterpartyName,
        invoiceNumber: r.invoiceNumber,
        amount: r.amount,
        chequeDate: r.chequeDate,
        daysToClearing: r.daysToClearing,
        status: r.status,
      })),
    });

    const build = (flow: string) => {
      const open = rows.filter((r) => r.open && r.flowType === flow);
      return {
        overdue: bucket(open.filter((r) => r.chequeDate < t)),
        dueToday: bucket(open.filter((r) => r.chequeDate === t)),
        dueTomorrow: bucket(open.filter((r) => r.chequeDate === tomorrow)),
      };
    };

    return c.json({ today: t, tomorrow, Receivable: build("Receivable"), Payable: build("Payable") }, 200);
  })
  /** Presign an S3 upload for a supporting document (works before the cheque exists). */
  .post("/documents/presign", async (c) => {
    const { filename, contentType } = await c.req.json();
    const key = `cheque-documents/${Date.now()}-${String(filename ?? "file").replace(/[^\w.\-]+/g, "_")}`;
    const url = await getSignedUrl(
      s3,
      new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, ContentType: contentType }),
      { expiresIn: 600 }
    );
    return c.json({ url, key }, 200);
  })
  .delete("/documents/:docId", async (c) => {
    const docId = Number(c.req.param("docId"));
    const [doc] = await db
      .select()
      .from(schema.pdcChequeDocuments)
      .where(eq(schema.pdcChequeDocuments.id, docId));
    if (doc) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: doc.fileKey }));
      } catch {}
      await db.delete(schema.pdcChequeDocuments).where(eq(schema.pdcChequeDocuments.id, docId));
    }
    return c.json({ ok: true }, 200);
  })
  .get("/:id/documents", async (c) => {
    const id = Number(c.req.param("id"));
    return c.json({ documents: await listDocuments(id) }, 200);
  })
  .post("/:id/documents", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    await saveDocuments(id, Array.isArray(body.documents) ? body.documents : [body]);
    return c.json({ documents: await listDocuments(id) }, 201);
  })
  .get("/:id", async (c) => {
    const [row] = await db.select().from(schema.pdcCheques).where(eq(schema.pdcCheques.id, Number(c.req.param("id"))));
    if (!row) return c.json({ error: "Not found" }, 404);
    return c.json({ cheque: decorate(row), documents: await listDocuments(row.id) }, 200);
  })
  /** Cheque Received / Cheque Issued PDF acknowledgment. */
  .get("/:id/pdf", async (c) => {
    const [row] = await db.select().from(schema.pdcCheques).where(eq(schema.pdcCheques.id, Number(c.req.param("id"))));
    if (!row) return c.json({ error: "Not found" }, 404);
    const buf = await renderChequePdf(decorate(row) as any);
    const kind = row.flowType === "Receivable" ? "Received" : "Issued";
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Cheque-${kind}-${row.chequeRef}.pdf"`,
      },
    });
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const values = bodyToValues(body);
    if (!values.counterpartyName) return c.json({ error: "Counterparty name is required." }, 400);
    if (!values.chequeLeafNumber) return c.json({ error: "Cheque leaf number is required." }, 400);
    if (!values.issuingBank) return c.json({ error: "Issuing local bank is required." }, 400);

    // A cheque leaf from the same bank can only be registered once.
    const clash = await db
      .select()
      .from(schema.pdcCheques)
      .where(
        and(
          eq(schema.pdcCheques.chequeLeafNumber, values.chequeLeafNumber),
          eq(schema.pdcCheques.issuingBank, values.issuingBank)
        )
      );
    if (clash.length)
      return c.json(
        { error: `Cheque leaf ${values.chequeLeafNumber} from ${values.issuingBank} is already registered (${clash[0].chequeRef}).` },
        409
      );

    const [row] = await db
      .insert(schema.pdcCheques)
      .values({ ...values, chequeRef: await nextChequeRef(), status: body.status || "Pending" })
      .returning();
    await saveDocuments(row.id, body.documents);
    await syncClearedPayment(row.id);
    return c.json({ cheque: decorate(row), documents: await listDocuments(row.id) }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const values = bodyToValues(body);
    const [row] = await db
      .update(schema.pdcCheques)
      .set({ ...values, status: body.status || "Pending", updatedAt: new Date() })
      .where(eq(schema.pdcCheques.id, id))
      .returning();
    if (!row) return c.json({ error: "Not found" }, 404);
    await saveDocuments(id, body.documents);
    await syncClearedPayment(id);
    const [fresh] = await db.select().from(schema.pdcCheques).where(eq(schema.pdcCheques.id, id));
    return c.json({ cheque: decorate(fresh), documents: await listDocuments(id) }, 200);
  })
  /** Status lifecycle: Pending -> Presented -> Cleared | Bounced | Cancelled. */
  .patch("/:id/status", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const status = String(body.status ?? "");
    if (!CHEQUE_STATUSES.includes(status as any)) return c.json({ error: "Unknown status" }, 400);

    const [row] = await db
      .update(schema.pdcCheques)
      .set({
        status,
        clearedOn: status === "Cleared" ? body.date || today() : null,
        bouncedOn: status === "Bounced" ? body.date || today() : null,
        bounceReason: status === "Bounced" ? body.reason?.trim() || null : null,
        updatedAt: new Date(),
      })
      .where(eq(schema.pdcCheques.id, id))
      .returning();
    if (!row) return c.json({ error: "Not found" }, 404);
    await syncClearedPayment(id);
    const [fresh] = await db.select().from(schema.pdcCheques).where(eq(schema.pdcCheques.id, id));
    return c.json({ cheque: decorate(fresh) }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(schema.pdcCheques).where(eq(schema.pdcCheques.id, id));
    if (!row) return c.json({ error: "Not found" }, 404);
    // Release any invoice credit this cheque was holding before it disappears.
    if (row.linkedPaymentId) {
      await db.delete(schema.invoicePayments).where(eq(schema.invoicePayments.id, row.linkedPaymentId));
      if (row.invoiceId) await recomputeInvoiceTotals(row.invoiceId);
    }
    const docs = await db
      .select()
      .from(schema.pdcChequeDocuments)
      .where(eq(schema.pdcChequeDocuments.chequeId, id));
    for (const d of docs) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: d.fileKey }));
      } catch {}
    }
    await db.delete(schema.pdcChequeDocuments).where(eq(schema.pdcChequeDocuments.chequeId, id));
    await db.delete(schema.pdcCheques).where(eq(schema.pdcCheques.id, id));
    return c.json({ ok: true }, 200);
  });
