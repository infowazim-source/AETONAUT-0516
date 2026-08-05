import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, asc, desc } from "drizzle-orm";

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

async function generateAgentCode() {
  const rows = await db.select().from(schema.agents);
  let max = 0;
  for (const a of rows) {
    const m = /AGT-(\d+)/.exec(a.agentCode ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `AGT-${String(max + 1).padStart(5, "0")}`;
}

function headerFields(b: Record<string, unknown>) {
  const s = (k: string) => (b[k] === undefined || b[k] === null ? null : String(b[k]));
  const num = (k: string) => (b[k] === undefined || b[k] === null ? 0 : Number(b[k]) || 0);
  return {
    name: String(b.name ?? "").trim(),
    company: s("company"),
    agentType: s("agentType") ?? "Sub Agent",
    branch: s("branch"),
    country: s("country") ?? "Sri Lanka",
    currency: s("currency") ?? "LKR",
    salesExecutive: s("salesExecutive"),
    status: s("status") ?? "Active",
    contactPerson: s("contactPerson"),
    mobile: s("mobile"),
    officeNumber: s("officeNumber"),
    email: s("email"),
    address: s("address"),
    commissionPercent: num("commissionPercent"),
    creditLimit: num("creditLimit"),
    creditDays: Math.round(num("creditDays")),
    paymentTerms: s("paymentTerms") ?? "Credit",
    bankName: s("bankName"),
    accountName: s("accountName"),
    accountNumber: s("accountNumber"),
    branchName: s("branchName"),
    remarks: s("remarks"),
    updatedAt: new Date(),
  };
}

async function loadFull(id: number) {
  const [agent] = await db.select().from(schema.agents).where(eq(schema.agents.id, id));
  if (!agent) return null;

  const [sales, ledger, notes] = await Promise.all([
    db.select().from(schema.agentSales).where(eq(schema.agentSales.agentId, id)).orderBy(desc(schema.agentSales.date)),
    db.select().from(schema.agentLedger).where(eq(schema.agentLedger.agentId, id)),
    db.select().from(schema.agentNotes).where(eq(schema.agentNotes.agentId, id)).orderBy(desc(schema.agentNotes.id)),
  ]);

  const rows = [...ledger]
    .map((l) => ({
      id: l.id,
      date: l.date,
      documentType: l.documentType,
      documentNumber: l.documentNumber ?? "",
      description: l.description,
      debit: r2(l.debit),
      credit: r2(l.credit),
      status: l.status,
      balance: 0,
    }))
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  let run = 0;
  for (const row of rows) {
    run = r2(run + row.debit - row.credit);
    row.balance = run;
  }

  const totalSales = r2(sales.reduce((s, x) => s + x.saleAmount, 0));
  const totalCommission = r2(sales.reduce((s, x) => s + x.commissionAmount, 0));
  const netRevenue = r2(totalSales - totalCommission);
  const totalReceipts = r2(
    ledger.filter((l) => l.documentType === "Receipt").reduce((s, l) => s + l.credit, 0),
  );
  const commissionPaid = r2(
    ledger.filter((l) => l.documentType === "Commission Payout").reduce((s, l) => s + l.debit + l.credit, 0),
  );
  const outstanding = r2(run);
  const availableCredit = r2(agent.creditLimit - outstanding);
  const creditUtilization = agent.creditLimit > 0 ? r2((outstanding / agent.creditLimit) * 100) : 0;
  const creditStatus = creditUtilization >= 100 ? "Blocked" : creditUtilization >= 75 ? "Warning" : "Normal";

  return {
    agent,
    sales,
    ledger: rows,
    notes,
    financials: {
      totalSales,
      totalCommission,
      netRevenue,
      totalReceipts,
      commissionPaid,
      outstanding,
      bookings: sales.length,
    },
    exposure: { creditLimit: r2(agent.creditLimit), outstanding, availableCredit, creditUtilization, creditStatus },
  };
}

export const agents = new Hono()
  .get("/", async (c) => {
    const rows = await db.select().from(schema.agents).orderBy(asc(schema.agents.name));
    const list = [];
    for (const a of rows) {
      const full = await loadFull(a.id);
      list.push({
        ...a,
        totalSales: full?.financials.totalSales ?? 0,
        totalCommission: full?.financials.totalCommission ?? 0,
        outstanding: full?.financials.outstanding ?? 0,
        bookings: full?.financials.bookings ?? 0,
        creditUtilization: full?.exposure.creditUtilization ?? 0,
        creditStatus: full?.exposure.creditStatus ?? "Normal",
      });
    }
    const summary = {
      count: list.length,
      active: list.filter((a) => a.status === "Active").length,
      totalSales: r2(list.reduce((s, a) => s + a.totalSales, 0)),
      totalCommission: r2(list.reduce((s, a) => s + a.totalCommission, 0)),
      outstanding: r2(list.reduce((s, a) => s + a.outstanding, 0)),
      creditLimit: r2(list.reduce((s, a) => s + a.creditLimit, 0)),
    };
    return c.json({ agents: list, summary }, 200);
  })
  .get("/:id", async (c) => {
    const full = await loadFull(Number(c.req.param("id")));
    if (!full) return c.json({ error: "Agent not found" }, 404);
    return c.json(full, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const fields = headerFields(body);
    if (!fields.name) return c.json({ error: "Agent name is required" }, 400);
    const agentCode = body.agentCode?.trim() || (await generateAgentCode());
    const [created] = await db.insert(schema.agents).values({ ...fields, agentCode }).returning();
    await db.insert(schema.agentNotes).values({
      agentId: created.id,
      kind: "Audit",
      actor: "System",
      content: `Agent ${created.agentCode} created.`,
    });
    return c.json(created, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const fields = headerFields(await c.req.json());
    if (!fields.name) return c.json({ error: "Agent name is required" }, 400);
    const [updated] = await db.update(schema.agents).set(fields).where(eq(schema.agents.id, id)).returning();
    if (!updated) return c.json({ error: "Agent not found" }, 404);
    return c.json(updated, 200);
  })
  .delete("/:id", async (c) => {
    await db.delete(schema.agents).where(eq(schema.agents.id, Number(c.req.param("id"))));
    return c.json({ ok: true }, 200);
  })
  .post("/:id/sales", async (c) => {
    const agentId = Number(c.req.param("id"));
    const b = await c.req.json();
    const saleAmount = Number(b.saleAmount) || 0;
    const commissionPercent = Number(b.commissionPercent) || 0;
    const commissionAmount =
      b.commissionAmount !== undefined && b.commissionAmount !== ""
        ? Number(b.commissionAmount) || 0
        : r2((saleAmount * commissionPercent) / 100);
    const [row] = await db
      .insert(schema.agentSales)
      .values({
        agentId,
        date: String(b.date ?? new Date().toISOString().slice(0, 10)),
        reference: b.reference ? String(b.reference) : null,
        passenger: b.passenger ? String(b.passenger) : null,
        airline: b.airline ? String(b.airline) : null,
        serviceType: String(b.serviceType ?? "Air Ticket"),
        saleAmount,
        commissionPercent,
        commissionAmount,
        netAmount: r2(saleAmount - commissionAmount),
        status: String(b.status ?? "Confirmed"),
      })
      .returning();
    // auto-post the sale to the agent ledger as a debit (receivable)
    await db.insert(schema.agentLedger).values({
      agentId,
      date: row.date,
      documentType: "Sale",
      documentNumber: row.reference ?? `SALE-${row.id}`,
      description: `${row.serviceType} — ${row.passenger ?? ""} ${row.airline ?? ""}`.trim(),
      debit: row.netAmount,
      credit: 0,
      status: "Posted",
    });
    return c.json(row, 201);
  })
  .delete("/:id/sales/:rowId", async (c) => {
    await db.delete(schema.agentSales).where(eq(schema.agentSales.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  .post("/:id/ledger", async (c) => {
    const agentId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.agentLedger)
      .values({
        agentId,
        date: String(b.date ?? new Date().toISOString().slice(0, 10)),
        documentType: String(b.documentType ?? "Receipt"),
        documentNumber: b.documentNumber ? String(b.documentNumber) : null,
        description: String(b.description ?? ""),
        debit: Number(b.debit) || 0,
        credit: Number(b.credit) || 0,
        status: String(b.status ?? "Posted"),
      })
      .returning();
    return c.json(row, 201);
  })
  .delete("/:id/ledger/:rowId", async (c) => {
    await db.delete(schema.agentLedger).where(eq(schema.agentLedger.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  })
  .post("/:id/notes", async (c) => {
    const agentId = Number(c.req.param("id"));
    const b = await c.req.json();
    const [row] = await db
      .insert(schema.agentNotes)
      .values({
        agentId,
        kind: String(b.kind ?? "Note"),
        actor: String(b.actor ?? "Staff"),
        content: String(b.content ?? ""),
      })
      .returning();
    return c.json(row, 201);
  })
  .delete("/:id/notes/:rowId", async (c) => {
    await db.delete(schema.agentNotes).where(eq(schema.agentNotes.id, Number(c.req.param("rowId"))));
    return c.json({ ok: true }, 200);
  });
