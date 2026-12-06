import { Hono } from "hono";
import { eq, desc, asc, sql } from "drizzle-orm";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderReceiptPdf } from "../pdf/receipt-render";
import { renderReceiptExcel, renderReceiptsListExcel } from "../excel/receipt-excel";
import { recomputeInvoiceTotals } from "../services/payment-links";

const today = () => new Date().toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** RCPT-YYYYMMDD-000001 — sequence is global, not per-day, so numbers never collide. */
async function nextReceiptNumbers() {
  const rows = await db.select({ n: schema.receipts.paymentNumber }).from(schema.receipts);
  let max = 0;
  for (const r of rows) {
    const num = Number(String(r.n).replace(/\D/g, ""));
    if (num > max) max = num;
  }
  const seq = max + 1;
  const datePart = today().replace(/-/g, "");
  return {
    receiptNumber: `RCPT-${datePart}-${String(seq).padStart(6, "0")}`,
    paymentNumber: `PAY-${String(seq).padStart(6, "0")}`,
  };
}

/**
 * Recomputes an invoice's paid / balance / status from BOTH sources of truth:
 * inline invoice payments and receipt set-off allocations.
 */
async function syncInvoiceTotals(invoiceId: number) {
  // Central resolver: invoice payments + PO lines + receipt set-offs + cash register.
  await recomputeInvoiceTotals(invoiceId);
}

async function receiptWithAllocations(id: number) {
  const [r] = await db.select().from(schema.receipts).where(eq(schema.receipts.id, id));
  if (!r) return null;
  const allocations = await db
    .select()
    .from(schema.receiptAllocations)
    .where(eq(schema.receiptAllocations.receiptId, id));
  const allocated = round2(allocations.reduce((s, a) => s + a.amountApplied, 0));
  return {
    ...r,
    allocations,
    allocatedAmount: allocated,
    unallocatedAmount: round2(r.amount - allocated),
  };
}

function statusFor(amount: number, allocated: number) {
  if (allocated <= 0.009) return "Unallocated";
  if (allocated >= amount - 0.009) return "Allocated";
  return "Partially Allocated";
}

async function refreshReceiptStatus(receiptId: number) {
  const [r] = await db.select().from(schema.receipts).where(eq(schema.receipts.id, receiptId));
  if (!r) return;
  const allocs = await db
    .select()
    .from(schema.receiptAllocations)
    .where(eq(schema.receiptAllocations.receiptId, receiptId));
  const allocated = round2(allocs.reduce((s, a) => s + a.amountApplied, 0));
  await db
    .update(schema.receipts)
    .set({ status: statusFor(r.amount, allocated) })
    .where(eq(schema.receipts.id, receiptId));
}

/** Applies `available` across the customer's oldest unpaid invoices (FIFO set-off). */
async function autoAllocate(receiptId: number, customerId: number | null, available: number, date: string) {
  if (!customerId || available <= 0.009) return [];
  const open = await db
    .select()
    .from(schema.invoices)
    .where(eq(schema.invoices.customerId, customerId))
    .orderBy(asc(schema.invoices.issueDate));

  const created: { invoiceNumber: string; amountApplied: number }[] = [];
  let left = available;
  for (const inv of open) {
    if (left <= 0.009) break;
    if (inv.status === "Cancelled" || inv.balanceDue <= 0.009) continue;
    const apply = round2(Math.min(left, inv.balanceDue));
    await db.insert(schema.receiptAllocations).values({
      receiptId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      amountApplied: apply,
      allocatedOn: date,
      note: "Auto set-off (FIFO)",
    });
    await syncInvoiceTotals(inv.id);
    created.push({ invoiceNumber: inv.invoiceNumber, amountApplied: apply });
    left = round2(left - apply);
  }
  return created;
}

