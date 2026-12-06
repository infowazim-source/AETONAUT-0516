import { Hono } from "hono";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "../database";
import { backups, backupRestoreLog } from "../database/schema";
import {
  BACKUP_INTERVAL_MS,
  RETENTION,
  downloadUrl,
  lastAutomaticBackup,
  listTables,
  nextScheduledRun,
  passcodeConfigured,
  passcodeMatches,
  removeObject,
  restoreSnapshot,
  runBackup,
  startBackupScheduler,
  verifyBackup,
} from "../lib/backup-engine";

startBackupScheduler();

function clientIp(c: { req: { header: (k: string) => string | undefined } }) {
  return (
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    c.req.header("x-real-ip") ??
    "local"
  );
}

async function statusPayload() {
  const rows = await db.select().from(backups).orderBy(desc(backups.createdAt)).limit(500);
  const completed = rows.filter((r) => r.status === "Completed");
  const last = completed[0] ?? null;
  const lastAuto = await lastAutomaticBackup();
  const next = await nextScheduledRun();
  const liveTables = await listTables();

  const liveRowsRes = await db.get<{ n: number }>(sql`select 1 as n`);
  void liveRowsRes;

  const hoursSince = last ? (Date.now() - new Date(last.createdAt).getTime()) / 3_600_000 : null;
  const health =
    !last ? "No backup yet" : hoursSince !== null && hoursSince <= 26 ? "Protected" : "Backup overdue";

  return {
    health,
    passcodeConfigured: passcodeConfigured(),
    schedule: {
      frequency: "Daily (every 24 hours)",
      intervalMs: BACKUP_INTERVAL_MS,
      retention: RETENTION,
      nextRunAt: next,
      lastAutomaticAt: lastAuto?.createdAt ?? null,
      catchUpOnRestart: true,
    },
    storage: {
      provider: "Tigris object storage (S3-compatible, off-server)",
      bucket: process.env.S3_BUCKET ?? null,
      prefix: "backups/",
    },
    database: {
      provider: "Turso / libSQL managed cloud database",
      tables: liveTables.length,
    },
    totals: {
      backups: rows.length,
      completed: completed.length,
      failed: rows.filter((r) => r.status === "Failed").length,
      storedBytes: completed.reduce((s, r) => s + (r.sizeBytes ?? 0), 0),
      protectedRows: last?.rowCount ?? 0,
    },
    lastBackup: last,
  };
}

export const backupsRoute = new Hono()
  .get("/", async (c) => {
    const rows = await db.select().from(backups).orderBy(desc(backups.createdAt));
    const status = await statusPayload();
    return c.json({ backups: rows, status }, 200);
  })

  .get("/status", async (c) => c.json(await statusPayload(), 200))

  .get("/restore-log", async (c) => {
    const rows = await db.select().from(backupRestoreLog).orderBy(desc(backupRestoreLog.createdAt)).limit(100);
    return c.json({ restores: rows }, 200);
  })

  .post("/run", async (c) => {
    const body = await c.req.json().catch(() => ({}) as { note?: string });
    const row = await runBackup({
      kind: "Manual",
      triggeredBy: "Admin User",
      note: body?.note ?? null,
    });
    if (!row || row.status === "Failed") {
      return c.json({ error: row?.error ?? "Backup failed", backup: row ?? null }, 500);
    }
    return c.json({ backup: row }, 200);
  })

  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(backups).where(eq(backups.id, id));
    if (!row) return c.json({ error: "Backup not found" }, 404);
    return c.json({ backup: row, tableSummary: row.tableSummary ? JSON.parse(row.tableSummary) : {} }, 200);
  })

  .get("/:id/download", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(backups).where(eq(backups.id, id));
    if (!row || !row.storageKey) return c.json({ error: "Backup file not available" }, 404);
    const url = await downloadUrl(row.storageKey, row.filename);
    return c.json({ url, filename: row.filename, expiresInSeconds: 900 }, 200);
  })

  .post("/:id/verify", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(backups).where(eq(backups.id, id));
    if (!row || !row.storageKey) return c.json({ error: "Backup file not available" }, 404);
    try {
      const result = await verifyBackup(row.storageKey, row.checksum);
      return c.json({ verified: result.ok, ...result }, 200);
    } catch (err) {
      return c.json({ verified: false, error: err instanceof Error ? err.message : String(err) }, 500);
    }
  })

  .post("/:id/restore", async (c) => {
    const id = Number(c.req.param("id"));
    const body = (await c.req.json().catch(() => ({}))) as { passcode?: string };

    if (!passcodeConfigured()) {
      return c.json({ error: "No restore passcode is configured on the server. Restore is blocked." }, 403);
    }
    if (!passcodeMatches(body.passcode ?? "")) {
      return c.json({ error: "Incorrect restore passcode." }, 401);
    }

    const [row] = await db.select().from(backups).where(eq(backups.id, id));
    if (!row || !row.storageKey) return c.json({ error: "Backup file not available" }, 404);
    if (row.status !== "Completed") return c.json({ error: "Cannot restore a failed backup." }, 400);

    const started = Date.now();
    // Always snapshot the current state first, so a restore is itself reversible.
    const safety = await runBackup({
      kind: "Pre-Restore Safety",
      triggeredBy: "Admin User",
      note: `Automatic safety snapshot taken before restoring ${row.backupNo}`,
    });

    try {
      const result = await restoreSnapshot(row.storageKey);
      const [log] = await db
        .insert(backupRestoreLog)
        .values({
          backupId: row.id,
          backupNo: row.backupNo,
          safetyBackupNo: safety?.backupNo ?? null,
          status: "Completed",
          tablesRestored: result.tablesRestored,
          rowsRestored: result.rowsRestored,
          durationMs: Date.now() - started,
          ipAddress: clientIp(c),
          detail: `Restored snapshot from ${result.snapshotCreatedAt}${result.skipped.length ? ` · skipped tables: ${result.skipped.join(", ")}` : ""}`,
        })
        .returning();
      return c.json({ restored: true, result, safetyBackup: safety, log }, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db.insert(backupRestoreLog).values({
        backupId: row.id,
        backupNo: row.backupNo,
        safetyBackupNo: safety?.backupNo ?? null,
        status: "Failed",
        durationMs: Date.now() - started,
        ipAddress: clientIp(c),
        error: message,
      });
      return c.json({ error: message, safetyBackup: safety }, 500);
    }
  })

  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = (await c.req.json().catch(() => ({}))) as { passcode?: string };
    if (!passcodeConfigured()) return c.json({ error: "No restore passcode configured." }, 403);
    if (!passcodeMatches(body.passcode ?? "")) return c.json({ error: "Incorrect restore passcode." }, 401);

    const [row] = await db.select().from(backups).where(eq(backups.id, id));
    if (!row) return c.json({ error: "Backup not found" }, 404);
    if (row.storageKey) {
      try {
        await removeObject(row.storageKey);
      } catch {
        /* object already gone — still remove the registry entry */
      }
    }
    await db.delete(backups).where(eq(backups.id, id));
    return c.json({ deleted: true, backupNo: row.backupNo }, 200);
  });
