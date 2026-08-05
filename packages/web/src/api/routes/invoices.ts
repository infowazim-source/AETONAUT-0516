import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, desc, inArray } from "drizzle-orm";
import { renderInvoicePdf } from "../pdf/render";
import { reserveInvoiceNumber } from "../lib/numbering";

async function generateInvoiceNumber(issueDate?: string | null) {
  return reserveInvoiceNumber(issueDate);
}

function computeStatus(balanceDue: number, dueDate: string, paymentsReceivedTotal: number) {
  if (balanceDue <= 0) return "Paid";
  if (paymentsReceivedTotal > 0) return "Partial";
  if (new Date(dueDate) < new Date()) return "Overdue";
  return "Sent";
}

function buildTicketItemRow(item: any, invoiceId: number, idx: number) {
  const baseFare = Number(item.baseFare || 0);
  const commPercent = Number(item.commPercent || 0);
  const commAmount = Number((baseFare * commPercent) / 100);
  // Commission % > 0 adds to the net fare, < 0 subtracts (ADM / debit).
  const netFare = baseFare + commAmount;
  const tax = Number(item.tax || 0);
  // Allow explicit total override, else derive from netFare + tax
  const total = item.total !== undefined && item.total !== null && item.total !== "" ? Number(item.total) : netFare + tax;
  const bAddons = Number(item.bAddons || 0);
  const otherServices = Number(item.otherServices || 0);
  const voidFee = Number(item.voidFee || 0);
  const markup = Number(item.markup || 0);
  const invAmount = total + bAddons + otherServices + markup - voidFee;

  return {
    invoiceId,
    pnr: item.pnr ?? null,
    ticketNo: item.ticketNo ?? null,
    passengerName: item.passengerName,
    sector: item.sector ?? null,
    airline: item.airline ?? null,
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

  const serviceItems = await db
    .select()
    .from(schema.invoiceServiceItems)
    .where(eq(schema.invoiceServiceItems.invoiceId, id));

  const payments = await db
    .select()
    .from(schema.invoicePayments)
    .where(eq(schema.invoicePayments.invoiceId, id));

  const bankAccountsList = await db.select().from(schema.bankAccounts);

  return { invoice, ticketItems, serviceItems, payments, bankAccounts: bankAccountsList };
}

export const invoices = new Hono()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.invoices)
      .orderBy(desc(schema.invoices.createdAt));
    return c.json({ invoices: rows }, 200);
  })
  .get("/next-number", async (c) => {
    const invoiceNumber = await generateInvoiceNumber();
    return c.json({ invoiceNumber }, 200);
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
    const otherServicesTotal = (body.serviceItems ?? []).reduce(
      (sum: number, item: any) => sum + Number(item.total || 0),
      0
    );
    const invoiceTotal = ticketSubtotal + otherServicesTotal;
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
        pnr: body.pnr ?? null,
        gds: body.gds ?? null,
        agent: body.agent ?? null,
        bookingRef: body.bookingRef ?? null,
        issueDate: body.issueDate,
        dueDate: body.dueDate,
        ticketSubtotal,
        otherServicesTotal,
        invoiceTotal,
        paymentsReceivedTotal,
        balanceDue,
        status: computeStatus(balanceDue, body.dueDate, paymentsReceivedTotal),
        cardSurchargeNote: body.cardSurchargeNote,
      })
      .returning();

    if (body.ticketItems?.length) {
      await db.insert(schema.invoiceTicketItems).values(
        body.ticketItems.map((item: any, idx: number) => buildTicketItemRow(item, invoice.id, idx))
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
    const otherServicesTotal = (body.serviceItems ?? []).reduce(
      (sum: number, item: any) => sum + Number(item.total || 0),
      0
    );
    const invoiceTotal = ticketSubtotal + otherServicesTotal;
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
        pnr: body.pnr ?? null,
        gds: body.gds ?? null,
        agent: body.agent ?? null,
        bookingRef: body.bookingRef ?? null,
        issueDate: body.issueDate,
        dueDate: body.dueDate,
        ticketSubtotal,
        otherServicesTotal,
        invoiceTotal,
        paymentsReceivedTotal,
        balanceDue,
        status: computeStatus(balanceDue, body.dueDate, paymentsReceivedTotal),
        cardSurchargeNote: body.cardSurchargeNote,
        updatedAt: new Date(),
      })
      .where(eq(schema.invoices.id, id))
      .returning();

    await db.delete(schema.invoiceTicketItems).where(eq(schema.invoiceTicketItems.invoiceId, id));
    await db.delete(schema.invoiceServiceItems).where(eq(schema.invoiceServiceItems.invoiceId, id));
    await db.delete(schema.invoicePayments).where(eq(schema.invoicePayments.invoiceId, id));

    if (body.ticketItems?.length) {
      await db.insert(schema.invoiceTicketItems).values(
        body.ticketItems.map((item: any, idx: number) => buildTicketItemRow(item, id, idx))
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

    await logAudit({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      action: "Updated",
      detail: `Invoice updated — Total LKR ${invoiceTotal.toFixed(2)}, Balance Due LKR ${balanceDue.toFixed(2)}`,
    });

    return c.json({ invoice }, 200);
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

    const allPayments = await db.select().from(schema.invoicePayments).where(eq(schema.invoicePayments.invoiceId, id));
    const paymentsReceivedTotal = allPayments.reduce((s, p) => s + p.amount, 0);
    const balanceDue = invoice.invoiceTotal - paymentsReceivedTotal;

    const [updated] = await db
      .update(schema.invoices)
      .set({
        paymentsReceivedTotal,
        balanceDue,
        status: computeStatus(balanceDue, invoice.dueDate, paymentsReceivedTotal),
        updatedAt: new Date(),
      })
      .where(eq(schema.invoices.id, id))
      .returning();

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
        pnr: data.invoice.pnr,
        gds: data.invoice.gds,
        agent: data.invoice.agent,
        bookingRef: data.invoice.bookingRef,
        issueDate: today,
        dueDate: today,
        ticketSubtotal: data.invoice.ticketSubtotal,
        otherServicesTotal: data.invoice.otherServicesTotal,
        invoiceTotal: data.invoice.invoiceTotal,
        paymentsReceivedTotal: 0,
        balanceDue: data.invoice.invoiceTotal,
        status: "Draft",
        cardSurchargeNote: data.invoice.cardSurchargeNote,
      })
      .returning();

    if (data.ticketItems.length) {
      await db.insert(schema.invoiceTicketItems).values(
        data.ticketItems.map((item, idx) => ({
          invoiceId: newInvoice.id,
          pnr: item.pnr,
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
      detail: `Deleted By: Admin User | Deleted Date: ${dateStr} | Deleted Time: ${timeStr} | Payments: ${paymentAction} | Invoice Total LKR ${data.invoice.invoiceTotal.toFixed(2)} | Linked ticket items: ${data.ticketItems.length}, service items: ${data.serviceItems.length}, payments: ${data.payments.length}`,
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
