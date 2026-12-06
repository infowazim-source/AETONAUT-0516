import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  AlertTriangle,
  CheckCircle2,
  CircleSlash,
  FileSpreadsheet,
  FileText,
  Loader2,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { fmtDateShort } from "../../lib/format";

/**
 * BSP Statement Check money format. Negative figures keep the minus sign
 * directly in front of the number: LKR -8.00.
 */
function money(value: number) {
  const n = Number(value) || 0;
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `LKR ${n < 0 ? "-" : ""}${abs}`;
}
import { GradientButton } from "../ui/info-card";

type MatchStatus = "Matched" | "Amount Mismatch" | "Missing in Ledger" | "Missing in BSP" | "Manual Review";

type BspCheckRow = {
  id: string;
  bspTicketNo: string;
  ledgerTicketNo: string;
  trnc: string;
  issueDate: string;
  ledgerTotal: number;
  bspBalancePayable: number;
  difference: number;
  status: MatchStatus;
  confidence: "high" | "low";
  parseNote: string | null;
  invoiceId: number | null;
  poId: number | null;
  invoiceNumber: string | null;
  poNumber: string | null;
  customer: string | null;
  passenger: string | null;
  /** PAYMENT STATUS carried by the matched Master Ledger row. */
  paymentStatus: string | null;
  bspStatus: string | null;
  bspIssueDate: string;
  autoStatus: MatchStatus;
  manualVerified: boolean;
  manualDecision: "match" | "mismatch" | "linked" | "pending" | null;
  linkedTicketNo: string | null;
  reviewer: string | null;
  reviewNotes: string | null;
  reviewedAt: string | null;
  fareAmount: number;
  taxAmount: number;
  transactionAmount: number;
};

