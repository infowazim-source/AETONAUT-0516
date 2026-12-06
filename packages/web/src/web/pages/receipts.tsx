import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MonthTabs, monthParams, useMonthFilter } from "../components/ui/month-tabs";
import { Layout, PageHeader } from "../components/layout";
import { fmtDateShort, fmtMoney, fmtNumber } from "../lib/format";
import { groupByDay } from "../lib/day-groups";
import { PAYMENT_METHODS } from "../types";
import { ReceiptFormModal } from "../components/receipt-form-modal";
import { AllocateCreditModal } from "../components/allocate-credit-modal";
import { ReceiptRecordModal } from "../components/receipt-record-modal";
import { ChequeRegistryTab } from "../components/receipts/cheque-registry-tab";
import {
  Plus,
  Receipt as ReceiptIcon,
  Printer,
  Download,
  FileSpreadsheet,
  Search,
  X,
  Wallet,
  Link2,
  Coins,
  Trash2,
  Pencil,
  Unlink,
  CalendarDays,
  List,
  CheckCircle2,
  Landmark,
} from "lucide-react";

export type ReceiptRow = {
  id: number;
  receiptNumber: string;
  paymentNumber: string;
  customerId: number | null;
  customerName: string;
  customerCode: string | null;
  paymentDate: string;
  paymentMethod: string;
  bank: string | null;
  referenceNumber: string | null;
  amount: number;
  receivedBy: string;
  remark: string | null;
  status: string;
  allocations: {
    id: number;
    invoiceId: number | null;
    invoiceNumber: string;
    amountApplied: number;
    allocatedOn: string;
    note: string | null;
  }[];
  allocatedAmount: number;
  unallocatedAmount: number;
};

const TABS = [
  { key: "receipts", label: "Receipts", icon: ReceiptIcon },
  { key: "setoff", label: "Invoice Set-Off", icon: Link2 },
  { key: "credit", label: "Overpayments & Credit", icon: Coins },
  { key: "cheques", label: "Cheques Registry (PDC)", icon: Landmark },
] as const;

