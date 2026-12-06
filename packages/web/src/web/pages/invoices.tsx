import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { fmtDateShort, fmtMoney, fmtNumber, statusColor } from "../lib/format";
import { groupByDay } from "../lib/day-groups";
import { Plus, FileText, CalendarDays, List, Search, Download, X, Loader2 } from "lucide-react";
import { FilterField, FilterInput, FilterSelect, SearchFiltersPanel } from "../components/ui/search-filters";
import { MonthTabs, useMonthFilter } from "../components/ui/month-tabs";

const EMPTY_INVOICE_FILTERS = {
  search: "",
  dateFrom: "",
  dateTo: "",
  status: "",
  invoiceNumber: "",
  customer: "",
  pnr: "",
};

const INVOICE_STATUSES = ["Draft", "Sent", "Partial", "Paid", "Overdue", "Cancelled"];

export default function InvoicesPage() {
  const invoicesQuery = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => (await api.invoices.$get()).json(),
  });

  const [grouped, setGrouped] = useState(true);
  const monthFilter = useMonthFilter();
  const [draft, setDraft] = useState(EMPTY_INVOICE_FILTERS);
  const [filters, setFilters] = useState(EMPTY_INVOICE_FILTERS);
  const all = invoicesQuery.data?.invoices ?? [];

  const list = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const has = (v: any, needle: string) => String(v ?? "").toLowerCase().includes(needle.trim().toLowerCase());
    return (all as any[]).filter((inv: any) => {
      if (!monthFilter.matches(inv.issueDate)) return false;
      if (filters.status && inv.status !== filters.status) return false;
      // Date filter: a single day (From = To) or an inclusive range.
      const issue = String(inv.issueDate ?? "").slice(0, 10);
      if (filters.dateFrom && (!issue || issue < filters.dateFrom)) return false;
      if (filters.dateTo && (!issue || issue > filters.dateTo)) return false;
      if (filters.invoiceNumber && !has(inv.invoiceNumber, filters.invoiceNumber)) return false;
      if (filters.customer && !has(inv.customerName, filters.customer)) return false;
      if (filters.pnr && !has(inv.pnr, filters.pnr)) return false;
      if (!q) return true;
      return [inv.invoiceNumber, inv.customerName, inv.pnr, inv.status]
        .filter(Boolean)
        .some((v: any) => String(v).toLowerCase().includes(q));
    });
  }, [all, filters, monthFilter.month]);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => String(v ?? "").trim() !== "").length,
    [filters]
  );

  const applyFilters = () => setFilters(draft);
  const resetFilters = () => {
    setDraft(EMPTY_INVOICE_FILTERS);
    setFilters(EMPTY_INVOICE_FILTERS);
  };

  const dayGroups = useMemo(() => groupByDay(list as any[], (inv: any) => inv.issueDate), [list]);

  // ---- Bulk selection -------------------------------------------------------
  const [selected, setSelected] = useState<number[]>([]);
  const [downloading, setDownloading] = useState(false);

  // Keep selection consistent with what is actually visible after filtering.
  const visibleIds = useMemo(() => (list as any[]).map((inv: any) => Number(inv.id)), [list]);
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
      // Each invoice is rendered as its own PDF — never merged. One invoice comes back
      // as Invoice_<number>.pdf, several arrive as Selected_Invoices.zip.
      const ordered = visibleIds.filter((id) => selectedVisible.includes(id));
      const res = await fetch(`/api/invoices/bulk-pdf?ids=${ordered.join(",")}`);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);

      // The server names the file; fall back to the same convention if the header is absent.
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
      const single = (list as any[]).find((inv: any) => Number(inv.id) === ordered[0]);
      const fallback =
        ordered.length === 1
          ? `Invoice_${single?.invoiceNumber ?? ordered[0]}.pdf`
          : "Selected_Invoices.zip";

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

  return (
    <Layout>
      <PageHeader
        title="Invoices"
        subtitle="All generated invoices"
        actions={
          <>
            <div className="flex items-center rounded-lg border border-gray-200 p-0.5 bg-gray-50 mr-2">
              <button
                onClick={() => setGrouped(true)}
                className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-md ${
                  grouped ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white" : "text-gray-500"
                }`}
              >
                <CalendarDays size={12} /> Day to Day
              </button>
              <button
                onClick={() => setGrouped(false)}
                className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-md ${
                  !grouped ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white" : "text-gray-500"
                }`}
              >
                <List size={12} /> Flat List
              </button>
            </div>
          <Link
            to="/invoices/new"
            className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
          >
            <Plus size={16} /> New Invoice
          </Link>
          </>
        }
      />
      <div className="p-8 space-y-6">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        <SearchFiltersPanel
          activeCount={activeFilterCount}
          onSearch={applyFilters}
          onReset={resetFilters}
          summary={`${list.length} of ${all.length} invoices`}
        >
          <div className="grid grid-cols-4 gap-3">
            <FilterField label="Smart Search">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={draft.search}
                  onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && applyFilters()}
                  placeholder="Invoice no, customer, PNR…"
                  className="w-full border border-gray-200 rounded-lg pl-7 pr-2 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </FilterField>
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
              options={INVOICE_STATUSES}
              allLabel="All Statuses"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <FilterInput
              label="Invoice No."
              value={draft.invoiceNumber}
              onChange={(v) => setDraft({ ...draft, invoiceNumber: v })}
              placeholder="Search invoice…"
            />
            <FilterInput
              label="Customer"
              value={draft.customer}
              onChange={(v) => setDraft({ ...draft, customer: v })}
              placeholder="Search customer…"
            />
            <FilterInput
              label="PNR"
              value={draft.pnr}
              onChange={(v) => setDraft({ ...draft, pnr: v })}
              placeholder="Search PNR…"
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
                invoice{selectedVisible.length > 1 ? "s" : ""} selected
              </span>
              <span className="text-[11px] text-gray-400">
                {selectedVisible.length === 1
                  ? "Downloads as Invoice_<No>.pdf"
                  : "Each invoice downloads as its own PDF, bundled in Selected_Invoices.zip"}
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

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {invoicesQuery.isLoading ? (
            <div className="p-10 text-center text-sm text-gray-400">Loading...</div>
          ) : list.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-3">
              <FileText size={28} className="text-gray-300" />
              {activeFilterCount > 0 ? "No invoices match these filters." : "No invoices yet."}
              {activeFilterCount > 0 ? (
                <button onClick={resetFilters} className="text-blue-600 font-medium">
                  Reset filters
                </button>
              ) : (
                <Link to="/invoices/new" className="text-blue-600 font-medium">
                  Create your first invoice
                </Link>
              )}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
                  <th className="font-medium pl-5 pr-2 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      title={allSelected ? "Clear selection" : "Select all shown invoices"}
                      className="w-3.5 h-3.5 rounded border-gray-300 accent-blue-600 cursor-pointer"
                    />
                  </th>
                  <th className="font-medium px-5 py-3">Invoice No.</th>
                  <th className="font-medium px-5 py-3">Customer</th>
                  <th className="font-medium px-5 py-3">PNR</th>
                  <th className="font-medium px-5 py-3">Issue Date</th>
                  <th className="font-medium px-5 py-3">Due Date</th>
                  <th className="font-medium px-5 py-3 text-right">Total</th>
                  <th className="font-medium px-5 py-3 text-right">Balance Due</th>
                  <th className="font-medium px-5 py-3">Status</th>
                </tr>
              </thead>
              {grouped ? (
                dayGroups.map((group) => {
                  const dayTotal = group.rows.reduce((s, r: any) => s + (r.invoiceTotal || 0), 0);
                  const dayDue = group.rows.reduce((s, r: any) => s + (r.balanceDue || 0), 0);
                  return (
                    <tbody key={group.key}>
                      <tr className="bg-gray-900/[0.04] border-y border-gray-200">
                        <td colSpan={6} className="px-5 py-2">
                          <span className="text-[11px] font-semibold text-gray-900 tracking-wide">
                            {fmtDateShort(group.key)}
                          </span>
                          <span className="text-[10px] text-gray-400 ml-2">
                            {group.rows.length} invoice{group.rows.length > 1 ? "s" : ""}
                          </span>
                        </td>
                        <td className="px-5 py-2 text-right text-[11px] font-semibold text-gray-900 tabular-nums">
                          {fmtNumber(dayTotal)}
                        </td>
                        <td className="px-5 py-2 text-right text-[11px] font-semibold text-red-600 tabular-nums">
                          {fmtNumber(dayDue)}
                        </td>
                        <td className="px-5 py-2 text-[10px] text-gray-400">Day total</td>
                      </tr>
                      {group.rows.map((inv: any) => (
                        <InvoiceRow
                          key={inv.id}
                          inv={inv}
                          checked={selected.includes(Number(inv.id))}
                          onToggle={toggleOne}
                        />
                      ))}
                    </tbody>
                  );
                })
              ) : (
                <tbody>
                  {list.map((inv: any) => (
                    <InvoiceRow
                      key={inv.id}
                      inv={inv}
                      checked={selected.includes(Number(inv.id))}
                      onToggle={toggleOne}
                    />
                  ))}
                </tbody>
              )}
            </table>
          )}
        </div>
      </div>
    </Layout>
  );
}

