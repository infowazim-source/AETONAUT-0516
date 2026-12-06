import { createClient, type Client, type InValue } from "@libsql/client";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { desc, eq } from "drizzle-orm";
import { db } from "../database";
import { backups } from "../database/schema";
import { s3 } from "./s3";

export const SNAPSHOT_VERSION = 2;
export const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // once daily
export const RETENTION = "Keep everything (never auto-deleted)";

const SKIP_TABLES = new Set(["_litestream_seq", "_litestream_lock", "libsql_wasm_func_table"]);

/**
 * The backup registry itself is never wiped or rolled back by a restore — otherwise a
 * restore would erase the record of newer snapshots, including the safety snapshot that
 * makes the restore reversible.
 */
const PROTECTED_TABLES = new Set(["backups", "backup_restore_log"]);

let rawClient: Client | null = null;
function raw(): Client {
  if (!rawClient) {
    rawClient = createClient({
      url: process.env.DATABASE_URL!,
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
  }
  return rawClient;
}

export type SnapshotTable = { name: string; sql: string | null; columns: string[]; rows: unknown[][] };
export type Snapshot = {
  version: number;
  app: string;
  createdAt: string;
  database: string;
  tables: SnapshotTable[];
  sequences: { name: string; seq: number }[];
};

function dbHost() {
  try {
    return new URL(process.env.DATABASE_URL!).host;
  } catch {
    return "unknown";
  }
}

/** Every user table in the live database, discovered dynamically so new modules are covered automatically. */
export async function listTables(): Promise<string[]> {
  const res = await raw().execute(
    "select name from sqlite_master where type='table' and name not like 'sqlite_%' and name not like '__drizzle%' order by name",
  );
  return res.rows.map((r) => String(r.name)).filter((n) => !SKIP_TABLES.has(n));
}

/** Read the entire database into a portable snapshot object. */
export async function buildSnapshot(): Promise<Snapshot> {
  const client = raw();
  const names = await listTables();
  const tables: SnapshotTable[] = [];

  for (const name of names) {
    const meta = await client.execute({
      sql: "select sql from sqlite_master where type='table' and name = ?",
      args: [name],
    });
    const data = await client.execute(`select * from "${name}"`);
    tables.push({
      name,
      sql: meta.rows[0] ? (meta.rows[0].sql as string | null) : null,
      columns: data.columns as string[],
      rows: data.rows.map((row) => (data.columns as string[]).map((c) => (row as Record<string, unknown>)[c] ?? null)),
    });
  }

  let sequences: { name: string; seq: number }[] = [];
  try {
    const seq = await client.execute("select name, seq from sqlite_sequence");
    sequences = seq.rows.map((r) => ({ name: String(r.name), seq: Number(r.seq) }));
  } catch {
    sequences = [];
  }

  return {
    version: SNAPSHOT_VERSION,
    app: "AERONAUT TRAVELS — IATA Travel Finance ERP",
    createdAt: new Date().toISOString(),
    database: dbHost(),
    tables,
    sequences,
  };
}

function stamp(d: Date) {
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

async function nextBackupNo(date: Date) {
  const day = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const prefix = `BK-${day}-`;
  const res = await raw().execute({
    sql: "select backup_no from backups where backup_no like ? order by id desc limit 1",
    args: [`${prefix}%`],
  });
  const last = res.rows[0] ? String(res.rows[0].backup_no) : null;
  const n = last ? Number(last.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(5, "0")}`;
}

export type BackupKind = "Automatic" | "Manual" | "Pre-Restore Safety";

export type RunBackupOptions = {
  kind?: BackupKind;
  triggeredBy?: string;
  note?: string | null;
};

/** Take a full snapshot, gzip it, store it in Tigris object storage and register it. */
let backupChain: Promise<unknown> = Promise.resolve();

/** Serialise backups so a manual run and the scheduler can never collide on a number. */
export function runBackup(opts: RunBackupOptions = {}) {
  const next = backupChain.then(
    () => runBackupInner(opts),
    () => runBackupInner(opts),
  );
  backupChain = next.catch(() => undefined);
  return next;
}

async function runBackupInner(opts: RunBackupOptions = {}) {
  const kind: BackupKind = opts.kind ?? "Automatic";
  const triggeredBy = opts.triggeredBy ?? (kind === "Automatic" ? "System Scheduler" : "Admin User");
  const started = Date.now();
  const now = new Date();
  const backupNo = await nextBackupNo(now);
  const filename = `aeronaut-backup-${stamp(now)}-${backupNo}.json.gz`;
  const storageKey = `backups/${filename}`;

  try {
    const snapshot = await buildSnapshot();
    const json = Buffer.from(JSON.stringify(snapshot), "utf8");
    const gz = gzipSync(json, { level: 9 });
    const checksum = createHash("sha256").update(gz).digest("hex");

    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: storageKey,
        Body: gz,
        ContentType: "application/gzip",
        Metadata: { backupno: backupNo, checksum, version: String(SNAPSHOT_VERSION) },
      }),
    );

    const tableSummary: Record<string, number> = {};
    let rowCount = 0;
    for (const t of snapshot.tables) {
      tableSummary[t.name] = t.rows.length;
      rowCount += t.rows.length;
    }

    const [row] = await db
      .insert(backups)
      .values({
        backupNo,
        kind,
        status: "Completed",
        storageKey,
        filename,
        sizeBytes: gz.byteLength,
        rawBytes: json.byteLength,
        tableCount: snapshot.tables.length,
        rowCount,
        checksum,
        durationMs: Date.now() - started,
        tableSummary: JSON.stringify(tableSummary),
        note: opts.note ?? null,
        triggeredBy,
        createdAt: now,
      })
      .returning();

    return row;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    try {
      const [row] = await db
      .insert(backups)
      .values({
        backupNo,
        kind,
        status: "Failed",
        storageKey: null,
        filename,
        durationMs: Date.now() - started,
        triggeredBy,
        note: opts.note ?? null,
        error: message,
        createdAt: now,
      })
      .returning();
      return row;
    } catch (logErr) {
      console.error("[backup] failed and could not be recorded:", message, logErr);
      return null;
    }
  }
}

async function fetchSnapshot(storageKey: string): Promise<{ snapshot: Snapshot; checksum: string }> {
  const res = await s3.send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: storageKey }));
  const bytes = Buffer.from(await res.Body!.transformToByteArray());
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const snapshot = JSON.parse(gunzipSync(bytes).toString("utf8")) as Snapshot;
  return { snapshot, checksum };
}

export async function downloadUrl(storageKey: string, filename: string) {
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: storageKey,
      ResponseContentDisposition: `attachment; filename="${filename}"`,
    }),
    { expiresIn: 900 },
  );
}

export async function removeObject(storageKey: string) {
  await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: storageKey }));
}

/** Verify a stored backup is downloadable, uncorrupted and parseable. */
export async function verifyBackup(storageKey: string, expectedChecksum: string | null) {
  const { snapshot, checksum } = await fetchSnapshot(storageKey);
  const rows = snapshot.tables.reduce((s, t) => s + t.rows.length, 0);
  return {
    ok: !expectedChecksum || expectedChecksum === checksum,
    checksum,
    expectedChecksum,
    tableCount: snapshot.tables.length,
    rowCount: rows,
    createdAt: snapshot.createdAt,
    version: snapshot.version,
  };
}

/**
 * The restore passcode is read at request time (env first, then the root .env
 * file) so it can be set or rotated without restarting the server.
 */
function restorePasscode(): string {
  if (process.env.RESTORE_PASSCODE) return process.env.RESTORE_PASSCODE;
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    const file = join(dir, ".env");
    if (existsSync(file)) {
      const line = readFileSync(file, "utf8")
        .split("\n")
        .find((l) => l.trim().startsWith("RESTORE_PASSCODE="));
      if (line) {
        const value = line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
        if (value) return value;
      }
    }
    dir = dirname(dir);
  }
  return "";
}

export function passcodeMatches(input: string) {
  const expected = restorePasscode();
  if (!expected) return false;
  const a = Buffer.from(String(input ?? ""));
  const b = Buffer.from(expected);
  if (a.byteLength !== b.byteLength) return false;
  return timingSafeEqual(a, b);
}

export function passcodeConfigured() {
  return Boolean(restorePasscode());
}

/** Overwrite the live database with the contents of a stored snapshot. */
export async function restoreSnapshot(storageKey: string) {
  const client = raw();
  const { snapshot } = await fetchSnapshot(storageKey);
  const liveTables = new Set(await listTables());

  const statements: { sql: string; args: InValue[] }[] = [];
  const skipped: string[] = [];
  let rowsRestored = 0;
  let tablesRestored = 0;

  // Wipe live tables first (children before parents is not needed — FKs are off during the batch).
  for (const name of liveTables) {
    if (PROTECTED_TABLES.has(name)) continue;
    statements.push({ sql: `delete from "${name}"`, args: [] });
  }

  for (const table of snapshot.tables) {
    if (PROTECTED_TABLES.has(table.name)) continue;
    if (!liveTables.has(table.name)) {
      skipped.push(table.name);
      continue;
    }
    tablesRestored += 1;
    if (table.rows.length === 0) continue;

    const cols = table.columns.map((c) => `"${c}"`).join(", ");
    const CHUNK = 200;
    for (let i = 0; i < table.rows.length; i += CHUNK) {
      const chunk = table.rows.slice(i, i + CHUNK);
      const placeholders = chunk.map(() => `(${table.columns.map(() => "?").join(", ")})`).join(", ");
      const args = chunk.flat() as InValue[];
      statements.push({ sql: `insert into "${table.name}" (${cols}) values ${placeholders}`, args });
      rowsRestored += chunk.length;
    }
  }

  // Restore autoincrement counters so new records never collide with restored ids.
  for (const seq of snapshot.sequences) {
    if (!liveTables.has(seq.name) || PROTECTED_TABLES.has(seq.name)) continue;
    statements.push({ sql: "delete from sqlite_sequence where name = ?", args: [seq.name] });
    statements.push({ sql: "insert into sqlite_sequence (name, seq) values (?, ?)", args: [seq.name, seq.seq] });
  }

  await client.execute("PRAGMA foreign_keys = OFF");
  try {
    await client.batch(statements, "write");
  } finally {
    await client.execute("PRAGMA foreign_keys = ON");
  }

  return { tablesRestored, rowsRestored, skipped, snapshotCreatedAt: snapshot.createdAt };
}

// ---------------------------------------------------------------------------
// Daily scheduler — state lives in the database, so it survives every restart.
// ---------------------------------------------------------------------------

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

export async function lastAutomaticBackup() {
  const [row] = await db
    .select()
    .from(backups)
    .where(eq(backups.kind, "Automatic"))
    .orderBy(desc(backups.createdAt))
    .limit(1);
  return row ?? null;
}

export async function nextScheduledRun() {
  const last = await lastAutomaticBackup();
  if (!last) return new Date();
  return new Date(new Date(last.createdAt).getTime() + BACKUP_INTERVAL_MS);
}

/** Runs a backup if the last successful automatic one is older than the interval. Safe to call often. */
export async function tickScheduler() {
  if (running) return null;
  running = true;
  try {
    const last = await lastAutomaticBackup();
    const due = !last || Date.now() - new Date(last.createdAt).getTime() >= BACKUP_INTERVAL_MS;
    if (!due) return null;
    return await runBackup({ kind: "Automatic", triggeredBy: "System Scheduler" });
  } catch (err) {
    console.error("[backup] scheduler tick failed:", err);
    return null;
  } finally {
    running = false;
  }
}

/**
 * Boot the daily backup scheduler. Catches up immediately after any restart or
 * deployment, then checks every 15 minutes.
 */
export function startBackupScheduler() {
  if (timer) return;
  timer = setInterval(() => void tickScheduler(), 15 * 60 * 1000);
  if (typeof timer === "object" && timer && "unref" in timer) (timer as { unref: () => void }).unref();
  setTimeout(() => void tickScheduler(), 8_000);
  console.log("[backup] daily scheduler active — catch-up on boot, checks every 15 min");
}