type LedgerCandidate = {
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

type BspCheckSummary = {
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

type StatementMeta = {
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

const FILTERS = ["All", "Matched", "Mismatch", "Missing", "Manual Review"] as const;
type FilterKey = (typeof FILTERS)[number];

function statusColor(status: MatchStatus) {
  switch (status) {
    case "Matched":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Amount Mismatch":
      return "bg-red-50 text-red-700 border-red-200";
    case "Missing in Ledger":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "Missing in BSP":
      return "bg-violet-50 text-violet-700 border-violet-200";
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

/**
 * REVIEW STATUS is the customer-facing label shown in the table. It is a
 * display mapping over the internal five-way match status so the existing
 * filters and summary cards keep working unchanged.
 */
function reviewStatus(status: MatchStatus): { label: string; className: string } {
  switch (status) {
    case "Matched":
      return { label: "Match", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "Amount Mismatch":
      return { label: "Mismatch", className: "bg-red-50 text-red-700 border-red-200" };
    case "Missing in BSP":
      return { label: "Missing in BSP", className: "bg-violet-50 text-violet-700 border-violet-200" };
    default:
      return { label: "Manual Review", className: "bg-amber-50 text-amber-700 border-amber-200" };
  }
}

function paymentStatusColor(status: string) {
  switch (status) {
    case "Paid":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Partial":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Overdue":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

function StatCard({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-start justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">{label}</p>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${accent}`}>{icon}</span>
      </div>
      <p className="text-[22px] font-semibold text-gray-900 mt-3 tabular-nums tracking-tight">{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

const emptySummary: BspCheckSummary = {
  totalBspRecords: 0,
  matched: 0,
  amountMismatch: 0,
  missingInLedger: 0,
  missingInBsp: 0,
  manualReview: 0,
  bspTotalBalancePayable: 0,
  ledgerTotal: 0,
  totalDifference: 0,
  manuallyVerified: 0,
};

export function BspStatementCheckTab() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [statementId, setStatementId] = useState<number | null>(null);
  const [filter, setFilter] = useState<FilterKey>("All");
  const [search, setSearch] = useState("");
  const [review, setReview] = useState<BspCheckRow | null>(null);
  const [manual, setManual] = useState<BspCheckRow | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const statementsQuery = useQuery({
    queryKey: ["bsp-check-statements"],
    queryFn: async () => (await fetch("/api/bsp-check/statements")).json(),
  });
  const statements: StatementMeta[] = statementsQuery.data?.statements ?? [];
  const activeId = statementId ?? statements[0]?.id ?? null;

  const reconQuery = useQuery({
    queryKey: ["bsp-check-reconciliation", activeId],
    enabled: activeId != null,
    queryFn: async () => (await fetch(`/api/bsp-check/statements/${activeId}/reconciliation`)).json(),
  });

  const statement: StatementMeta | null = reconQuery.data?.statement ?? null;
  const rows: BspCheckRow[] = reconQuery.data?.rows ?? [];
  const summary: BspCheckSummary = reconQuery.data?.summary ?? emptySummary;

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/bsp-check/statements/upload", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Upload failed");
      return data;
    },
    onSuccess: (data: any) => {
      setUploadError(null);
      setStatementId(data?.statement?.id ?? null);
      queryClient.invalidateQueries({ queryKey: ["bsp-check-statements"] });
      queryClient.invalidateQueries({ queryKey: ["bsp-check-reconciliation"] });
    },
    onError: (err: any) => setUploadError(err?.message ?? "Upload failed"),
  });

  const removeStatement = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/bsp-check/statements/${id}`, { method: "DELETE" });
      return res.json();
    },
    onSuccess: () => {
      setStatementId(null);
      queryClient.invalidateQueries({ queryKey: ["bsp-check-statements"] });
      queryClient.invalidateQueries({ queryKey: ["bsp-check-reconciliation"] });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().replace(/\s+/g, "").toLowerCase();
    return rows.filter((r) => {
      if (filter === "Matched" && r.status !== "Matched") return false;
      if (filter === "Mismatch" && r.status !== "Amount Mismatch") return false;
      if (filter === "Missing" && r.status !== "Missing in Ledger" && r.status !== "Missing in BSP") return false;
      if (filter === "Manual Review" && r.status !== "Manual Review") return false;
      if (!q) return true;
      return [r.bspTicketNo, r.ledgerTicketNo, r.invoiceNumber, r.poNumber, r.passenger, r.customer]
        .filter(Boolean)
        .some((v) => String(v).replace(/\s+/g, "").toLowerCase().includes(q));
    });
  }, [rows, filter, search]);

  const billingLine = statement
    ? `Billing Period: ${statement.billingPeriod ?? "not detected"}${
        statement.periodFrom || statement.periodTo
          ? ` (${statement.periodFrom ?? "?"} to ${statement.periodTo ?? "?"})`
          : ""
      }`
    : "No BSP statement uploaded yet";

  return (
    <div className="p-8 space-y-5">
      {/* Upload + billing period header */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">
              BSP Statement Check
            </p>
            <p className="text-[17px] font-semibold text-gray-900 mt-1.5">{billingLine}</p>
            <p className="text-[11px] text-gray-400 mt-1">
              {statement
                ? `${statement.fileName} · ${statement.recordCount} BSP records extracted${
                    statement.lowConfidenceCount > 0
                      ? ` · ${statement.lowConfidenceCount} flagged for manual review`
                      : ""
                  }`
                : "Upload an IATA BSP statement PDF to reconcile it against the Master Sales Ledger. Nothing in the statement or the ledger is modified."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {statements.length > 0 && (
              <select
                value={activeId ?? ""}
                onChange={(e) => setStatementId(Number(e.target.value))}
                className="border border-gray-200 rounded-lg px-3 py-2 text-xs text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                {statements.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.billingPeriod ?? s.fileName} · {s.recordCount} records
                  </option>
                ))}
              </select>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) upload.mutate(file);
                e.target.value = "";
              }}
            />
            <GradientButton
              onClick={() => fileRef.current?.click()}
              disabled={upload.isPending}
              className="!py-2 !text-[13px]"
            >
              <span className="flex items-center gap-1.5">
                {upload.isPending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Upload size={14} />
                )}
                {upload.isPending ? "Extracting…" : "Upload BSP Statement PDF"}
              </span>
            </GradientButton>
            {activeId != null && (
              <>
                <a
                  href={`/api/bsp-check/statements/${activeId}/reconciliation/pdf`}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
                >
                  <FileText size={13} className="text-red-500" /> PDF
                </a>
                <a
                  href={`/api/bsp-check/statements/${activeId}/reconciliation/excel`}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
                >
                  <FileSpreadsheet size={13} className="text-emerald-600" /> Excel
                </a>
                <button
                  onClick={() => {
                    if (confirm("Remove this uploaded BSP statement? Master Ledger records are not affected."))
                      removeStatement.mutate(activeId);
                  }}
                  title="Remove uploaded statement"
                  className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 border border-gray-200"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        </div>
        {uploadError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
            <AlertTriangle size={13} className="text-red-600 mt-0.5" />
            <p className="text-[12px] text-red-700">{uploadError}</p>
          </div>
        )}
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-4 gap-4">
        <StatCard
          label="Total BSP Records"
          value={String(summary.totalBspRecords)}
          sub={`${summary.matched} matched · ${summary.manualReview} manual review`}
          icon={<Scale size={15} className="text-blue-600" />}
          accent="bg-blue-50"
        />
        <StatCard
          label="Matched Records"
          value={String(summary.matched)}
          sub="Ticket no. and amount agree"
          icon={<CheckCircle2 size={15} className="text-emerald-600" />}
          accent="bg-emerald-50"
        />
        <StatCard
          label="Amount Mismatches"
          value={String(summary.amountMismatch)}
          sub="Same ticket, different amount"
          icon={<AlertTriangle size={15} className="text-red-600" />}
          accent="bg-red-50"
        />
        <StatCard
          label="Missing Records"
          value={`${summary.missingInLedger} / ${summary.missingInBsp}`}
          sub="Missing in Ledger / Missing in BSP"
          icon={<CircleSlash size={15} className="text-violet-600" />}
          accent="bg-violet-50"
        />
      </div>

      <div className="grid grid-cols-4 gap-4">
        <StatCard
          label="Manual Review"
          value={String(summary.manualReview)}
          sub="PDF text could not be trusted"
          icon={<AlertTriangle size={15} className="text-amber-600" />}
          accent="bg-amber-50"
        />
        <StatCard
          label="BSP Total Balance Payable"
          value={money(summary.bspTotalBalancePayable)}
          sub="Extracted from the statement PDF"
          icon={<Wallet size={15} className="text-blue-600" />}
          accent="bg-blue-50"
        />
        <StatCard
          label="Master Ledger Total"
          value={money(summary.ledgerTotal)}
          sub="Ticket totals for matched tickets"
          icon={<Wallet size={15} className="text-violet-600" />}
          accent="bg-violet-50"
        />
        <StatCard
          label="Total Difference"
          value={money(summary.totalDifference)}
          sub="BSP statement − Master Ledger"
          icon={
            <Scale
              size={15}
              className={Math.abs(summary.totalDifference) > 0.005 ? "text-red-600" : "text-emerald-600"}
            />
          }
          accent={Math.abs(summary.totalDifference) > 0.005 ? "bg-red-50" : "bg-emerald-50"}
        />
      </div>

      {/* Filters + search */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-1 rounded-xl bg-gray-50 border border-gray-200 p-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                filter === f
                  ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket number, invoice, passenger…"
            className="w-full border border-gray-200 rounded-lg pl-7 pr-7 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <p className="text-[11px] text-gray-400">
          {filtered.length} of {rows.length} reconciliation rows
        </p>
      </div>

      {/* Reconciliation table */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-900 text-white">
                {[
                  "Issue Date",
                  "BSP Ticket No.",
                  "Master Ledger Ticket No.",
                  "Master Ledger Total",
                  "BSP Balance Payable",
                  "Difference",
                  "Review Status",
                  "PO Number",
                  "Customer",
                  "Invoice #",
                  "Payment Status Check",
                  "Action",
                ].map((h, i) => (
                  <th
                    key={h}
                    className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.09em] whitespace-nowrap ${
                      ["Master Ledger Total", "BSP Balance Payable", "Difference"].includes(h)
                        ? "text-right"
                        : "text-left"
                    } ${i === 11 ? "sticky right-0 bg-gray-900 text-center" : ""}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {reconQuery.isLoading && activeId != null ? (
                <tr>
                  <td colSpan={12} className="px-4 py-16 text-center text-sm text-gray-400">
                    Reconciling BSP statement against the Master Ledger…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-16 text-center">
                    <Upload size={26} className="mx-auto text-gray-300 mb-3" />
                    <p className="text-sm text-gray-500 font-medium">
                      {activeId == null ? "No BSP statement uploaded yet" : "No records match this filter"}
                    </p>
                    <p className="text-[12px] text-gray-400 mt-1">
                      {activeId == null
                        ? "Upload the IATA BSP statement PDF to start the check."
                        : "Switch the filter or clear the ticket-number search."}
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-blue-50/30 group">
                    <td className="px-4 py-3 text-[12px] text-gray-600 font-mono whitespace-nowrap">
                      {r.issueDate ? fmtDateShort(r.issueDate) : "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-mono font-semibold text-gray-900 whitespace-nowrap">
                      {r.bspTicketNo}
                      {r.trnc && <span className="ml-2 text-[10px] text-gray-400 font-sans">{r.trnc}</span>}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-mono text-gray-700 whitespace-nowrap">
                      {r.ledgerTicketNo}
                      {r.passenger && <p className="text-[10px] text-gray-400 font-sans">{r.passenger}</p>}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-900 font-semibold text-right tabular-nums whitespace-nowrap">
                      {money(r.ledgerTotal)}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-900 font-semibold text-right tabular-nums whitespace-nowrap">
                      {money(r.bspBalancePayable)}
                    </td>
                    <td
                      className={`px-4 py-3 text-[12px] font-semibold text-right tabular-nums whitespace-nowrap ${
                        Math.abs(r.difference) > 0.005 ? "text-red-600" : "text-emerald-600"
                      }`}
                    >
                      {money(r.difference)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-1 rounded-md border ${
                          reviewStatus(r.status).className
                        }`}
                      >
                        {reviewStatus(r.status).label}
                      </span>
                      {r.manualVerified && (
                        <p className="mt-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-blue-700">
                          <ShieldCheck size={10} /> Manually Verified
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-mono text-gray-700 whitespace-nowrap">
                      {r.poNumber ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-700 whitespace-nowrap">
                      {r.customer ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-mono text-gray-700 whitespace-nowrap">
                      {r.invoiceNumber ?? "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.paymentStatus ? (
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-1 rounded-md border ${paymentStatusColor(
                            r.paymentStatus
                          )}`}
                        >
                          {r.paymentStatus}
                        </span>
                      ) : (
                        <span className="text-[12px] text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 sticky right-0 bg-white group-hover:bg-blue-50/30 border-l border-gray-100">
                      <div className="flex items-center gap-1 justify-center">
                        <button
                          onClick={() => setReview(r)}
                          className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                        >
                          Review
                        </button>
                        {r.status !== "Matched" || r.manualVerified ? (
                          <button
                            onClick={() => setManual(r)}
                            className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100 whitespace-nowrap"
                          >
                            Manual Check
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr className="bg-gray-50 border-t-2 border-gray-200">
                  <td
                    colSpan={3}
                    className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.09em] text-gray-500"
                  >
                    Totals — {filtered.length} records
                  </td>
                  <td className="px-4 py-3 text-[12px] font-semibold text-gray-900 text-right tabular-nums">
                    {money(filtered.reduce((s, r) => s + r.ledgerTotal, 0))}
                  </td>
                  <td className="px-4 py-3 text-[12px] font-semibold text-gray-900 text-right tabular-nums">
                    {money(filtered.reduce((s, r) => s + r.bspBalancePayable, 0))}
                  </td>
                  <td className="px-4 py-3 text-[12px] font-semibold text-red-600 text-right tabular-nums">
                    {money(filtered.reduce((s, r) => s + r.difference, 0))}
                  </td>
                  <td colSpan={6} className="sticky right-0 bg-gray-50 border-l border-gray-200" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Review — matched Master Ledger transaction and supporting details */}
      {review && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-gray-900/30 backdrop-blur-sm p-6">
          <div className="w-full max-w-lg bg-white border border-gray-200 rounded-2xl p-6 max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">
                  Master Ledger Transaction
                </p>
                <p className="text-[16px] font-semibold text-gray-900 mt-1 font-mono">
                  {review.ledgerTicketNo !== "—" ? review.ledgerTicketNo : review.bspTicketNo}
                </p>
              </div>
              <button
                onClick={() => setReview(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-50"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <span
                className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-1 rounded-md border ${
                  reviewStatus(review.status).className
                }`}
              >
                {reviewStatus(review.status).label}
              </span>
              {review.manualVerified && (
                <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700">
                  <ShieldCheck size={11} /> Manually Verified
                </span>
              )}
            </div>

            <div className="mt-4 space-y-2 text-[12px]">
              {[
                ["BSP ticket no.", review.bspTicketNo],
                ["BSP issue date", review.bspIssueDate ? fmtDateShort(review.bspIssueDate) : "—"],
                ["Master Ledger ticket no.", review.ledgerTicketNo],
                ["Issue date", review.issueDate ? fmtDateShort(review.issueDate) : "—"],
                ["PO number", review.poNumber ?? "—"],
                ["Customer", review.customer ?? "—"],
                ["Passenger", review.passenger ?? "—"],
                ["Invoice #", review.invoiceNumber ?? "—"],
                ["Payment status", review.paymentStatus ?? "—"],
                ["BSP status", review.bspStatus ?? "—"],
              ].map(([label, value]) => (
                <div key={label as string} className="flex justify-between gap-4">
                  <span className="text-gray-500">{label}</span>
                  <span className="font-semibold text-gray-900 text-right">{value}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-gray-100 pt-2">
                <span className="text-gray-500">BSP balance payable</span>
                <span className="font-semibold text-gray-900 tabular-nums">
                  {money(review.bspBalancePayable)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Master Ledger total</span>
                <span className="font-semibold text-gray-900 tabular-nums">{money(review.ledgerTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Difference</span>
                <span
                  className={`font-semibold tabular-nums ${
                    Math.abs(review.difference) > 0.005 ? "text-red-600" : "text-emerald-600"
                  }`}
                >
                  {money(review.difference)}
                </span>
              </div>
            </div>

            {review.manualDecision && (
              <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-blue-700">
                  Manual review record
                </p>
                <p className="text-[12px] text-gray-700">
                  Automatic result: <span className="font-semibold">{review.autoStatus}</span>
                </p>
                <p className="text-[12px] text-gray-700">
                  Reviewed by <span className="font-semibold">{review.reviewer || "—"}</span>
                  {review.reviewedAt ? ` · ${new Date(review.reviewedAt).toLocaleString()}` : ""}
                </p>
                {review.linkedTicketNo && (
                  <p className="text-[12px] text-gray-700 font-mono">Linked to {review.linkedTicketNo}</p>
                )}
                {review.reviewNotes && <p className="text-[12px] text-gray-600">{review.reviewNotes}</p>}
              </div>
            )}

            {review.parseNote && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                <AlertTriangle size={13} className="text-amber-600 mt-0.5" />
                <p className="text-[12px] text-amber-800">{review.parseNote}</p>
              </div>
            )}

            <div className="mt-5 flex items-center justify-between gap-2">
              {review.invoiceId != null ? (
                <Link
                  to={`/invoices/${review.invoiceId}`}
                  className="text-[12px] font-semibold text-blue-700 hover:underline"
                >
                  View Ledger Entry
                </Link>
              ) : review.poId != null ? (
                <Link
                  to={`/purchase-orders/${review.poId}/edit`}
                  className="text-[12px] font-semibold text-blue-700 hover:underline"
                >
                  View Ledger Entry
                </Link>
              ) : (
                <span className="text-[11px] text-gray-400">No linked Master Ledger record</span>
              )}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setManual(review);
                    setReview(null);
                  }}
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] font-semibold text-amber-700 hover:bg-amber-100"
                >
                  Manual Check
                </button>
                <button
                  onClick={() => setReview(null)}
                  className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] font-medium text-gray-600 hover:bg-gray-50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {manual && activeId != null && (
        <ManualCheckModal row={manual} statementId={activeId} onClose={() => setManual(null)} />
      )}
    </div>
  );
}

/**
 * MANUAL CHECK — reviewer-driven decision for a Mismatch, unmatched or
 * uncertain BSP line. The automatic result is kept and shown alongside the
 * manual decision; reviewer, notes and timestamp are stored with it.
 */
function ManualCheckModal({
  row,
  statementId,
  onClose,
}: {
  row: BspCheckRow;
  statementId: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<LedgerCandidate | null>(null);
  const [notes, setNotes] = useState(row.reviewNotes ?? "");
  const [reviewer, setReviewer] = useState(
    row.reviewer ?? (typeof window !== "undefined" ? localStorage.getItem("bsp-reviewer") ?? "" : "")
  );
  const [error, setError] = useState<string | null>(null);

  const candidatesQuery = useQuery({
    queryKey: ["bsp-ledger-candidates", row.bspTicketNo, search],
    queryFn: async () =>
      (
        await fetch(
          `/api/bsp-check/ledger-candidates?ticket=${encodeURIComponent(
            row.bspTicketNo
          )}&q=${encodeURIComponent(search.trim())}`
        )
      ).json(),
  });
  const candidates: LedgerCandidate[] = candidatesQuery.data?.candidates ?? [];

  const chosen =
    selected ??
    (row.ledgerTicketNo !== "—"
      ? {
          ticketNo: row.ledgerTicketNo,
          issueDate: row.issueDate,
          ledgerTotal: row.ledgerTotal,
          poNumber: row.poNumber,
          invoiceNumber: row.invoiceNumber,
          customer: row.customer,
          passenger: row.passenger,
          paymentStatus: row.paymentStatus,
          invoiceId: row.invoiceId,
          poId: row.poId,
        }
      : null);
  const difference = chosen ? Math.round((row.bspBalancePayable - chosen.ledgerTotal) * 100) / 100 : 0;

  const save = useMutation({
    mutationFn: async (decision: "match" | "mismatch" | "linked" | "pending") => {
      const res = await fetch(`/api/bsp-check/statements/${statementId}/manual-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rowKey: row.id,
          bspTicketNo: row.bspTicketNo,
          decision,
          linkedTicketNo: decision === "linked" ? chosen?.ticketNo ?? null : row.linkedTicketNo,
          reviewer,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Could not save this review");
      return data;
    },
    onSuccess: () => {
      if (reviewer) localStorage.setItem("bsp-reviewer", reviewer);
      queryClient.invalidateQueries({ queryKey: ["bsp-check-reconciliation"] });
      onClose();
    },
    onError: (e: any) => setError(e?.message ?? "Could not save this review"),
  });

  const clear = useMutation({
    mutationFn: async () => {
      const res = await fetch(
        `/api/bsp-check/statements/${statementId}/manual-review?rowKey=${encodeURIComponent(row.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Could not clear this review");
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bsp-check-reconciliation"] });
      onClose();
    },
  });

  const busy = save.isPending || clear.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 backdrop-blur-sm p-6">
      <div className="w-full max-w-3xl bg-white border border-gray-200 rounded-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">Manual Check</p>
            <p className="text-[16px] font-semibold text-gray-900 mt-1 font-mono">{row.bspTicketNo}</p>
            <p className="text-[11px] text-gray-400 mt-1">
              Automatic result: <span className="font-semibold text-gray-600">{row.autoStatus}</span> · the
              automatic result is kept on record
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-50"
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {[
            ["BSP Ticket No.", row.bspTicketNo],
            ["BSP Issue Date", row.bspIssueDate ? fmtDateShort(row.bspIssueDate) : "—"],
            ["BSP Balance Payable", money(row.bspBalancePayable)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-gray-200 bg-gray-50/60 px-3 py-2.5">
              <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-gray-400">{label}</p>
              <p className="text-[13px] font-semibold text-gray-900 mt-1 tabular-nums">{value}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-5">
          {/* Suggested Master Ledger matches */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">
              Suggested Master Ledger Matches
            </p>
            <div className="relative mt-2">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ticket no., passenger/customer, PO or invoice…"
                className="w-full border border-gray-200 rounded-lg pl-7 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div className="mt-2 border border-gray-200 rounded-xl divide-y divide-gray-100 max-h-64 overflow-y-auto">
              {candidatesQuery.isLoading ? (
                <p className="px-3 py-6 text-center text-[12px] text-gray-400">Searching the Master Ledger…</p>
              ) : candidates.length === 0 ? (
                <p className="px-3 py-6 text-center text-[12px] text-gray-400">
                  No Master Ledger record found for this search.
                </p>
              ) : (
                candidates.map((cand) => {
                  const active = chosen?.ticketNo === cand.ticketNo;
                  return (
                    <button
                      key={`${cand.ticketNo}-${cand.invoiceId ?? 0}`}
                      onClick={() => setSelected(cand)}
                      className={`w-full text-left px-3 py-2 hover:bg-blue-50/40 ${
                        active ? "bg-blue-50/70" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[12px] font-mono font-semibold text-gray-900">
                          {cand.ticketNo}
                        </span>
                        <span className="text-[12px] font-semibold text-gray-900 tabular-nums">
                          {money(cand.ledgerTotal)}
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-500 mt-0.5">
                        {[
                          cand.issueDate ? fmtDateShort(cand.issueDate) : null,
                          cand.passenger,
                          cand.customer,
                          cand.poNumber,
                          cand.invoiceNumber,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Selected record + review trail */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">
              Selected Master Ledger Record
            </p>
            <div className="mt-2 rounded-xl border border-gray-200 p-3 space-y-1.5 text-[12px]">
              {[
                ["Ticket no.", chosen?.ticketNo ?? "—"],
                ["Master Ledger total", chosen ? money(chosen.ledgerTotal) : "—"],
                ["Calculated difference", chosen ? money(difference) : "—"],
                ["PO number", chosen?.poNumber ?? "—"],
                ["Customer", chosen?.customer ?? "—"],
                ["Invoice number", chosen?.invoiceNumber ?? "—"],
                ["Payment status", chosen?.paymentStatus ?? "—"],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <span className="text-gray-500">{label}</span>
                  <span
                    className={`font-semibold text-right ${
                      label === "Calculated difference" && chosen
                        ? Math.abs(difference) > 0.005
                          ? "text-red-600"
                          : "text-emerald-600"
                        : "text-gray-900"
                    }`}
                  >
                    {value}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-2">
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">
                  Review notes
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Why this decision was taken…"
                  className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">
                  Reviewed by
                </label>
                <input
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                  placeholder="Reviewer name"
                  className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <p className="text-[11px] text-gray-400">
                Review date and time:{" "}
                {row.reviewedAt ? new Date(row.reviewedAt).toLocaleString() : new Date().toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
            <AlertTriangle size={13} className="text-red-600 mt-0.5" />
            <p className="text-[12px] text-red-700">{error}</p>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {row.manualDecision && (
              <button
                onClick={() => clear.mutate()}
                disabled={busy}
                className="text-[11px] font-medium text-gray-500 hover:text-red-600 hover:underline"
              >
                Remove manual decision
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={onClose}
              disabled={busy}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-medium text-gray-600 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              onClick={() => save.mutate("pending")}
              disabled={busy}
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-700 hover:bg-amber-100"
            >
              Keep for Manual Review
            </button>
            <button
              onClick={() => {
                if (!chosen) {
                  setError("Select a Master Ledger record first.");
                  return;
                }
                save.mutate("linked");
              }}
              disabled={busy}
              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12px] font-semibold text-blue-700 hover:bg-blue-100"
            >
              Link Master Ledger Record
            </button>
            <button
              onClick={() => save.mutate("mismatch")}
              disabled={busy}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700 hover:bg-red-100"
            >
              Confirm as Mismatch
            </button>
            <GradientButton onClick={() => save.mutate("match")} disabled={busy} className="!py-2 !text-[12px]">
              <span className="flex items-center gap-1.5">
                {busy ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />} Confirm as
                Match
              </span>
            </GradientButton>
          </div>
        </div>
      </div>
    </div>
  );
}
