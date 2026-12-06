/**
 * CHEQUES REGISTRY (PDC)
 * ---------------------------------------------------------------------------
 * Post-dated cheque control book for both money directions:
 *   Receivable (Inflow) — cheques customers hand us
 *   Payable   (Outflow) — cheques we write to suppliers / agents
 *
 * Clearing a receivable cheque that carries an invoice number automatically
 * posts the invoice payment; reversing the status pulls it back out again.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  X,
  Trash2,
  Pencil,
  Printer,
  Download,
  BellRing,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  AlertTriangle,
  CheckCircle2,
  Ban,
  Clock,
  Send,
  Paperclip,
  UploadCloud,
  FileText,
} from "lucide-react";
import { fmtDateShort, fmtMoney, fmtNumber } from "../../lib/format";
import { BANK_OPTIONS } from "../../types/banks";
import { SearchableSelect, type SearchableOption } from "../po/searchable-select";

export const CHEQUE_STATUSES = ["Pending", "Presented", "Cleared", "Bounced", "Cancelled"] as const;
export const FLOW_TYPES = ["Receivable", "Payable"] as const;
export const ALERT_WINDOWS = [1, 3, 5, 7, 14, 30] as const;

export type ChequeRow = {
  id: number;
  chequeRef: string;
  flowType: string;
  counterpartyType: string;
  counterpartyId: number | null;
  counterpartyName: string;
  chequeLeafNumber: string;
  issuingBank: string;
  bankBranch: string | null;
  amount: number;
  issueDate: string;
  chequeDate: string;
  alertWindowDays: number;
  invoiceId: number | null;
  invoiceNumber: string | null;
  memo: string | null;
  remark: string | null;
  status: string;
  clearedOn: string | null;
  bouncedOn: string | null;
  bounceReason: string | null;
  linkedPaymentId: number | null;
  daysToClearing: number;
  alertActive: boolean;
  overdue: boolean;
  open: boolean;
  ageLabel: string;
};

type Counterparty = {
  type: string;
  id: number;
  name: string;
  code: string | null;
  hint: string | null;
};

type HubFeed = {
  counterparties: Counterparty[];
  invoices: {
    id: number;
    invoiceNumber: string;
    customerId: number | null;
    customerName: string;
    invoiceTotal: number;
    balanceDue: number;
    issueDate: string;
    status: string;
  }[];
  banks: string[];
};

const today = () => new Date().toISOString().slice(0, 10);

function statusBadge(status: string) {
  switch (status) {
    case "Cleared":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Presented":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Bounced":
      return "bg-red-50 text-red-700 border-red-200";
    case "Cancelled":
      return "bg-gray-100 text-gray-500 border-gray-200";
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

function StatusIcon({ status }: { status: string }) {
  if (status === "Cleared") return <CheckCircle2 size={11} />;
  if (status === "Presented") return <Send size={11} />;
  if (status === "Bounced") return <AlertTriangle size={11} />;
  if (status === "Cancelled") return <Ban size={11} />;
  return <Clock size={11} />;
}

const emptyForm = () => ({
  flowType: "Receivable",
  counterpartyType: "Customer",
  counterpartyId: null as number | null,
  counterpartyName: "",
  chequeLeafNumber: "",
  issuingBank: "",
  bankBranch: "",
  amount: "",
  issueDate: today(),
  chequeDate: today(),
  alertWindowDays: 3,
  invoiceId: null as number | null,
  invoiceNumber: "",
  memo: "",
  remark: "",
  status: "Pending",
});

type FormState = ReturnType<typeof emptyForm>;

export function ChequeRegistryTab({ focusChequeId }: { focusChequeId?: number | null } = {}) {
  const qc = useQueryClient();
  const [filters, setFilters] = useState({ search: "", flowType: "", status: "" });
  const [dueOnly, setDueOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ChequeRow | null>(null);

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v));
    if (dueOnly) p.set("dueOnly", "1");
    return p.toString();
  }, [filters, dueOnly]);

  const chequesQuery = useQuery({
    queryKey: ["cheques", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/cheques${queryString ? `?${queryString}` : ""}`);
      return res.json() as Promise<{ cheques: ChequeRow[]; summary: any }>;
    },
  });

  const hubQuery = useQuery({
    queryKey: ["cheque-hub"],
    queryFn: async () => {
      const res = await fetch("/api/cheques/counterparties");
      return res.json() as Promise<HubFeed>;
    },
  });

  // Deep link from the dashboard Cheque Due Date Alert: /receipts?tab=cheques&cheque=<id>
  useEffect(() => {
    if (!focusChequeId) return;
    const row = (chequesQuery.data?.cheques ?? []).find((c) => c.id === focusChequeId);
    if (row) {
      setEditing(row);
      setModalOpen(true);
    }
  }, [focusChequeId, chequesQuery.data]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["cheques"] });
    qc.invalidateQueries({ queryKey: ["invoices"] });
    qc.invalidateQueries({ queryKey: ["receipts"] });
  };

  const saveCheque = useMutation({
    mutationFn: async ({ id, body }: { id: number | null; body: any }) => {
      const res = await fetch(id ? `/api/cheques/${id}` : "/api/cheques", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to save cheque");
      return data;
    },
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
      setEditing(null);
    },
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status, reason }: { id: number; status: string; reason?: string }) => {
      const res = await fetch(`/api/cheques/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason, date: today() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to update status");
      return data;
    },
    onSuccess: invalidate,
  });

  const deleteCheque = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/cheques/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete cheque");
      return res.json();
    },
    onSuccess: invalidate,
  });

  const rows = chequesQuery.data?.cheques ?? [];
  const summary = chequesQuery.data?.summary ?? {
    count: 0,
    receivableOpen: 0,
    payableOpen: 0,
    clearedTotal: 0,
    bouncedTotal: 0,
    dueSoon: 0,
    overdue: 0,
    netPosition: 0,
  };

  const printCheque = (id: number) => {
    const win = window.open(`/api/cheques/${id}/pdf`, "_blank");
    if (win)
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          /* viewer handles it */
        }
      }, 1400);
  };

  return (
    <>
      {/* Registry summary */}
      <div className="grid grid-cols-4 gap-3 px-5 py-4 border-b border-gray-100">
        <MiniCard
          icon={ArrowDownLeft}
          label="Receivable Cheques Open"
          value={fmtMoney(summary.receivableOpen)}
          accent="text-emerald-600"
        />
        <MiniCard
          icon={ArrowUpRight}
          label="Payable Cheques Open"
          value={fmtMoney(summary.payableOpen)}
          accent="text-red-600"
        />
        <MiniCard
          icon={BellRing}
          label="Due Within Alert Window"
          value={`${summary.dueSoon} cheque${summary.dueSoon === 1 ? "" : "s"}`}
          accent="text-blue-600"
        />
        <MiniCard
          icon={AlertTriangle}
          label="Overdue / Not Cleared"
          value={`${summary.overdue} cheque${summary.overdue === 1 ? "" : "s"}`}
          accent={summary.overdue > 0 ? "text-red-600" : undefined}
        />
      </div>

      {/* Filters */}
      <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">Search</span>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-2.5 text-gray-400" />
            <input
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="Search by Cheque Leaves, Bank Name, Drawer, Recipient..."
              className="border border-gray-200 rounded-lg pl-8 pr-2 py-2 text-xs w-80"
            />
          </div>
        </label>
        <label className="block">
          <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">Flow Type</span>
          <select
            value={filters.flowType}
            onChange={(e) => setFilters({ ...filters, flowType: e.target.value })}
            className="border border-gray-200 rounded-lg px-2 py-2 text-xs"
          >
            <option value="">All Types</option>
            <option value="Receivable">Receivable (Inflow)</option>
            <option value="Payable">Payable (Outflow)</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">Status</span>
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            className="border border-gray-200 rounded-lg px-2 py-2 text-xs"
          >
            <option value="">All Statuses</option>
            {CHEQUE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <button
          onClick={() => setDueOnly((v) => !v)}
          className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border ${
            dueOnly
              ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white border-transparent"
              : "border-gray-200 text-gray-600 hover:bg-gray-50"
          }`}
        >
          <BellRing size={12} /> Show Due Cheques Only
        </button>
        <button
          onClick={() => {
            setFilters({ search: "", flowType: "", status: "" });
            setDueOnly(false);
          }}
          className="flex items-center gap-1 border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs px-3 py-2 rounded-lg"
        >
          <X size={12} /> Clear
        </button>

        <button
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="ml-auto flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-xs font-medium px-3.5 py-2 rounded-lg"
        >
          <Plus size={14} /> Register Cheque
        </button>
      </div>

      {saveCheque.isError && (
        <div className="mx-5 mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {(saveCheque.error as Error).message}
        </div>
      )}

      {/* Table */}
      {chequesQuery.isLoading ? (
        <div className="p-10 text-center text-sm text-gray-400">Loading...</div>
      ) : rows.length === 0 ? (
        <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-2">
          <Landmark size={26} className="text-gray-300" />
          No cheques in the registry yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50/60">
                <th className="font-medium px-4 py-2.5">#</th>
                <th className="font-medium px-4 py-2.5">Cheque Details</th>
                <th className="font-medium px-4 py-2.5">Counterparty Name</th>
                <th className="font-medium px-4 py-2.5">Flow - Type</th>
                <th className="font-medium px-4 py-2.5">Issue / Due Dates</th>
                <th className="font-medium px-4 py-2.5">Days to Clearing</th>
                <th className="font-medium px-4 py-2.5">Invoice Number</th>
                <th className="font-medium px-4 py-2.5 text-right">Amount</th>
                <th className="font-medium px-4 py-2.5">Status</th>
                <th className="font-medium px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const inflow = r.flowType === "Receivable";
                return (
                  <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50 align-top">
                    <td className="px-4 py-3 text-xs text-gray-400 tabular-nums">{i + 1}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-gray-900">{r.chequeLeafNumber}</div>
                      <div className="text-[10px] text-gray-500">{r.issuingBank}</div>
                      <div className="text-[10px] text-gray-400">
                        {r.chequeRef}
                        {r.bankBranch ? ` · ${r.bankBranch}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-gray-900">{r.counterpartyName}</div>
                      <div className="text-[10px] text-gray-400">{r.counterpartyType}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded-md border ${
                          inflow
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-red-50 text-red-700 border-red-200"
                        }`}
                      >
                        {inflow ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
                        {inflow ? "Receivable (Inflow)" : "Payable (Outflow)"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs text-gray-700 tabular-nums">{fmtDateShort(r.issueDate)}</div>
                      <div className="text-[10px] text-gray-400 tabular-nums">
                        Due {fmtDateShort(r.chequeDate)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div
                        className={`text-xs font-semibold tabular-nums ${
                          !r.open ? "text-gray-400" : r.overdue ? "text-red-600" : r.alertActive ? "text-amber-600" : "text-gray-700"
                        }`}
                      >
                        {r.open ? `${r.daysToClearing} d` : "—"}
                      </div>
                      <div className="text-[10px] text-gray-400">{r.ageLabel}</div>
                      {r.open && r.alertActive && (
                        <div className="text-[10px] text-blue-600 flex items-center gap-1 mt-0.5">
                          <BellRing size={9} /> alert {r.alertWindowDays}d
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-700">{r.invoiceNumber || "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          inflow ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {fmtNumber(r.amount)}
                      </span>
                      {r.linkedPaymentId && (
                        <div className="text-[10px] text-blue-600">set off</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded-md border ${statusBadge(
                          r.status
                        )}`}
                      >
                        <StatusIcon status={r.status} /> {r.status}
                      </span>
                      {r.bounceReason && (
                        <div className="text-[10px] text-red-500 mt-0.5 max-w-[130px]">{r.bounceReason}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <select
                          value={r.status}
                          onChange={(e) => {
                            const status = e.target.value;
                            if (status === "Bounced") {
                              const reason = prompt("Reason the cheque was returned:") ?? "";
                              setStatus.mutate({ id: r.id, status, reason });
                            } else {
                              setStatus.mutate({ id: r.id, status });
                            }
                          }}
                          className="border border-gray-200 rounded-md px-1.5 py-1 text-[10px] text-gray-600"
                          title="Change cheque status"
                        >
                          {CHEQUE_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <a
                          href={`/api/cheques/${r.id}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 text-gray-400 hover:text-blue-600 rounded-md hover:bg-blue-50"
                          title={inflow ? "Cheque Received PDF" : "Cheque Issued PDF"}
                        >
                          <Download size={13} />
                        </a>
                        <button
                          onClick={() => printCheque(r.id)}
                          className="p-1.5 text-gray-400 hover:text-blue-600 rounded-md hover:bg-blue-50"
                          title="Print acknowledgment"
                        >
                          <Printer size={13} />
                        </button>
                        <button
                          onClick={() => {
                            setEditing(r);
                            setModalOpen(true);
                          }}
                          className="p-1.5 text-gray-400 hover:text-violet-600 rounded-md hover:bg-violet-50"
                          title="Edit cheque"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                r.linkedPaymentId
                                  ? "Delete this cheque? The invoice set-off it created will be reversed."
                                  : "Delete this cheque from the registry?"
                              )
                            )
                              deleteCheque.mutate(r.id);
                          }}
                          className="p-1.5 text-gray-400 hover:text-red-600 rounded-md hover:bg-red-50"
                          title="Delete cheque"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <ChequeFormModal
          cheque={editing}
          hub={hubQuery.data}
          saving={saveCheque.isPending}
          error={saveCheque.isError ? (saveCheque.error as Error).message : null}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
            saveCheque.reset();
          }}
          onSave={(body) => saveCheque.mutate({ id: editing?.id ?? null, body })}
        />
      )}
    </>
  );
}

function MiniCard({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: any;
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="border border-gray-200 rounded-xl p-3.5 bg-white">
      <div className="flex items-center gap-1.5 text-gray-400 mb-1.5">
        <Icon size={13} />
        <span className="text-[9px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-sm font-semibold text-gray-900 ${accent ?? ""}`}>{value}</div>
    </div>
  );
}

function ChequeFormModal({
  cheque,
  hub,
  saving,
  error,
  onClose,
  onSave,
}: {
  cheque: ChequeRow | null;
  hub: HubFeed | undefined;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (body: any) => void;
}) {
  const [form, setForm] = useState<FormState>(() =>
    cheque
      ? {
          flowType: cheque.flowType,
          counterpartyType: cheque.counterpartyType,
          counterpartyId: cheque.counterpartyId,
          counterpartyName: cheque.counterpartyName,
          chequeLeafNumber: cheque.chequeLeafNumber,
          issuingBank: cheque.issuingBank,
          bankBranch: cheque.bankBranch ?? "",
          amount: String(cheque.amount),
          issueDate: cheque.issueDate,
          chequeDate: cheque.chequeDate,
          alertWindowDays: cheque.alertWindowDays,
          invoiceId: cheque.invoiceId,
          invoiceNumber: cheque.invoiceNumber ?? "",
          memo: cheque.memo ?? "",
          remark: cheque.remark ?? "",
          status: cheque.status,
        }
      : emptyForm()
  );
  const [nextRef, setNextRef] = useState<string>("");
  /** Files uploaded while the modal is open; persisted with the cheque on save. */
  const [docs, setDocs] = useState<StagedDoc[]>([]);

  useEffect(() => {
    if (cheque) return;
    fetch("/api/cheques/next-ref")
      .then((r) => r.json())
      .then((d) => setNextRef(d.chequeRef))
      .catch(() => setNextRef(""));
  }, [cheque]);

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const counterpartyOptions: SearchableOption[] = useMemo(
    () =>
      (hub?.counterparties ?? []).map((c) => ({
        value: `${c.type}:${c.id}`,
        label: c.name,
        hint: [c.type, c.hint].filter(Boolean).join(" · "),
        keywords: `${c.code ?? ""} ${c.type}`,
      })),
    [hub]
  );

  // Receivables normally sit against a customer invoice; keep the full list available.
  const invoiceOptions: SearchableOption[] = useMemo(
    () =>
      (hub?.invoices ?? []).map((i) => ({
        value: String(i.id),
        label: i.invoiceNumber,
        hint: `${i.customerName} · Due ${i.balanceDue.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} · ${i.status}`,
        keywords: `${i.customerName} ${i.status}`,
      })),
    [hub]
  );

  const selectedCounterparty =
    form.counterpartyId != null ? `${form.counterpartyType}:${form.counterpartyId}` : "";

  const canSave =
    form.counterpartyName.trim() &&
    form.chequeLeafNumber.trim() &&
    form.issuingBank.trim() &&
    Number(form.amount) > 0 &&
    form.issueDate &&
    form.chequeDate;

  const submit = () => {
    onSave({
      ...form,
      amount: Number(form.amount || 0),
      alertWindowDays: Number(form.alertWindowDays),
      bankBranch: form.bankBranch || null,
      invoiceId: form.invoiceId,
      invoiceNumber: form.invoiceNumber || null,
      documents: docs,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/30 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-6">
      <div className="bg-white rounded-2xl border border-gray-200 w-full max-w-3xl my-6">
        <div className="flex items-start justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-base font-semibold text-gray-900">
              {cheque ? `Edit Cheque ${cheque.chequeRef}` : "Register Post-Dated Cheque"}
            </h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {cheque
                ? "Update the cheque leaf, dates or set-off link."
                : `Control number ${nextRef || "…"} will be assigned on save.`}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>
          )}

          {/* Flow type */}
          <Field label="Cheque Flow Type" required>
            <div className="flex gap-2">
              {FLOW_TYPES.map((f) => {
                const active = form.flowType === f;
                const inflow = f === "Receivable";
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() =>
                      set({ flowType: f, counterpartyType: inflow ? "Customer" : "Supplier", counterpartyId: null })
                    }
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-medium px-3 py-2.5 rounded-lg border ${
                      active
                        ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white border-transparent"
                        : "border-gray-200 text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    {inflow ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                    {inflow ? "Receivable (Inflow)" : "Payable (Outflow)"}
                  </button>
                );
              })}
            </div>
          </Field>

          {/* Counterparty */}
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Counterparty"
              required
              hint="Type any name freely, or pick from the Contact Registry & Client Hub."
            >
              <input
                value={form.counterpartyName}
                onChange={(e) => set({ counterpartyName: e.target.value, counterpartyId: null })}
                placeholder="Drawer / recipient name"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs"
              />
            </Field>
            <Field label="Pick from Contact Registry & Client Hub">
              <SearchableSelect
                value={selectedCounterparty}
                onChange={(v) => {
                  const [type, id] = v.split(":");
                  const found = (hub?.counterparties ?? []).find(
                    (c) => c.type === type && String(c.id) === id
                  );
                  if (found)
                    set({ counterpartyType: found.type, counterpartyId: found.id, counterpartyName: found.name });
                  else set({ counterpartyId: null });
                }}
                options={counterpartyOptions}
                placeholder="Customers · Suppliers · Agents"
                searchPlaceholder="Search the hub..."
                emptyText="No matching contact"
              />
            </Field>
          </div>

          {/* Cheque identity */}
          <div className="grid grid-cols-3 gap-4">
            <Field label="Cheque Leaf Number" required>
              <input
                value={form.chequeLeafNumber}
                onChange={(e) => set({ chequeLeafNumber: e.target.value })}
                placeholder="e.g. 004512"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs"
              />
            </Field>
            <Field label="Issuing Local Bank" required>
              <SearchableSelect
                value={form.issuingBank}
                onChange={(v) => set({ issuingBank: v })}
                options={BANK_OPTIONS}
                placeholder="Select a Sri Lankan bank"
                searchPlaceholder="Search banks..."
                emptyText="No matching bank"
              />
            </Field>
            <Field label="Bank Branch">
              <input
                value={form.bankBranch}
                onChange={(e) => set({ bankBranch: e.target.value })}
                placeholder="Optional"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs"
              />
            </Field>
          </div>

          {/* Money + dates — single aligned row, four equal columns */}
          <div className="grid grid-cols-4 gap-4">
            <RowField label="Cheque Amount (LKR)">
              <input
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => set({ amount: e.target.value })}
                placeholder="0.00"
                className={ROW_INPUT + " tabular-nums"}
              />
            </RowField>
            <RowField label="Issue Date">
              <input
                type="date"
                value={form.issueDate}
                onChange={(e) => set({ issueDate: e.target.value })}
                className={ROW_INPUT}
              />
            </RowField>
            <RowField label="Cheque Date (PD-Due Date)">
              <input
                type="date"
                value={form.chequeDate}
                onChange={(e) => set({ chequeDate: e.target.value })}
                className={ROW_INPUT}
              />
            </RowField>
            <RowField label="Automated Alert Window">
              <select
                value={form.alertWindowDays}
                onChange={(e) => set({ alertWindowDays: Number(e.target.value) })}
                className={ROW_INPUT + " appearance-none bg-white"}
              >
                {ALERT_WINDOWS.map((d) => (
                  <option key={d} value={d}>
                    {d} day{d === 1 ? "" : "s"} before
                  </option>
                ))}
              </select>
            </RowField>
          </div>

          {/* Invoice + status */}
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Invoice Number"
              hint={
                form.flowType === "Receivable"
                  ? "A cleared receivable cheque is set off against this invoice automatically."
                  : "Optional reference for the payable cheque."
              }
            >
              <SearchableSelect
                value={form.invoiceId ? String(form.invoiceId) : ""}
                onChange={(v) => {
                  const found = (hub?.invoices ?? []).find((i) => String(i.id) === v);
                  set({ invoiceId: found ? found.id : null, invoiceNumber: found ? found.invoiceNumber : "" });
                }}
                options={invoiceOptions}
                placeholder="Select an invoice (optional)"
                searchPlaceholder="Search invoices..."
                emptyText="No matching invoice"
              />
            </Field>
            <Field label="Cheque Status">
              <select
                value={form.status}
                onChange={(e) => set({ status: e.target.value })}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs"
              >
                {CHEQUE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Transaction Memo / Internal Reference">
            <input
              value={form.memo}
              onChange={(e) => set({ memo: e.target.value })}
              placeholder="Internal reference for the finance team"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs"
            />
          </Field>

          <Field label="Remark">
            <textarea
              value={form.remark}
              onChange={(e) => set({ remark: e.target.value })}
              rows={3}
              placeholder="Any note about this cheque"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs resize-none"
            />
          </Field>

          {/* Supporting Documents — full width */}
          <SupportingDocuments
            chequeId={cheque?.id ?? null}
            staged={docs}
            onStaged={setDocs}
          />
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100">
          <button
            onClick={onClose}
            className="border border-gray-200 hover:bg-gray-50 text-gray-600 text-sm font-medium px-4 py-2 rounded-lg"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!canSave || saving}
            className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-40 text-white text-sm font-medium px-5 py-2 rounded-lg"
          >
            {saving ? "Saving..." : cheque ? "Update Cheque" : "Register Cheque"}
          </button>
        </div>
      </div>
    </div>
  );
}

