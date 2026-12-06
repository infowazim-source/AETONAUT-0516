import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Layout } from "../components/layout";
import { api } from "../lib/api";
import { fmtDateShort, fmtMoney } from "../lib/format";
import { GradientButton } from "../components/ui/info-card";
import { PO_STATUSES } from "../types/po";
import { FilterField, FilterInput, FilterSelect, SearchFiltersPanel } from "../components/ui/search-filters";
import { DateSortToggle, type DateSortDir } from "../components/ui/date-sort-toggle";
import { MonthTabs, useMonthFilter } from "../components/ui/month-tabs";

// "2026-08-12" -> "12 Aug 2026" for the day-wise section headers.
function fmtDayLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${String(d).padStart(2, "0")} ${months[m - 1]} ${y}`;
}

/**
 * PO numbers look like AT-25-08-26-00092 — a plain string compare sorts on the
 * embedded date first, which scrambles the register. Compare the trailing running
 * number instead, so 00092 always sits above 00091.
 */
function poSequence(poNumber: unknown) {
  const m = String(poNumber ?? "").match(/(\d+)\s*$/);
  return m ? Number(m[1]) : Number.NaN;
}

function comparePoNumber(a: unknown, b: unknown, dir: DateSortDir) {
  const sa = poSequence(a);
  const sb = poSequence(b);
  const sign = dir === "asc" ? 1 : -1;
  if (!Number.isNaN(sa) && !Number.isNaN(sb) && sa !== sb) return (sa - sb) * sign;
  if (Number.isNaN(sa) !== Number.isNaN(sb)) return Number.isNaN(sa) ? 1 : -1;
  return String(a ?? "").localeCompare(String(b ?? "")) * sign;
}

const EMPTY_PO_FILTERS = {
  search: "",
  dateFrom: "",
  dateTo: "",
  status: "",
  poNumber: "",
  customer: "",
  invoiceNumber: "",
  pnr: "",
  airline: "",
};
import {
  Plus,
  ClipboardList,
  Search,
  Pencil,
  Trash2,
  FileText,
  Wallet,
  TrendingUp,
  Building2,
  Layers,
  Printer,
  CalendarDays,
  Download,
  Loader2,
  X,
} from "lucide-react";

function poStatusColor(status: string) {
  switch (status) {
    case "Issued":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Cancelled":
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

export default function PurchaseOrdersPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [printCopy, setPrintCopy] = useState<"supplier" | "customer" | "office">("supplier");
  const [draft, setDraft] = useState(EMPTY_PO_FILTERS);
  const [filters, setFilters] = useState(EMPTY_PO_FILTERS);
  const monthFilter = useMonthFilter();
  const search = filters.search;

  const posQuery = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: async () => (await api["purchase-orders"].$get()).json(),
  });

  const deletePo = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/purchase-orders/${id}`, { method: "DELETE" });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["ledger"] });
    },
  });

  const list: any[] = (posQuery.data as any)?.purchaseOrders ?? [];
  const summary = (posQuery.data as any)?.summary ?? {
    count: 0,
    grandTotal: 0,
    supplierPayable: 0,
    profit: 0,
    outstanding: 0,
    draft: 0,
    issued: 0,
  };

  const rows = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const has = (v: string, needle: string) => String(v ?? "").toLowerCase().includes(needle.trim().toLowerCase());
    return list.filter((p) => {
      if (!monthFilter.matches(p.issueDate)) return false;
      if (filters.status && p.status !== filters.status) return false;
      // Date filter: a single day (From = To) or an inclusive range.
      const issue = String(p.issueDate ?? "").slice(0, 10);
      if (filters.dateFrom && (!issue || issue < filters.dateFrom)) return false;
      if (filters.dateTo && (!issue || issue > filters.dateTo)) return false;
      if (filters.poNumber && !has(p.poNumber, filters.poNumber)) return false;
      if (filters.customer && !has(p.customerName, filters.customer)) return false;
      if (filters.invoiceNumber && !has(p.invoiceNumber, filters.invoiceNumber)) return false;
      if (filters.pnr && !has(p.bookingPnr, filters.pnr) && !has(p.pnr, filters.pnr)) return false;
      if (filters.airline && !has(p.airlineSelection, filters.airline)) return false;
      if (!q) return true;
      return [p.poNumber, p.customerName, p.bookingPnr, p.airlineSelection, p.carrierSupplier, p.invoiceNumber]
        .filter(Boolean)
        .some((v: string) => String(v).toLowerCase().includes(q));
    });
  }, [list, filters, monthFilter.month]);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => String(v ?? "").trim() !== "").length,
    [filters]
  );

  const [dateSort, setDateSort] = useState<DateSortDir>("desc");

  const applyFilters = () => setFilters(draft);
  const resetFilters = () => {
    setDraft(EMPTY_PO_FILTERS);
    setFilters(EMPTY_PO_FILTERS);
  };

  // Day-wise grouping: every issue date gets its own section, newest day first,
  // with that day's purchase orders listed underneath it.
  const dayGroups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const p of rows) {
      const key = String(p.issueDate ?? "").slice(0, 10) || "unknown";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return Array.from(map.entries())
      .sort((a, b) =>
        a[0] === "unknown"
          ? 1
          : b[0] === "unknown"
            ? -1
            : dateSort === "desc"
              ? b[0].localeCompare(a[0])
              : a[0].localeCompare(b[0])
      )
      .map(([key, items]) => ({
        key,
        label: key === "unknown" ? "No issue date" : fmtDayLabel(key),
        items: [...items].sort((a, b) => comparePoNumber(a.poNumber, b.poNumber, dateSort)),
        grand: items.reduce((s, r) => s + (r.grandTotalCustomer ?? 0), 0),
        outstanding: items.reduce((s, r) => s + (r.outstandingDebt ?? 0), 0),
      }));
  }, [rows, dateSort]);

  const filteredTotals = useMemo(
    () => ({
      grand: rows.reduce((s, r) => s + (r.grandTotalCustomer ?? 0), 0),
      outstanding: rows.reduce((s, r) => s + (r.outstandingDebt ?? 0), 0),
      profit: rows.reduce((s, r) => s + (r.profitTotal ?? 0), 0),
    }),
    [rows]
  );

  const openPdf = (id: number) => window.open(`/api/purchase-orders/${id}/pdf?copy=${printCopy}`, "_blank");

  // ---- Bulk selection ------------------------------------------------------
  // Every selected PO is rendered as its own PDF — never merged. One selection
  // downloads PO_<No>.pdf, several arrive as Selected_Purchase_Orders.zip.
  const [selected, setSelected] = useState<number[]>([]);
  const [downloading, setDownloading] = useState(false);

  // Follow the on-screen order so the ZIP mirrors the register.
  const visibleIds = useMemo(
    () => dayGroups.flatMap((g) => g.items.map((p: any) => Number(p.id))),
    [dayGroups]
  );
  const selectedVisible = useMemo(
    () => visibleIds.filter((id) => selected.includes(id)),
    [visibleIds, selected]
  );
  const allSelected = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;

  const toggleOne = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  const toggleAll = () => setSelected(allSelected ? [] : visibleIds);
  const clearSelection = () => setSelected([]);

  const downloadSelected = async () => {
    if (selectedVisible.length === 0 || downloading) return;
    setDownloading(true);
    try {
      const res = await fetch(
        `/api/purchase-orders/bulk-pdf?copy=${printCopy}&ids=${selectedVisible.join(",")}`
      );
      if (!res.ok) throw new Error(`Download failed (${res.status})`);

      // The server names the file; fall back to the same convention if the header is absent.
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
      const single = list.find((p: any) => Number(p.id) === selectedVisible[0]);
      const fallback =
        selectedVisible.length === 1
          ? `PO_${single?.poNumber ?? selectedVisible[0]}.pdf`
          : "Selected_Purchase_Orders.zip";

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = match?.[1] ? decodeURIComponent(match[1]) : fallback;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = (p: any) => {
    if (
      confirm(
        `Delete purchase order ${p.poNumber}?\n\nAll ticket items, tax lines, baggage, services, passengers and payment entries linked to this PO will be permanently removed. Linked invoices will be unlinked.`
      )
    ) {
      deletePo.mutate(p.id);
    }
  };

  return (
    <Layout>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
            <ClipboardList size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Purchase Order Register</h1>
            <p className="text-[11px] text-gray-400">
              Supplier procurement, GDS ticket costing and settlement control for every booking file.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5">
            <Printer size={13} className="text-gray-400" />
            <select
              value={printCopy}
              onChange={(e) => setPrintCopy(e.target.value as any)}
              className="bg-transparent text-[11px] font-medium text-gray-600 focus:outline-none"
            >
              <option value="supplier">Supplier Copy</option>
              <option value="customer">Customer Copy</option>
              <option value="office">Office Copy</option>
            </select>
          </div>
          <GradientButton onClick={() => navigate("/purchase-orders/new")} className="!py-2 !text-[13px]">
            <span className="flex items-center gap-1.5">
              <Plus size={14} /> New PO
            </span>
          </GradientButton>
        </div>
      </div>

      <div className="p-8 space-y-6">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        <div className="grid grid-cols-4 gap-4">
          <StatCard
            label="Total Purchase Orders"
            value={String(summary.count)}
            sub={`${summary.draft} draft · ${summary.issued} issued`}
            icon={<Layers size={15} className="text-blue-600" />}
            accent="bg-blue-50"
          />
          <StatCard
            label="Gross Customer Value"
            value={fmtMoney(summary.grandTotal)}
            sub="Billable to clients"
            icon={<Wallet size={15} className="text-violet-600" />}
            accent="bg-violet-50"
          />
          <StatCard
            label="Net Payable to Suppliers"
            value={fmtMoney(summary.supplierPayable)}
            sub="Airline / BSP settlement"
            icon={<Building2 size={15} className="text-amber-600" />}
            accent="bg-amber-50"
          />
          {/* Profit / Loss comes straight from the signed Markup total. The
              register card shows the plain LKR figure — no PROFIT / LOSS text. */}
          <StatCard
            label={summary.profit < 0 ? "Consolidated Loss" : "Consolidated Profit"}
            value={fmtMoney(summary.profit)}
            sub={`Outstanding ${fmtMoney(summary.outstanding)}`}
            icon={
              <TrendingUp size={15} className={summary.profit < 0 ? "text-red-600" : "text-emerald-600"} />
            }
            accent={summary.profit < 0 ? "bg-red-50" : "bg-emerald-50"}
          />
        </div>

        <SearchFiltersPanel
          activeCount={activeFilterCount}
          onSearch={applyFilters}
          onReset={resetFilters}
          summary={`${rows.length} of ${list.length} records`}
        >
          <div className="grid grid-cols-4 gap-3">
            <FilterField label="Smart Search">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={draft.search}
                  onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && applyFilters()}
                  placeholder="PO number, client, PNR, airline, invoice…"
                  className="w-full border border-gray-200 rounded-lg pl-7 pr-2 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </FilterField>
            {/* Separate date filter — pick a single day (From = To) or a range. */}
            <FilterInput
              label="From Date"
              type="date"
              value={draft.dateFrom}
              onChange={(v) => setDraft({ ...draft, dateFrom: v })}
            />
            <FilterInput
              label="To Date"
              type="date"
              value={draft.dateTo}
              onChange={(v) => setDraft({ ...draft, dateTo: v })}
            />
            <FilterSelect
              label="Status"
              value={draft.status}
              onChange={(v) => setDraft({ ...draft, status: v })}
              options={[...PO_STATUSES]}
              allLabel="All Statuses"
            />
          </div>

          <div className="grid grid-cols-5 gap-3">
            <FilterInput
              label="PO Number"
              value={draft.poNumber}
              onChange={(v) => setDraft({ ...draft, poNumber: v })}
              placeholder="Search PO…"
            />
            <FilterInput
              label="Client"
              value={draft.customer}
              onChange={(v) => setDraft({ ...draft, customer: v })}
              placeholder="Search client…"
            />
            <FilterInput
              label="Invoice #"
              value={draft.invoiceNumber}
              onChange={(v) => setDraft({ ...draft, invoiceNumber: v })}
              placeholder="Search invoice…"
            />
            <FilterInput
              label="PNR"
              value={draft.pnr}
              onChange={(v) => setDraft({ ...draft, pnr: v })}
              placeholder="Search PNR…"
            />
            <FilterInput
              label="Airline"
              value={draft.airline}
              onChange={(v) => setDraft({ ...draft, airline: v })}
              placeholder="Search airline…"
            />
          </div>
        </SearchFiltersPanel>

        {selectedVisible.length > 0 && (
          <div className="sticky top-4 z-20 flex items-center justify-between gap-4 rounded-xl border border-blue-200 bg-white/80 backdrop-blur px-5 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-gradient-to-r from-blue-600 to-violet-600 px-2 text-[11px] font-semibold text-white tabular-nums">
                {selectedVisible.length}
              </span>
              <span className="text-xs font-medium text-gray-700">
                purchase order{selectedVisible.length > 1 ? "s" : ""} selected
              </span>
              <span className="text-[11px] text-gray-400">
                {selectedVisible.length === 1
                  ? "Downloads as PO_<No>.pdf"
                  : "Each PO downloads as its own PDF, bundled in Selected_Purchase_Orders.zip"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={clearSelection}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-500 hover:bg-gray-50"
              >
                <X size={13} /> Clear
              </button>
              <button
                onClick={downloadSelected}
                disabled={downloading}
                className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60"
              >
                {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                {downloading
                  ? selectedVisible.length > 1
                    ? "Preparing ZIP…"
                    : "Preparing PDF…"
                  : `Download ${selectedVisible.length} PDF${selectedVisible.length > 1 ? "s (ZIP)" : ""}`}
              </button>
            </div>
          </div>
        )}

        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-900 text-white">
                  <th className="pl-4 pr-2 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      title={allSelected ? "Clear selection" : "Select all shown purchase orders"}
                      className="w-3.5 h-3.5 rounded border-gray-300 accent-blue-600 cursor-pointer align-middle"
                    />
                  </th>
                  {[
                    "PO Number",
                    "Issue Date",
                    "Client",
                    "Airline",
                    "PNR",
                    "Invoice #",
                    "Grand Total",
                    "Outstanding",
                    "Status",
                    "Actions",
                  ].map((h, i) => (
                    <th
                      key={h}
                      className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.09em] whitespace-nowrap ${
                        ["Grand Total", "Outstanding"].includes(h) ? "text-right" : "text-left"
                      } ${i === 9 ? "sticky right-0 bg-gray-900 text-center" : ""}`}
                    >
                      {h}
                      {h === "Issue Date" && <DateSortToggle dir={dateSort} onChange={setDateSort} />}
                    </th>
                  ))}
                </tr>
              </thead>
              {rows.length === 0 && (
                <tbody>
                  <tr>
                    <td colSpan={11} className="px-4 py-16 text-center">
                      <ClipboardList size={26} className="mx-auto text-gray-300 mb-3" />
                      <p className="text-sm text-gray-500 font-medium">
                        {activeFilterCount > 0 ? "No purchase orders match these filters" : "No purchase orders yet"}
                      </p>
                      <p className="text-[12px] text-gray-400 mt-1">
                        {activeFilterCount > 0
                          ? "Adjust or reset the search filters to see more records."
                          : "Create your first PO to start costing tickets and posting supplier ledgers."}
                      </p>
                    </td>
                  </tr>
                </tbody>
              )}
              {dayGroups.map((g) => (
                <tbody key={g.key} className="divide-y divide-gray-100">
                  {/* Day-wise section header — one per issue date */}
                  <tr className="bg-gradient-to-r from-blue-50 via-violet-50 to-white border-y border-blue-100">
                    <td colSpan={7} className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <CalendarDays size={13} className="text-blue-600" />
                        <span className="text-[12px] font-semibold text-gray-900 tracking-wide">{g.label}</span>
                        <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-blue-700 bg-white/70 border border-blue-100 rounded-md px-2 py-0.5">
                          {g.items.length} {g.items.length === 1 ? "Order" : "Orders"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-[11px] font-semibold text-gray-700 text-right tabular-nums whitespace-nowrap">
                      {fmtMoney(g.grand)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-[11px] font-semibold text-right tabular-nums whitespace-nowrap ${
                        g.outstanding > 0 ? "text-red-600" : "text-emerald-600"
                      }`}
                    >
                      {fmtMoney(g.outstanding)}
                    </td>
                    <td colSpan={2} className="sticky right-0 bg-blue-50 border-l border-blue-100" />
                  </tr>
                  {g.items.map((p) => (
                  <tr key={p.id} className="hover:bg-blue-50/30 group">
                    <td className="pl-4 pr-2 py-3 w-8">
                      <input
                        type="checkbox"
                        checked={selected.includes(Number(p.id))}
                        onChange={() => toggleOne(Number(p.id))}
                        title="Select for bulk PDF download"
                        className="w-3.5 h-3.5 rounded border-gray-300 accent-blue-600 cursor-pointer align-middle"
                      />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        onClick={() => navigate(`/purchase-orders/${p.id}/edit`)}
                        className="font-mono text-[12px] font-semibold text-blue-700 hover:underline"
                      >
                        {p.poNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 whitespace-nowrap font-mono">
                      {p.issueDate ? fmtDateShort(p.issueDate) : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="text-[13px] text-gray-900 font-medium">{p.customerName || "—"}</p>
                      {p.customerCode && <p className="text-[10px] text-gray-400 font-mono">{p.customerCode}</p>}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 whitespace-nowrap">
                      {p.airlineSelection || p.carrierSupplier || "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 font-mono whitespace-nowrap">
                      {p.bookingPnr || "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 font-mono whitespace-nowrap">
                      {p.invoiceNumber || "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-900 font-semibold text-right tabular-nums whitespace-nowrap">
                      {fmtMoney(p.grandTotalCustomer ?? 0)}
                    </td>
                    <td
                      className={`px-4 py-3 text-[12px] font-semibold text-right tabular-nums whitespace-nowrap ${
                        (p.outstandingDebt ?? 0) > 0 ? "text-red-600" : "text-emerald-600"
                      }`}
                    >
                      {fmtMoney(p.outstandingDebt ?? 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-1 rounded-md border ${poStatusColor(
                          p.status
                        )}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 sticky right-0 bg-white group-hover:bg-blue-50/30 border-l border-gray-100">
                      <div className="flex items-center gap-1 justify-center">
                        <button
                          title="Edit purchase order"
                          onClick={() => navigate(`/purchase-orders/${p.id}/edit`)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          title={`Download ${printCopy} copy PDF`}
                          onClick={() => openPdf(p.id)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-violet-600 hover:bg-violet-50"
                        >
                          <FileText size={13} />
                        </button>
                        <button
                          title="Delete purchase order"
                          onClick={() => handleDelete(p)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  ))}
                </tbody>
              ))}
              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-200">
                    <td colSpan={7} className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.09em] text-gray-500">
                      Totals — {rows.length} purchase orders · {filteredTotals.profit < 0 ? "Loss" : "Profit"}{" "}
                      {fmtMoney(filteredTotals.profit)}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-semibold text-gray-900 text-right tabular-nums">
                      {fmtMoney(filteredTotals.grand)}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-semibold text-red-600 text-right tabular-nums">
                      {fmtMoney(filteredTotals.outstanding)}
                    </td>
                    <td colSpan={2} className="sticky right-0 bg-gray-50 border-l border-gray-200" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    </Layout>
  );
}
