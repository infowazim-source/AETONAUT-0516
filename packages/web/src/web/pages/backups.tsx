import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layout, PageHeader } from "../components/layout";
import { fmtDateShort } from "../lib/format";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudUpload,
  Database,
  Download,
  HardDriveDownload,
  History,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ types */

type BackupRow = {
  id: number;
  backupNo: string;
  kind: string;
  status: string;
  storageKey: string | null;
  filename: string;
  sizeBytes: number;
  rawBytes: number;
  tableCount: number;
  rowCount: number;
  checksum: string | null;
  durationMs: number;
  tableSummary: string | null;
  note: string | null;
  error: string | null;
  triggeredBy: string;
  createdAt: string;
};

type StatusPayload = {
  health: string;
  passcodeConfigured: boolean;
  schedule: {
    frequency: string;
    intervalMs: number;
    retention: string;
    nextRunAt: string;
    lastAutomaticAt: string | null;
    catchUpOnRestart: boolean;
  };
  storage: { provider: string; bucket: string | null; prefix: string };
  database: { provider: string; tables: number };
  totals: {
    backups: number;
    completed: number;
    failed: number;
    storedBytes: number;
    protectedRows: number;
  };
  lastBackup: BackupRow | null;
};

type RestoreLogRow = {
  id: number;
  backupNo: string;
  safetyBackupNo: string | null;
  status: string;
  tablesRestored: number;
  rowsRestored: number;
  durationMs: number;
  performedBy: string;
  ipAddress: string | null;
  detail: string | null;
  error: string | null;
  createdAt: string;
};

/* ------------------------------------------------------------------ utils */