export const DOC_CATEGORIES = ["Cheque", "Deposit Slip", "Letter", "Agreement", "Other"] as const;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx";
const ALLOWED_EXT = ["pdf", "jpg", "jpeg", "png", "doc", "docx"];

type StagedDoc = {
  category: string;
  fileName: string;
  fileKey: string;
  contentType: string | null;
  fileSize: number | null;
};

type SavedDoc = {
  id: number;
  category: string;
  fileName: string;
  contentType: string | null;
  fileSize: number | null;
  uploadedAt: string;
  url: string | null;
};

const fileSizeLabel = (n: number | null | undefined) =>
  !n ? "" : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;

/**
 * Full-width Supporting Documents panel. Uploads go straight to S3 through a
 * presigned URL, so a file can be attached before the cheque row even exists —
 * staged rows are persisted together with the cheque on save.
 */
function SupportingDocuments({
  chequeId,
  staged,
  onStaged,
}: {
  chequeId: number | null;
  staged: StagedDoc[];
  onStaged: (d: StagedDoc[]) => void;
}) {
  const [category, setCategory] = useState<string>(DOC_CATEGORIES[0]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const savedQuery = useQuery({
    queryKey: ["cheque-documents", chequeId],
    enabled: chequeId != null,
    queryFn: async () => (await fetch(`/api/cheques/${chequeId}/documents`)).json() as Promise<{ documents: SavedDoc[] }>,
  });
  const saved = savedQuery.data?.documents ?? [];

  const upload = async (files: FileList | File[]) => {
    setErr(null);
    const list = Array.from(files);
    if (!list.length) return;
    setBusy(true);
    try {
      const next: StagedDoc[] = [];
      for (const file of list) {
        const ext = (file.name.split(".").pop() ?? "").toLowerCase();
        if (!ALLOWED_EXT.includes(ext)) {
          setErr(`${file.name} — only PDF, JPG, PNG, DOC and DOCX files are accepted.`);
          continue;
        }
        const contentType = file.type || "application/octet-stream";
        const presign = await fetch("/api/cheques/documents/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename: file.name, contentType }),
        });
        if (!presign.ok) throw new Error("Could not start the upload.");
        const { url, key } = await presign.json();
        const put = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": contentType } });
        if (!put.ok) throw new Error(`Upload failed for ${file.name}.`);
        next.push({ category, fileName: file.name, fileKey: key, contentType, fileSize: file.size });
      }
      if (!next.length) return;
      // An existing cheque keeps its documents server-side straight away.
      if (chequeId != null) {
        await fetch(`/api/cheques/${chequeId}/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documents: next }),
        });
        savedQuery.refetch();
      } else {
        onStaged([...staged, ...next]);
      }
    } catch (e: any) {
      setErr(e?.message ?? "Upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const removeSaved = async (id: number) => {
    await fetch(`/api/cheques/documents/${id}`, { method: "DELETE" });
    savedQuery.refetch();
  };

  const rows: { key: string; name: string; category: string; size: number | null; url: string | null; remove: () => void }[] = [
    ...saved.map((d) => ({
      key: `s${d.id}`,
      name: d.fileName,
      category: d.category,
      size: d.fileSize,
      url: d.url,
      remove: () => removeSaved(d.id),
    })),
    ...staged.map((d, i) => ({
      key: `n${i}-${d.fileKey}`,
      name: d.fileName,
      category: d.category,
      size: d.fileSize,
      url: null,
      remove: () => onStaged(staged.filter((_, x) => x !== i)),
    })),
  ];

  return (
    <div className="w-full border border-gray-200 rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50/60">
        <div className="flex items-center gap-2">
          <Paperclip size={14} className="text-gray-400" />
          <div>
            <div className="text-xs font-semibold text-gray-900">Supporting Documents</div>
            <div className="text-[10px] text-gray-400">Accepted file types: PDF, JPG, PNG, DOC, DOCX — Cheque</div>
          </div>
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-8 border border-gray-200 rounded-lg px-2 text-[11px] bg-white"
        >
          {DOC_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div className="p-4 space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) upload(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`w-full border-2 border-dashed rounded-xl px-6 py-8 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            dragOver ? "border-blue-500 bg-blue-50/60" : "border-gray-200 bg-white hover:border-blue-300 hover:bg-gray-50/60"
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 flex items-center justify-center">
            <UploadCloud size={17} className="text-white" />
          </div>
          <div className="text-xs font-medium text-gray-700">
            {busy ? "Uploading..." : "Drag & drop documents here, or click to browse"}
          </div>
          <div className="text-[10px] text-gray-400">Allowed: PDF · JPG · PNG · DOC · DOCX</div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) upload(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {err && <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</div>}

        {rows.length > 0 && (
          <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
            {rows.map((d) => (
              <div key={d.key} className="flex items-center gap-3 px-3 py-2">
                <FileText size={14} className="text-gray-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-gray-900 truncate">{d.name}</div>
                  <div className="text-[10px] text-gray-400">
                    {d.category}
                    {d.size ? ` · ${fileSizeLabel(d.size)}` : ""}
                    {d.url ? "" : " · pending save"}
                  </div>
                </div>
                {d.url && (
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-gray-400 hover:text-blue-600 p-1"
                    title="View"
                  >
                    <Download size={13} />
                  </a>
                )}
                <button type="button" onClick={d.remove} className="text-gray-300 hover:text-red-600 p-1" title="Remove">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const ROW_INPUT =
  "w-full h-9 min-w-0 border border-gray-200 rounded-lg px-3 text-xs leading-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400";

/** Field variant for single-row layouts: fixed single-line label so every input box aligns. */
function RowField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="h-4 mb-1.5 flex items-center text-[10px] font-medium text-gray-400 uppercase tracking-wide whitespace-nowrap overflow-hidden text-ellipsis">
        {label}
        <span className="text-red-500 ml-0.5">*</span>
      </span>
      {children}
    </label>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </span>
      {children}
      {hint && <span className="text-[10px] text-gray-400 mt-1 block">{hint}</span>}
    </label>
  );
}
