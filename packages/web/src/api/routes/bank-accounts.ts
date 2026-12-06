import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, asc } from "drizzle-orm";

export const bankAccounts = new Hono()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.bankAccounts)
      .orderBy(asc(schema.bankAccounts.sortOrder));
    return c.json({ bankAccounts: rows }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const [row] = await db
      .insert(schema.bankAccounts)
      .values({
        accountName: body.accountName ?? null,
        bankName: body.bankName,
        accountNumber: body.accountNumber,
        branch: body.branch ?? null,
        swift: body.swift ?? null,
        note: body.note ?? null,
        sortOrder: body.sortOrder ?? 0,
      })
      .returning();
    return c.json({ bankAccount: row }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db
      .update(schema.bankAccounts)
      .set({
        accountName: body.accountName ?? null,
        bankName: body.bankName,
        accountNumber: body.accountNumber,
        branch: body.branch ?? null,
        swift: body.swift ?? null,
        note: body.note ?? null,
        sortOrder: body.sortOrder ?? 0,
      })
      .where(eq(schema.bankAccounts.id, id))
      .returning();
    return c.json({ bankAccount: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.delete(schema.bankAccounts).where(eq(schema.bankAccounts.id, id));
    return c.json({ ok: true }, 200);
  });