function InvoiceRow({
  inv,
  checked,
  onToggle,
}: {
  inv: any;
  checked: boolean;
  onToggle: (id: number) => void;
}) {
  return (
    <tr className={`border-b border-gray-50 hover:bg-gray-50 ${checked ? "bg-blue-50/60" : ""}`}>
      <td className="pl-5 pr-2 py-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onToggle(Number(inv.id))}
          className="w-3.5 h-3.5 rounded border-gray-300 accent-blue-600 cursor-pointer"
        />
      </td>
      <td className="px-5 py-3">
        <Link to={`/invoices/${inv.id}`} className="font-medium text-gray-900">
          {inv.invoiceNumber}
        </Link>
      </td>
      <td className="px-5 py-3 text-gray-600">{inv.customerName}</td>
      <td className="px-5 py-3 text-gray-600">{inv.pnr || "-"}</td>
      <td className="px-5 py-3 text-gray-600">{fmtDateShort(inv.issueDate)}</td>
      <td className="px-5 py-3 text-gray-600">{fmtDateShort(inv.dueDate)}</td>
      <td className="px-5 py-3 text-right tabular-nums text-gray-900">{fmtNumber(inv.invoiceTotal)}</td>
      <td className="px-5 py-3 text-right tabular-nums text-gray-900">{fmtNumber(inv.balanceDue)}</td>
      <td className="px-5 py-3">
        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${statusColor(inv.status)}`}>
          {inv.status}
        </span>
      </td>
    </tr>
  );
}