export const receipts = new Hono()
  .get("/", async (c) => {
    const q = c.req.query();
    const rows = await db.select().from(schema.receipts).orderBy(asc(schema.receipts.paymentDate), asc(schema.receipts.id));
    const allAllocs = await db.select().from(schema.receiptAllocations);

    let list = rows.map((r) => {
      const allocs = allAllocs.filter((a) => a.receiptId === r.id);
      const allocated = round2(allocs.reduce((s, a) => s + a.amountApplied, 0));
      return {
        ...r,
        allocations: allocs,
        allocatedAmount: allocated,
        unallocatedAmount: round2(r.amount - allocated),
      };
    });

    if (q.customerId) list = list.filter((r) => r.customerId === Number(q.customerId));
    if (q.status) list = list.filter((r) => r.status === q.status);
    if (q.method) list = list.filter((r) => r.paymentMethod === q.method);
    if (q.dateFrom) list = list.filter((r) => r.paymentDate >= q.dateFrom!);
    if (q.dateTo) list = list.filter((r) => r.paymentDate <= q.dateTo!);
    if (q.search) {
      const s = q.search.toLowerCase();
      list = list.filter((r) =>
        [r.receiptNumber, r.paymentNumber, r.customerName, r.referenceNumber, r.bank]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(s))
      );
    }

    const totalReceived = round2(list.reduce((s, r) => s + r.amount, 0));
    const totalAllocated = round2(list.reduce((s, r) => s + r.allocatedAmount, 0));
    return c.json(
      {
        receipts: list,
        summary: {
          count: list.length,
          totalReceived,
          totalAllocated,
          totalUnallocated: round2(totalReceived - totalAllocated),
        },
      },
      200
    );
  })

  /** Customers holding unapplied money (overpayments / advances). */
  .get("/credit-balances", async (c) => {
    const rows = await db.select().from(schema.receipts);
    const allAllocs = await db.select().from(schema.receiptAllocations);
    const customers = await db.select().from(schema.customers);
    const invoices = await db.select().from(schema.invoices);

    const byCustomer = new Map<number, any>();
    for (const r of rows) {
      if (r.customerId == null) continue;
      const allocated = allAllocs
        .filter((a) => a.receiptId === r.id)
        .reduce((s, a) => s + a.amountApplied, 0);
      const unallocated = round2(r.amount - allocated);
      if (unallocated <= 0.009) continue;
      const entry = byCustomer.get(r.customerId) ?? {
        customerId: r.customerId,
        customerName: r.customerName,
        customerCode: r.customerCode,
        creditBalance: 0,
        receipts: [] as any[],
      };
      entry.creditBalance = round2(entry.creditBalance + unallocated);
      entry.receipts.push({
        id: r.id,
        receiptNumber: r.receiptNumber,
        paymentDate: r.paymentDate,
        amount: r.amount,
        unallocatedAmount: unallocated,
        paymentMethod: r.paymentMethod,
      });
      byCustomer.set(r.customerId, entry);
    }

    const list = Array.from(byCustomer.values()).map((e) => {
      const cust = customers.find((c2) => c2.id === e.customerId);
      const outstanding = round2(
        invoices.filter((i) => i.customerId === e.customerId).reduce((s, i) => s + i.balanceDue, 0)
      );
      return {
        ...e,
        company: cust?.company ?? null,
        outstandingBalance: outstanding,
        netPosition: round2(outstanding - e.creditBalance),
      };
    });
    list.sort((a, b) => b.creditBalance - a.creditBalance);

    return c.json(
      {
        creditBalances: list,
        summary: {
          customerCount: list.length,
          totalCredit: round2(list.reduce((s, e) => s + e.creditBalance, 0)),
        },
      },
      200
    );
  })

  /** Unapplied overpayments / advances held for ONE customer — feeds the set-off picker. */
  .get("/credit-balances/:customerId", async (c) => {
    const customerId = Number(c.req.param("customerId"));
    const rows = await db
      .select()
      .from(schema.receipts)
      .where(eq(schema.receipts.customerId, customerId))
      .orderBy(asc(schema.receipts.paymentDate));
    const allAllocs = await db.select().from(schema.receiptAllocations);
    const credits = rows
      .map((r) => {
        const allocated = round2(
          allAllocs.filter((a) => a.receiptId === r.id).reduce((s, a) => s + a.amountApplied, 0)
        );
        return {
          id: r.id,
          receiptNumber: r.receiptNumber,
          paymentNumber: r.paymentNumber,
          paymentDate: r.paymentDate,
          paymentMethod: r.paymentMethod,
          referenceNumber: r.referenceNumber,
          bank: r.bank,
          amount: r.amount,
          allocatedAmount: allocated,
          unallocatedAmount: round2(r.amount - allocated),
        };
      })
      .filter((r) => r.unallocatedAmount > 0.009);
    return c.json(
      {
        credits,
        totalCredit: round2(credits.reduce((s, r) => s + r.unallocatedAmount, 0)),
      },
      200
    );
  })

  /** Open invoices for a customer — feeds the set-off picker. */
  .get("/open-invoices/:customerId", async (c) => {
    const customerId = Number(c.req.param("customerId"));
    const rows = await db
      .select()
      .from(schema.invoices)
      .where(eq(schema.invoices.customerId, customerId))
      .orderBy(asc(schema.invoices.issueDate));
    const open = rows
      .filter((i) => i.status !== "Cancelled" && i.balanceDue > 0.009)
      .map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        issueDate: i.issueDate,
        dueDate: i.dueDate,
        invoiceTotal: i.invoiceTotal,
        paymentsReceivedTotal: i.paymentsReceivedTotal,
        balanceDue: i.balanceDue,
        status: i.status,
        overdue: !!i.dueDate && i.dueDate < today(),
      }));
    return c.json({ invoices: open, totalOutstanding: round2(open.reduce((s, i) => s + i.balanceDue, 0)) }, 200);
  })

  .get("/next-number", async (c) => c.json(await nextReceiptNumbers(), 200))

  .get("/excel", async (c) => {
    const rows = await db.select().from(schema.receipts).orderBy(asc(schema.receipts.paymentDate));
    const allAllocs = await db.select().from(schema.receiptAllocations);
    const list = rows.map((r) => {
      const allocated = round2(
        allAllocs.filter((a) => a.receiptId === r.id).reduce((s, a) => s + a.amountApplied, 0)
      );
      return { ...r, allocatedAmount: allocated, unallocatedAmount: round2(r.amount - allocated) };
    });
    const buffer = await renderReceiptsListExcel(list);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="Payments-Receipts-Register.xlsx"`);
    return c.body(buffer as any, 200);
  })

  .get("/:id", async (c) => {
    const data = await receiptWithAllocations(Number(c.req.param("id")));
    if (!data) return c.json({ error: "Not found" }, 404);
    return c.json({ receipt: data }, 200);
  })

  .get("/:id/pdf", async (c) => {
    const data = await receiptWithAllocations(Number(c.req.param("id")));
    if (!data) return c.json({ error: "Not found" }, 404);
    const buffer = await renderReceiptPdf(data);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename="${data.receiptNumber}.pdf"`);
    return c.body(buffer as any, 200);
  })

  .get("/:id/excel", async (c) => {
    const data = await receiptWithAllocations(Number(c.req.param("id")));
    if (!data) return c.json({ error: "Not found" }, 404);
    const buffer = await renderReceiptExcel(data);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    c.header("Content-Disposition", `attachment; filename="${data.receiptNumber}.xlsx"`);
    return c.body(buffer as any, 200);
  })

  .post("/", async (c) => {
    const body = await c.req.json();
    const { receiptNumber, paymentNumber } = await nextReceiptNumbers();
    const amount = round2(Number(body.amount || 0));

    const [created] = await db
      .insert(schema.receipts)
      .values({
        receiptNumber,
        paymentNumber,
        customerId: body.customerId ?? null,
        customerName: body.customerName ?? "",
        customerPhone: body.customerPhone ?? null,
        contactName: body.contactName ?? null,
        customerRemark: body.customerRemark ?? null,
        customerNotes: body.customerNotes ?? null,
        customerCode: body.customerCode ?? null,
        paymentDate: body.paymentDate || today(),
        paymentMethod: body.paymentMethod || "Cash",
        bank: body.bank ?? null,
        referenceNumber: body.referenceNumber ?? null,
        amount,
        receivedBy: body.receivedBy || "Staff",
        remark: body.remark ?? null,
        status: "Unallocated",
      })
      .returning();

    // Explicit set-off lines take priority; overpayment is capped at the invoice balance.
    if (Array.isArray(body.allocations) && body.allocations.length > 0) {
      for (const a of body.allocations) {
        const applied = round2(Number(a.amountApplied || 0));
        if (applied <= 0.009) continue;
        const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, Number(a.invoiceId)));
        if (!inv) continue;
        const capped = round2(Math.min(applied, inv.balanceDue));
        if (capped <= 0.009) continue;
        await db.insert(schema.receiptAllocations).values({
          receiptId: created.id,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          amountApplied: capped,
          allocatedOn: body.paymentDate || today(),
          note: a.note ?? "Manual set-off",
        });
        await syncInvoiceTotals(inv.id);
      }
    } else if (body.autoAllocate) {
      await autoAllocate(created.id, created.customerId, amount, body.paymentDate || today());
    }

    await refreshReceiptStatus(created.id);
    const data = await receiptWithAllocations(created.id);
    return c.json({ receipt: data }, 201);
  })

  /** Set off an existing receipt's unallocated remainder (customer credit) against invoices. */
  .post("/:id/allocate", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const data = await receiptWithAllocations(id);
    if (!data) return c.json({ error: "Not found" }, 404);

    let available = data.unallocatedAmount;
    if (available <= 0.009) return c.json({ error: "Receipt is fully allocated" }, 400);

    if (body.auto) {
      const created = await autoAllocate(id, data.customerId, available, body.date || today());
      await refreshReceiptStatus(id);
      return c.json({ receipt: await receiptWithAllocations(id), applied: created }, 200);
    }

    for (const a of body.allocations ?? []) {
      if (available <= 0.009) break;
      const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, Number(a.invoiceId)));
      if (!inv) continue;
      const apply = round2(Math.min(Number(a.amountApplied || 0), inv.balanceDue, available));
      if (apply <= 0.009) continue;
      await db.insert(schema.receiptAllocations).values({
        receiptId: id,
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        amountApplied: apply,
        allocatedOn: body.date || today(),
        note: a.note ?? "Credit applied",
      });
      await syncInvoiceTotals(inv.id);
      available = round2(available - apply);
    }

    await refreshReceiptStatus(id);
    return c.json({ receipt: await receiptWithAllocations(id) }, 200);
  })

  /** Reverse a single set-off line — the money returns to customer credit. */
  .delete("/allocations/:allocationId", async (c) => {
    const allocationId = Number(c.req.param("allocationId"));
    const [alloc] = await db
      .select()
      .from(schema.receiptAllocations)
      .where(eq(schema.receiptAllocations.id, allocationId));
    if (!alloc) return c.json({ error: "Not found" }, 404);

    await db.delete(schema.receiptAllocations).where(eq(schema.receiptAllocations.id, allocationId));
    if (alloc.invoiceId) await syncInvoiceTotals(alloc.invoiceId);
    await refreshReceiptStatus(alloc.receiptId);
    return c.json({ receipt: await receiptWithAllocations(alloc.receiptId) }, 200);
  })

  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [existing] = await db.select().from(schema.receipts).where(eq(schema.receipts.id, id));
    if (!existing) return c.json({ error: "Not found" }, 404);

    const allocs = await db
      .select()
      .from(schema.receiptAllocations)
      .where(eq(schema.receiptAllocations.receiptId, id));
    const allocated = round2(allocs.reduce((s, a) => s + a.amountApplied, 0));

    const amount = body.amount != null ? round2(Number(body.amount)) : existing.amount;
    if (amount <= 0.009) return c.json({ error: "Amount received must be greater than zero." }, 400);
    // A receipt can never be worth less than what has already been set off against
    // invoices — the user must reverse a set-off line first.
    if (amount < allocated - 0.009) {
      return c.json(
        {
          error: `Amount cannot be less than the ${allocated.toFixed(
            2,
          )} already set off against invoices. Reverse a set-off line first.`,
        },
        400,
      );
    }

    await db
      .update(schema.receipts)
      .set({
        paymentDate: body.paymentDate ?? existing.paymentDate,
        paymentMethod: body.paymentMethod ?? existing.paymentMethod,
        bank: body.bank !== undefined ? body.bank : existing.bank,
        referenceNumber: body.referenceNumber !== undefined ? body.referenceNumber : existing.referenceNumber,
        amount,
        receivedBy: body.receivedBy ?? existing.receivedBy,
        remark: body.remark !== undefined ? body.remark : existing.remark,
        customerName: body.customerName ? String(body.customerName) : existing.customerName,
        customerPhone: body.customerPhone !== undefined ? body.customerPhone : existing.customerPhone,
        contactName: body.contactName !== undefined ? body.contactName : existing.contactName,
        customerRemark: body.customerRemark !== undefined ? body.customerRemark : existing.customerRemark,
        customerNotes: body.customerNotes !== undefined ? body.customerNotes : existing.customerNotes,
      })
      .where(eq(schema.receipts.id, id));

    // Allocation dates follow the receipt date so the ledger stays consistent.
    if (body.paymentDate && body.paymentDate !== existing.paymentDate) {
      await db
        .update(schema.receiptAllocations)
        .set({ allocatedOn: body.paymentDate })
        .where(eq(schema.receiptAllocations.receiptId, id));
    }

    await refreshReceiptStatus(id);
    for (const a of allocs) if (a.invoiceId) await syncInvoiceTotals(a.invoiceId);
    return c.json({ receipt: await receiptWithAllocations(id) }, 200);
  })

  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const allocs = await db
      .select()
      .from(schema.receiptAllocations)
      .where(eq(schema.receiptAllocations.receiptId, id));

    await db.delete(schema.receiptAllocations).where(eq(schema.receiptAllocations.receiptId, id));
    await db.delete(schema.receipts).where(eq(schema.receipts.id, id));

    for (const a of allocs) if (a.invoiceId) await syncInvoiceTotals(a.invoiceId);
    return c.json({ success: true }, 200);
  });
