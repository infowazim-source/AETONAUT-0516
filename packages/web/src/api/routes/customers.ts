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

async function generateCustomerCode() {
  const count = await db.select().from(schema.customers);
  const seq = String(count.length + 1).padStart(5, "0");
  return `CUST-${seq}`;
}

async function computeFinancials(customerId: number) {
  const custInvoices = await db
    .select()
    .from(schema.invoices)
    .where(eq(schema.invoices.customerId, customerId));

  const totalSales = custInvoices.reduce((s, i) => s + i.invoiceTotal, 0);
  const outstandingBalance = custInvoices.reduce((s, i) => s + i.balanceDue, 0);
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

  return { totalSales, outstandingBalance, openInvoices, lastPaymentDate, invoiceCount: custInvoices.length };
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

async function buildInvoiceStatement(
  customerId: number,
  filters: { dateFrom?: string; dateTo?: string; status?: string }
) {
  let rows = await db
    .select()
    .from(schema.invoices)
    .where(eq(schema.invoices.customerId, customerId))
    .orderBy(asc(schema.invoices.issueDate));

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
  const overdueAmount = withRunning.filter((r) => r.status === "Overdue").reduce((s, r) => s + r.balanceDue, 0);
  const creditBalance = 0;

  // Sort latest first for display, keep runningBalance computed chronologically
  const displayRows = [...withRunning].sort((a, b) => (a.issueDate < b.issueDate ? 1 : -1));

  return {
    rows: displayRows,
    summary: { totalInvoices, totalSales, totalPayments, outstandingBalance, overdueAmount, creditBalance },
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
          availableCredit: r.creditLimit - fin.outstandingBalance,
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

      const availableCredit = r.creditLimit - fin.outstandingBalance;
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
    const availableCredit = row.creditLimit - fin.outstandingBalance;
    return c.json(
      {
        summary: {
          customerId: row.id,
          customerCode: row.customerCode,
          creditLimit: row.creditLimit,
          outstandingBalance: fin.outstandingBalance,
          availableCredit,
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
      })
      .returning();
    return c.json({ customer: row }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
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
    const excelBuffer = await renderInvoiceStatementExcel(customer, rows, summary);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="Customer-Statement-${customer.customerCode}.xlsx"`);
    return c.body(excelBuffer as any, 200);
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