function fmtBytes(n: number) {
  if (!n) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return `${fmtDateShort(iso)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function relative(iso: string | null) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const label = mins < 60 ? `${mins} min` : mins < 1440 ? `${Math.round(mins / 60)} hr` : `${Math.round(mins / 1440)} day`;
  return diff >= 0 ? `${label} ago` : `in ${label}`;
}

function kindStyle(kind: string) {
  if (kind === "Manual") return "bg-blue-50 text-blue-700 border-blue-200";
  if (kind === "Pre-Restore Safety") return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-violet-50 text-violet-700 border-violet-200";
}

/* ------------------------------------------------------------------ page */

export default function BackupsPage() {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BackupRow | null>(null);
  const [detail, setDetail] = useState<BackupRow | null>(null);
  const [verifying, setVerifying] = useState<number | null>(null);
  const [verified, setVerified] = useState<Record<number, string>>({});

  const list = useQuery({
    queryKey: ["backups"],
    queryFn: async () => {
      const res = await fetch("/api/backups");
      return (await res.json()) as { backups: BackupRow[]; status: StatusPayload };
    },
    refetchInterval: 60_000,
  });

  const restores = useQuery({
    queryKey: ["backup-restore-log"],
    queryFn: async () => {
      const res = await fetch("/api/backups/restore-log");
      return (await res.json()) as { restores: RestoreLogRow[] };
    },
  });

  const rows = list.data?.backups ?? [];
  const status = list.data?.status;

  const flash = (msg: string) => {
    setNotice(msg);
    setError(null);
    setTimeout(() => setNotice(null), 6000);
  };
  const fail = (msg: string) => {
    setError(msg);
    setNotice(null);
  };

  const runBackup = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/backups/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "Manual backup from Backup & Recovery" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { error?: string }).error ?? "Backup failed");
      return data as { backup: BackupRow };
    },
    onSuccess: (data) => {
      flash(`Backup ${data.backup.backupNo} created — ${data.backup.rowCount.toLocaleString()} rows across ${data.backup.tableCount} tables.`);
      qc.invalidateQueries({ queryKey: ["backups"] });
    },
    onError: (e: Error) => fail(e.message),
  });

  const download = async (row: BackupRow) => {
    const res = await fetch(`/api/backups/${row.id}/download`);
    const data = (await res.json()) as { url?: string; error?: string };
    if (!res.ok || !data.url) return fail(data.error ?? "Download unavailable");
    window.open(data.url, "_blank");
  };

  const verify = async (row: BackupRow) => {
    setVerifying(row.id);
    try {
      const res = await fetch(`/api/backups/${row.id}/verify`, { method: "POST" });
      const data = (await res.json()) as { verified?: boolean; rowCount?: number; error?: string };
      if (!res.ok || !data.verified) {
        setVerified((v) => ({ ...v, [row.id]: "failed" }));
        fail(data.error ?? `Integrity check failed for ${row.backupNo}`);
      } else {
        setVerified((v) => ({ ...v, [row.id]: "ok" }));
        flash(`${row.backupNo} verified — checksum matches, ${data.rowCount?.toLocaleString()} rows readable.`);
      }
    } finally {
      setVerifying(null);
    }
  };

  const totalRows = useMemo(
    () => rows.filter((r) => r.status === "Completed")[0]?.rowCount ?? 0,
    [rows],
  );

  const healthy = status?.health === "Protected";

  return (
    <Layout>
      <PageHeader
        title="Backup & Recovery"
        subtitle="Automatic daily snapshots · off-server cloud storage · passcode-protected restore"
        actions={
          <>
            <button
              onClick={() => {
                qc.invalidateQueries({ queryKey: ["backups"] });
                qc.invalidateQueries({ queryKey: ["backup-restore-log"] });
              }}
              className="h-9 px-3 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 flex items-center gap-2"
            >
              <RefreshCw size={15} /> Refresh
            </button>
            <button
              onClick={() => runBackup.mutate()}
              disabled={runBackup.isPending}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-medium flex items-center gap-2 disabled:opacity-60"
            >
              {runBackup.isPending ? <Loader2 size={15} className="animate-spin" /> : <CloudUpload size={15} />}
              Back Up Now
            </button>
          </>
        }
      />

      <div className="p-8 space-y-6">
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 size={16} /> {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-2">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        {/* Protection banner */}
        <div className="rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 text-white p-6 flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
              <ShieldCheck size={24} />
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-white/70">Data Protection Status</div>
              <div className="text-2xl font-semibold leading-tight">
                {status ? (healthy ? "All data protected" : status.health) : "Checking…"}
              </div>
              <div className="text-xs text-white/80 mt-1">
                Every saved record lives in a managed cloud database and is snapshotted daily to off-server storage.
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
            <BannerStat label="Last backup" value={status?.lastBackup ? relative(status.lastBackup.createdAt) : "—"} sub={status?.lastBackup ? status.lastBackup.backupNo : "none yet"} />
            <BannerStat label="Next automatic" value={status ? relative(status.schedule.nextRunAt) : "—"} sub={status ? fmtTime(status.schedule.nextRunAt) : ""} />
            <BannerStat label="Records protected" value={totalRows.toLocaleString()} sub={`${status?.database.tables ?? 0} tables`} />
            <BannerStat label="Restore lock" value={status?.passcodeConfigured ? "Passcode set" : "Not set"} sub={status?.passcodeConfigured ? "required for restore" : "restore blocked"} />
          </div>
        </div>

        {/* Policy cards */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <PolicyCard
            icon={<Database size={16} />}
            title="Permanent storage"
            lines={[
              status?.database.provider ?? "Managed cloud database",
              "Writes committed on save — survives refreshes, session timeouts, restarts and app updates",
            ]}
          />
          <PolicyCard
            icon={<Clock size={16} />}
            title="Backup schedule"
            lines={[
              status?.schedule.frequency ?? "Daily (every 24 hours)",
              "Catches up automatically after any restart or deployment",
            ]}
          />
          <PolicyCard
            icon={<CloudUpload size={16} />}
            title="Off-server copies"
            lines={[
              status?.storage.provider ?? "Tigris object storage",
              `Bucket ${status?.storage.bucket ?? "—"} · ${status?.storage.prefix ?? "backups/"}`,
            ]}
          />
          <PolicyCard
            icon={<History size={16} />}
            title="Retention"
            lines={[
              status?.schedule.retention ?? "Keep everything",
              `${status?.totals.completed ?? 0} snapshots stored · ${fmtBytes(status?.totals.storedBytes ?? 0)}`,
            ]}
          />
        </div>

        {/* Backup history */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Backup History</h2>
              <p className="text-xs text-gray-400">Every snapshot is kept — nothing is ever auto-deleted</p>
            </div>
            <span className="text-xs text-gray-400">{rows.length} snapshot{rows.length === 1 ? "" : "s"}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-900 text-white text-[11px] uppercase tracking-wider">
                  {["Backup No", "Date & Time", "Type", "Tables", "Records", "Size", "Trigger", "Status", "Actions"].map((h) => (
                    <th key={h} className="text-left font-medium px-4 py-3 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {list.isLoading && (
                  <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">Loading backups…</td></tr>
                )}
                {!list.isLoading && rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-gray-400">
                      No backups yet. The first automatic snapshot runs shortly after startup — or press "Back Up Now".
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">
                      <button onClick={() => setDetail(r)} className="hover:text-blue-600">{r.backupNo}</button>
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtTime(r.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] ${kindStyle(r.kind)}`}>{r.kind}</span>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{r.tableCount}</td>
                    <td className="px-4 py-3 text-gray-600">{r.rowCount.toLocaleString()}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtBytes(r.sizeBytes)}</td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{r.triggeredBy}</td>
                    <td className="px-4 py-3">
                      {r.status === "Completed" ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 text-[12px]">
                          <CheckCircle2 size={13} />
                          {verified[r.id] === "ok" ? "Verified" : "Completed"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-600 text-[12px]" title={r.error ?? ""}>
                          <AlertTriangle size={13} /> Failed
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <IconBtn title="Download snapshot" onClick={() => download(r)} disabled={!r.storageKey}>
                          <Download size={15} />
                        </IconBtn>
                        <IconBtn title="Verify integrity" onClick={() => verify(r)} disabled={!r.storageKey}>
                          {verifying === r.id ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
                        </IconBtn>
                        <IconBtn title="Restore this backup" onClick={() => setRestoreTarget(r)} disabled={r.status !== "Completed"}>
                          <HardDriveDownload size={15} />
                        </IconBtn>
                        <IconBtn title="Delete backup" onClick={() => setDeleteTarget(r)} danger>
                          <Trash2 size={15} />
                        </IconBtn>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Restore history */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-900">Restore History</h2>
            <p className="text-xs text-gray-400">Every restore is logged and takes a safety snapshot first</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-[11px] uppercase tracking-wider text-gray-500 border-b border-gray-100">
                  {["Date & Time", "Restored From", "Safety Snapshot", "Tables", "Records", "By", "IP", "Status"].map((h) => (
                    <th key={h} className="text-left font-medium px-4 py-2.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(restores.data?.restores ?? []).length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">No restores have been performed.</td></tr>
                )}
                {(restores.data?.restores ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtTime(r.createdAt)}</td>
                    <td className="px-4 py-3 font-medium text-gray-900">{r.backupNo}</td>
                    <td className="px-4 py-3 text-gray-600">{r.safetyBackupNo ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-600">{r.tablesRestored}</td>
                    <td className="px-4 py-3 text-gray-600">{r.rowsRestored.toLocaleString()}</td>
                    <td className="px-4 py-3 text-gray-600">{r.performedBy}</td>
                    <td className="px-4 py-3 text-gray-400">{r.ipAddress ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={r.status === "Completed" ? "text-emerald-700" : "text-red-600"}>{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {restoreTarget && (
        <PasscodeModal
          title="Restore Backup"
          confirmLabel="Restore Database"
          tone="restore"
          backup={restoreTarget}
          onClose={() => setRestoreTarget(null)}
          onSubmit={async (passcode) => {
            const res = await fetch(`/api/backups/${restoreTarget.id}/restore`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ passcode }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error((data as { error?: string }).error ?? "Restore failed");
            const d = data as { result: { tablesRestored: number; rowsRestored: number }; safetyBackup: { backupNo: string } | null };
            flash(
              `Restored ${d.result.rowsRestored.toLocaleString()} records across ${d.result.tablesRestored} tables from ${restoreTarget.backupNo}. Safety snapshot ${d.safetyBackup?.backupNo ?? "—"} was taken first.`,
            );
            setRestoreTarget(null);
            qc.invalidateQueries();
          }}
        />
      )}

      {deleteTarget && (
        <PasscodeModal
          title="Delete Backup"
          confirmLabel="Delete Permanently"
          tone="delete"
          backup={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onSubmit={async (passcode) => {
            const res = await fetch(`/api/backups/${deleteTarget.id}`, {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ passcode }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error((data as { error?: string }).error ?? "Delete failed");
            flash(`Backup ${deleteTarget.backupNo} deleted.`);
            setDeleteTarget(null);
            qc.invalidateQueries({ queryKey: ["backups"] });
          }}
        />
      )}

      {detail && <DetailModal backup={detail} onClose={() => setDetail(null)} />}
    </Layout>
  );
}

/* ------------------------------------------------------------- components */

function BannerStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-white/60">{label}</div>
      <div className="text-base font-semibold mt-0.5">{value}</div>
      {sub && <div className="text-[11px] text-white/70">{sub}</div>}
    </div>
  );
}

function PolicyCard({ icon, title, lines }: { icon: React.ReactNode; title: string; lines: string[] }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5">
      <div className="flex items-center gap-2 text-blue-600">
        <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center">{icon}</div>
        <span className="text-sm font-semibold text-gray-900">{title}</span>
      </div>
      <div className="mt-3 space-y-1.5">
        {lines.map((l, i) => (
          <p key={i} className={i === 0 ? "text-sm text-gray-800" : "text-xs text-gray-500 leading-relaxed"}>{l}</p>
        ))}
      </div>
    </div>
  );
}

function IconBtn({
  children,
  onClick,
  title,
  disabled,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
        danger ? "text-red-500 hover:bg-red-50 hover:border-red-200" : "text-gray-500 hover:bg-gray-50 hover:text-blue-600"
      }`}
    >
      {children}
    </button>
  );
}

function PasscodeModal({
  title,
  confirmLabel,
  tone,
  backup,
  onClose,
  onSubmit,
}: {
  title: string;
  confirmLabel: string;
  tone: "restore" | "delete";
  backup: BackupRow;
  onClose: () => void;
  onSubmit: (passcode: string) => Promise<void>;
}) {
  const [passcode, setPasscode] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      await onSubmit(passcode);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/40 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${tone === "delete" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"}`}>
              {tone === "delete" ? <Trash2 size={16} /> : <HardDriveDownload size={16} />}
            </div>
            <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700"><X size={18} /></button>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">Backup</span><span className="font-medium text-gray-900">{backup.backupNo}</span></div>
            <div className="flex justify-between mt-1"><span className="text-gray-500">Taken</span><span className="text-gray-700">{fmtTime(backup.createdAt)}</span></div>
            <div className="flex justify-between mt-1"><span className="text-gray-500">Contents</span><span className="text-gray-700">{backup.rowCount.toLocaleString()} records · {backup.tableCount} tables</span></div>
          </div>

          {tone === "restore" ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-800 leading-relaxed">
              This replaces all current data with the contents of this snapshot. A safety snapshot of the
              current database is taken automatically first, so this action can itself be rolled back.
            </div>
          ) : (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700 leading-relaxed">
              This permanently removes the snapshot file from cloud storage. Live data is not affected.
            </div>
          )}

          <label className="block">
            <span className="text-xs font-medium text-gray-600 flex items-center gap-1.5 mb-1.5"><Lock size={13} /> Restore passcode</span>
            <input
              type="password"
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode"
              className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
            />
          </label>

          <label className="flex items-start gap-2 text-[13px] text-gray-700">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" />
            I understand this action is permanent.
          </label>

          {err && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{err}</div>}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button
            onClick={run}
            disabled={!passcode || !ack || busy}
            className={`h-9 px-4 rounded-xl text-white text-sm font-medium flex items-center gap-2 disabled:opacity-40 ${
              tone === "delete" ? "bg-red-600" : "bg-gradient-to-r from-blue-600 to-violet-600"
            }`}
          >
            {busy && <Loader2 size={15} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function DetailModal({ backup, onClose }: { backup: BackupRow; onClose: () => void }) {
  const summary = useMemo(() => {
    try {
      return Object.entries(JSON.parse(backup.tableSummary ?? "{}") as Record<string, number>).sort(
        (a, b) => b[1] - a[1],
      );
    } catch {
      return [];
    }
  }, [backup.tableSummary]);

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/40 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{backup.backupNo}</h3>
            <p className="text-xs text-gray-400">{backup.filename}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700"><X size={18} /></button>
        </div>
        <div className="p-6 overflow-y-auto space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <Meta label="Taken" value={fmtTime(backup.createdAt)} />
            <Meta label="Type" value={backup.kind} />
            <Meta label="Compressed" value={fmtBytes(backup.sizeBytes)} />
            <Meta label="Uncompressed" value={fmtBytes(backup.rawBytes)} />
            <Meta label="Tables" value={String(backup.tableCount)} />
            <Meta label="Records" value={backup.rowCount.toLocaleString()} />
            <Meta label="Duration" value={`${(backup.durationMs / 1000).toFixed(1)}s`} />
            <Meta label="Trigger" value={backup.triggeredBy} />
          </div>
          {backup.checksum && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-gray-400">SHA-256 checksum</div>
              <div className="text-[11px] font-mono text-gray-600 break-all mt-1">{backup.checksum}</div>
            </div>
          )}
          {backup.note && <p className="text-[13px] text-gray-600">{backup.note}</p>}
          {backup.error && <p className="text-[13px] text-red-600">{backup.error}</p>}
          <div>
            <div className="text-[11px] uppercase tracking-wider text-gray-400 mb-2">Table contents</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1">
              {summary.map(([name, count]) => (
                <div key={name} className="flex justify-between text-[13px] border-b border-gray-50 py-1">
                  <span className="text-gray-600">{name}</span>
                  <span className={count > 0 ? "text-gray-900 font-medium" : "text-gray-300"}>{count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-gray-400">{label}</div>
      <div className="text-gray-900 font-medium mt-0.5">{value}</div>
    </div>
  );
}