function statusBadge(status: string) {
  switch (status) {
    case "Allocated":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Partially Allocated":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}

export default function ReceiptsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("receipts");
  const [formOpen, setFormOpen] = useState(false);
  const [allocTarget, setAllocTarget] = useState<ReceiptRow | null>(null);
  const [editTarget, setEditTarget] = useState<ReceiptRow | null>(null);
  const [dayView, setDayView] = useState(true);
  // Deep link from any clickable Receipt Number: /receipts?receipt=<id>
  const search = useSearch();
  const [, navigate] = useLocation();
  const [recordId, setRecordId] = useState<number | null>(null);
  const [focusChequeId, setFocusChequeId] = useState<number | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(search);
    const id = Number(params.get("receipt"));
    setRecordId(Number.isFinite(id) && id > 0 ? id : null);
    // Deep links may also select a tab and a cheque (dashboard due-date alert).
    const wanted = params.get("tab");
    if (wanted && TABS.some((t) => t.key === wanted)) setTab(wanted as (typeof TABS)[number]["key"]);
    const chq = Number(params.get("cheque"));
    setFocusChequeId(Number.isFinite(chq) && chq > 0 ? chq : null);
  }, [search]);
  const closeRecord = () => {
    setRecordId(null);
    if (new URLSearchParams(search).get("receipt")) navigate("/receipts", { replace: true });
  };
  const [filters, setFilters] = useState({ search: "", status: "", method: "", dateFrom: "", dateTo: "" });
  const monthFilter = useMonthFilter();

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v));
    // The month tab narrows the payment-date range the API already understands.
    const range = monthParams(monthFilter.month, filters.dateFrom, filters.dateTo);
    p.set("dateFrom", range.dateFrom);
    p.set("dateTo", range.dateTo);
    return p.toString();
  }, [filters, monthFilter.month]);

  const receiptsQuery = useQuery({
    queryKey: ["receipts", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/receipts${queryString ? `?${queryString}` : ""}`);
      return res.json() as Promise<{ receipts: ReceiptRow[]; summary: any }>;
    },
  });

  const creditQuery = useQuery({
    queryKey: ["receipt-credit"],
    queryFn: async () => {
      const res = await fetch("/api/receipts/credit-balances");
      return res.json() as Promise<{ creditBalances: any[]; summary: any }>;
    },
  });

  const deleteReceipt = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/receipts/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete receipt");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["receipts"] });
      qc.invalidateQueries({ queryKey: ["receipt-credit"] });
      qc.invalidateQueries({ queryKey: ["invoices"] });
    },
  });

  const unlinkAllocation = useMutation({
    mutationFn: async (allocationId: number) => {
      const res = await fetch(`/api/receipts/allocations/${allocationId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to reverse set-off");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["receipts"] });
      qc.invalidateQueries({ queryKey: ["receipt-credit"] });
      qc.invalidateQueries({ queryKey: ["invoices"] });
    },
  });

  const receipts = receiptsQuery.data?.receipts ?? [];
  const summary = receiptsQuery.data?.summary ?? {
    count: 0,
    totalReceived: 0,
    totalAllocated: 0,
    totalUnallocated: 0,
  };
  const dayGroups = useMemo(() => groupByDay(receipts, (r) => r.paymentDate), [receipts]);
  const allocationRows = receipts.flatMap((r) => r.allocations.map((a) => ({ receipt: r, alloc: a })));
  const credits = creditQuery.data?.creditBalances ?? [];

  const printReceipt = (id: number) => {
    const win = window.open(`/api/receipts/${id}/pdf`, "_blank");
    if (win) setTimeout(() => { try { win.focus(); win.print(); } catch { /* viewer handles it */ } }, 1400);
  };

  return (
    <Layout>
      <PageHeader
        title="Payments & Receipts"
        subtitle="Record payments, set off invoices, and manage overpayments & customer credit"
        actions={
          <>
            <a
              href="/api/receipts/excel"
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-3.5 py-2 rounded-lg mr-2"
            >
              <FileSpreadsheet size={15} /> Export Register
            </a>
            <button
              onClick={() => setFormOpen(true)}
              className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
            >
              <Plus size={16} /> Record Payment
            </button>
          </>
        }
      />

      <div className="p-8 space-y-5">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        {/* Summary */}
        <div className="grid grid-cols-4 gap-4">
          <SummaryCard icon={ReceiptIcon} label="Receipts" value={String(summary.count)} />
          <SummaryCard icon={Wallet} label="Total Received" value={fmtMoney(summary.totalReceived)} />
          <SummaryCard
            icon={Link2}
            label="Set Off Against Invoices"
            value={fmtMoney(summary.totalAllocated)}
            accent="text-emerald-600"
          />
          <SummaryCard
            icon={Coins}
            label="Unapplied Customer Credit"
            value={fmtMoney(summary.totalUnallocated)}
            accent="text-blue-600"
          />
        </div>

        {/* Tabs */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="flex items-center gap-1 px-3 pt-3 border-b border-gray-100">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-t-lg border-b-2 ${
                    active
                      ? "border-blue-600 text-blue-700 bg-blue-50/50"
                      : "border-transparent text-gray-500 hover:text-gray-700"
                  }`}
                >
                  <Icon size={13} /> {t.label}
                  {t.key === "credit" && credits.length > 0 && (
                    <span className="ml-1 bg-blue-600 text-white text-[9px] px-1.5 py-0.5 rounded-full">
                      {credits.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* ── Receipts tab ── */}
          {tab === "receipts" && (
            <>
              <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-end gap-3">
                <label className="block">
                  <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">
                    Search
                  </span>
                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-2.5 text-gray-400" />
                    <input
                      value={filters.search}
                      onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                      placeholder="Receipt no, customer, reference..."
                      className="border border-gray-200 rounded-lg pl-8 pr-2 py-2 text-xs w-64"
                    />
                  </div>
                </label>
                <FilterSelect
                  label="Status"
                  value={filters.status}
                  onChange={(v) => setFilters({ ...filters, status: v })}
                  options={["Unallocated", "Partially Allocated", "Allocated"]}
                  allLabel="All Statuses"
                />
                <FilterSelect
                  label="Method"
                  value={filters.method}
                  onChange={(v) => setFilters({ ...filters, method: v })}
                  options={PAYMENT_METHODS}
                  allLabel="All Methods"
                />
                <label className="block">
                  <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">
                    From
                  </span>
                  <input
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
                    className="border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">
                    To
                  </span>
                  <input
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
                    className="border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </label>
                <button
                  onClick={() => setFilters({ search: "", status: "", method: "", dateFrom: "", dateTo: "" })}
                  className="flex items-center gap-1 border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs px-3 py-2 rounded-lg"
                >
                  <X size={12} /> Clear
                </button>

                <div className="ml-auto flex items-center rounded-lg border border-gray-200 p-0.5 bg-gray-50">
                  <button
                    onClick={() => setDayView(true)}
                    className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-md ${
                      dayView ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white" : "text-gray-500"
                    }`}
                  >
                    <CalendarDays size={12} /> Day to Day
                  </button>
                  <button
                    onClick={() => setDayView(false)}
                    className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-md ${
                      !dayView ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white" : "text-gray-500"
                    }`}
                  >
                    <List size={12} /> Flat List
                  </button>
                </div>
              </div>

              {receiptsQuery.isLoading ? (
                <div className="p-10 text-center text-sm text-gray-400">Loading...</div>
              ) : receipts.length === 0 ? (
                <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-2">
                  <ReceiptIcon size={26} className="text-gray-300" />
                  No receipts recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50/60">
                        <th className="font-medium px-4 py-2.5">Receipt No.</th>
                        <th className="font-medium px-4 py-2.5">Date</th>
                        <th className="font-medium px-4 py-2.5">Customer</th>
                        <th className="font-medium px-4 py-2.5">Method</th>
                        <th className="font-medium px-4 py-2.5">Reference</th>
                        <th className="font-medium px-4 py-2.5 text-right">Amount</th>
                        <th className="font-medium px-4 py-2.5 text-right">Set Off</th>
                        <th className="font-medium px-4 py-2.5 text-right">Credit</th>
                        <th className="font-medium px-4 py-2.5">Status</th>
                        <th className="font-medium px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    {dayView ? (
                      dayGroups.map((group) => {
                        const dayTotal = group.rows.reduce((s, r) => s + r.amount, 0);
                        return (
                          <tbody key={group.key}>
                            <tr className="bg-gray-900/[0.04] border-y border-gray-200">
                              <td colSpan={5} className="px-4 py-2">
                                <span className="text-[11px] font-semibold text-gray-900">
                                  {fmtDateShort(group.key)}
                                </span>
                                <span className="text-[10px] text-gray-400 ml-2">
                                  {group.rows.length} receipt{group.rows.length > 1 ? "s" : ""}
                                </span>
                              </td>
                              <td className="px-4 py-2 text-right text-[11px] font-semibold text-gray-900 tabular-nums">
                                {fmtNumber(dayTotal)}
                              </td>
                              <td colSpan={4} className="px-4 py-2 text-[10px] text-gray-400">
                                Day total
                              </td>
                            </tr>
                            {group.rows.map((r) => (
                              <ReceiptTableRow
                                key={r.id}
                                r={r}
                                onPrint={printReceipt}
                                onAllocate={setAllocTarget}
                                onEdit={setEditTarget}
                                onDelete={(id) => {
                                  if (confirm("Delete this receipt? All linked invoice set-offs will be reversed."))
                                    deleteReceipt.mutate(id);
                                }}
                              />
                            ))}
                          </tbody>
                        );
                      })
                    ) : (
                      <tbody>
                        {receipts.map((r) => (
                          <ReceiptTableRow
                            key={r.id}
                            r={r}
                            onPrint={printReceipt}
                            onAllocate={setAllocTarget}
                            onEdit={setEditTarget}
                            onDelete={(id) => {
                              if (confirm("Delete this receipt? All linked invoice set-offs will be reversed."))
                                deleteReceipt.mutate(id);
                            }}
                          />
                        ))}
                      </tbody>
                    )}
                  </table>
                </div>
              )}
            </>
          )}

          {/* ── Invoice Set-Off tab ── */}
          {tab === "setoff" && (
            <div>
              <div className="px-5 py-3 border-b border-gray-100 text-[11px] text-gray-500">
                Every allocation line linking a receipt to an invoice. Reversing a line returns the money to the
                customer's credit balance and reopens the invoice.
              </div>
              {allocationRows.length === 0 ? (
                <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-2">
                  <Link2 size={26} className="text-gray-300" />
                  No invoice set-offs yet.
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50/60">
                      <th className="font-medium px-4 py-2.5">Receipt No.</th>
                      <th className="font-medium px-4 py-2.5">Customer</th>
                      <th className="font-medium px-4 py-2.5">Invoice No.</th>
                      <th className="font-medium px-4 py-2.5">Set Off On</th>
                      <th className="font-medium px-4 py-2.5">Basis</th>
                      <th className="font-medium px-4 py-2.5 text-right">Amount Applied</th>
                      <th className="font-medium px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocationRows.map(({ receipt, alloc }) => (
                      <tr key={alloc.id} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/receipts?receipt=${receipt.id}`}
                            className="font-medium text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
                          >
                            {receipt.receiptNumber}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600">{receipt.customerName}</td>
                        <td className="px-4 py-2.5 text-gray-900 font-medium">{alloc.invoiceNumber}</td>
                        <td className="px-4 py-2.5 text-gray-600">{fmtDateShort(alloc.allocatedOn)}</td>
                        <td className="px-4 py-2.5 text-[11px] text-gray-400">{alloc.note ?? "—"}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-medium text-emerald-700">
                          {fmtNumber(alloc.amountApplied)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  `Reverse ${fmtMoney(alloc.amountApplied)} from ${alloc.invoiceNumber}? The amount returns to customer credit.`
                                )
                              )
                                unlinkAllocation.mutate(alloc.id);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 border border-red-200 hover:bg-red-50 px-2 py-1 rounded-lg"
                          >
                            <Unlink size={11} /> Reverse
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* ── Overpayments & Credit tab ── */}
          {tab === "credit" && (
            <div>
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
                <span className="text-[11px] text-gray-500">
                  Money received but not yet applied to an invoice — available against future invoices.
                </span>
                <span className="text-xs font-semibold text-blue-700">
                  Total credit: {fmtMoney(creditQuery.data?.summary?.totalCredit ?? 0)}
                </span>
              </div>
              {credits.length === 0 ? (
                <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-2">
                  <CheckCircle2 size={26} className="text-emerald-300" />
                  No unapplied credit. Every receipt is fully set off.
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50/60">
                      <th className="font-medium px-4 py-2.5">Customer</th>
                      <th className="font-medium px-4 py-2.5 text-right">Credit Balance</th>
                      <th className="font-medium px-4 py-2.5 text-right">Outstanding Due</th>
                      <th className="font-medium px-4 py-2.5 text-right">Net Position</th>
                      <th className="font-medium px-4 py-2.5">Holding Receipts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {credits.map((c) => (
                      <tr key={c.customerId} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="px-4 py-3">
                          <div className="font-medium text-gray-900">{c.customerName}</div>
                          <div className="text-[10px] text-gray-400">
                            {c.customerCode ?? "—"}
                            {c.company ? ` · ${c.company}` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-blue-700">
                          {fmtNumber(c.creditBalance)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                          {fmtNumber(c.outstandingBalance)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right tabular-nums font-medium ${
                            c.netPosition > 0 ? "text-red-600" : "text-emerald-600"
                          }`}
                        >
                          {c.netPosition > 0
                            ? `${fmtNumber(c.netPosition)} due`
                            : `${fmtNumber(Math.abs(c.netPosition))} credit`}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1.5">
                            {c.receipts.map((r: any) => {
                              const full = receipts.find((x) => x.id === r.id);
                              return (
                                <div key={r.id} className="flex items-center gap-2">
                                  <span className="text-[11px] text-gray-600">
                                    {r.receiptNumber} · {fmtDateShort(r.paymentDate)} ·{" "}
                                    <span className="tabular-nums font-medium text-blue-700">
                                      {fmtNumber(r.unallocatedAmount)}
                                    </span>
                                  </span>
                                  {full && (
                                    <button
                                      onClick={() => setAllocTarget(full)}
                                      className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-600 border border-blue-200 hover:bg-blue-50 px-1.5 py-0.5 rounded"
                                    >
                                      <Link2 size={10} /> Apply
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* ── Cheques Registry (PDC) tab ── */}
          {tab === "cheques" && <ChequeRegistryTab focusChequeId={focusChequeId} />}
        </div>
      </div>

      {formOpen && (
        <ReceiptFormModal
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            qc.invalidateQueries({ queryKey: ["receipts"] });
            qc.invalidateQueries({ queryKey: ["receipt-credit"] });
            qc.invalidateQueries({ queryKey: ["invoices"] });
          }}
        />
      )}

      {editTarget && (
        <ReceiptFormModal
          receipt={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            setEditTarget(null);
            qc.invalidateQueries({ queryKey: ["receipts"] });
            qc.invalidateQueries({ queryKey: ["receipt-credit"] });
            qc.invalidateQueries({ queryKey: ["invoices"] });
          }}
        />
      )}

      {recordId !== null && (
        <ReceiptRecordModal
          receiptId={recordId}
          onClose={closeRecord}
          onEdit={(r) => {
            closeRecord();
            setEditTarget(r);
          }}
          onAllocate={(r) => {
            closeRecord();
            setAllocTarget(r);
          }}
        />
      )}

      {allocTarget && (
        <AllocateCreditModal
          receipt={allocTarget}
          onClose={() => setAllocTarget(null)}
          onSaved={() => {
            setAllocTarget(null);
            qc.invalidateQueries({ queryKey: ["receipts"] });
            qc.invalidateQueries({ queryKey: ["receipt-credit"] });
            qc.invalidateQueries({ queryKey: ["invoices"] });
          }}
        />
      )}
    </Layout>
  );
}

function ReceiptTableRow({
  r,
  onPrint,
  onAllocate,
  onEdit,
  onDelete,
}: {
  r: ReceiptRow;
  onPrint: (id: number) => void;
  onAllocate: (r: ReceiptRow) => void;
  onEdit: (r: ReceiptRow) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50">
      <td className="px-4 py-2.5">
        <Link
          href={`/receipts?receipt=${r.id}`}
          title="Open the complete payment record"
          className="font-medium text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
        >
          {r.receiptNumber}
        </Link>
        <div className="text-[10px] text-gray-400">{r.paymentNumber}</div>
      </td>
      <td className="px-4 py-2.5 text-gray-600">{fmtDateShort(r.paymentDate)}</td>
      <td className="px-4 py-2.5">
        <div className="text-gray-900">{r.customerName}</div>
        <div className="text-[10px] text-gray-400">{r.customerCode ?? "—"}</div>
      </td>
      <td className="px-4 py-2.5 text-gray-600 text-xs">{r.paymentMethod}</td>
      <td className="px-4 py-2.5 text-gray-600 text-xs">
        {[r.bank, r.referenceNumber].filter(Boolean).join(" ") || "—"}
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums font-medium text-gray-900">{fmtNumber(r.amount)}</td>
      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{fmtNumber(r.allocatedAmount)}</td>
      <td className="px-4 py-2.5 text-right tabular-nums text-blue-700">
        {r.unallocatedAmount > 0.009 ? fmtNumber(r.unallocatedAmount) : "—"}
      </td>
      <td className="px-4 py-2.5">
        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusBadge(r.status)}`}>
          {r.status}
        </span>
      </td>
      <td className="px-4 py-2.5">
        <div className="flex items-center justify-end gap-1">
          {r.unallocatedAmount > 0.009 && (
            <button
              onClick={() => onAllocate(r)}
              title="Set off against invoices"
              className="p-1.5 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50"
            >
              <Link2 size={13} />
            </button>
          )}
          <button
            onClick={() => onEdit(r)}
            title="Edit receipt"
            className="p-1.5 rounded-lg border border-violet-200 text-violet-600 hover:bg-violet-50"
          >
            <Pencil size={13} />
          </button>
          <button
            onClick={() => onPrint(r.id)}
            title="Print receipt"
            className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
          >
            <Printer size={13} />
          </button>
          <a
            href={`/api/receipts/${r.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            title="Download PDF"
            className="p-1.5 rounded-lg border border-gray-200 text-red-600 hover:bg-red-50"
          >
            <Download size={13} />
          </a>
          <a
            href={`/api/receipts/${r.id}/excel`}
            title="Download Excel"
            className="p-1.5 rounded-lg border border-gray-200 text-emerald-600 hover:bg-emerald-50"
          >
            <FileSpreadsheet size={13} />
          </a>
          <button
            onClick={() => onDelete(r.id)}
            title="Delete receipt"
            className="p-1.5 rounded-lg border border-gray-200 text-red-600 hover:bg-red-50"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function SummaryCard({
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
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-center gap-2 text-gray-400 mb-2.5">
        <Icon size={15} />
        <span className="text-[10px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-lg font-semibold text-gray-900 ${accent ?? ""}`}>{value}</div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allLabel: string;
}) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="border border-gray-200 rounded-lg px-2 py-2 text-xs"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
