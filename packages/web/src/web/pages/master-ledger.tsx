import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layout } from "../components/layout";
import { api } from "../lib/api";
import { fmtDateShort, fmtMoney, fmtNumber, profitLoss } from "../lib/format";
import { groupByDay } from "../lib/day-groups";
import { DateSortToggle, sortByDate, type DateSortDir } from "../components/ui/date-sort-toggle";
import { LEDGER_COLUMNS, ledgerColumnsFor, type LedgerCopy, type LedgerRow } from "../types/ledger";
import { GradientButton } from "../components/ui/info-card";
import { MonthTabs, monthParams, useMonthFilter } from "../components/ui/month-tabs";
import { AccountLedgerTab } from "../components/ledger/account-ledger-tab";
import { SegmentCounterTab } from "../components/ledger/segment-counter-tab";
import { BspStockTab } from "../components/ledger/bsp-stock-tab";
import { TicketRecordTab } from "../components/ledger/ticket-record-tab";
import { DuePaymentsTab } from "../components/ledger/due-payments-tab";
import { BspStatementCheckTab } from "../components/ledger/bsp-statement-check-tab";
import { InvoiceLink, PoLink } from "../components/ledger/record-links";
import {
  BookOpenText,
  Download,
  FileDown,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Search,
  X,
  FileSpreadsheet,
  FileText,
  Printer,
  CalendarDays,
  List,
  Building2,
  Plane,
  UserRound,
  TrendingUp,
  Fuel,
  DollarSign,
  Wallet,
  Scale,
  Layers,
  Ticket,
  Receipt,
  AlarmClock,
  ScanSearch,
} from "lucide-react";

const emptyFilters = {
  search: "",
  dateFrom: "",
  dateTo: "",
  customer: "",
  airline: "",
  agent: "",
  type: "",
  poNumber: "",
  invoiceNumber: "",
  bookingRef: "",
  carrierSupplier: "",
  gds: "",
  ticketNo: "",
  passenger: "",
  sector: "",
  cos: "",
};

function paymentStatusColor(status: string) {
  switch (status) {
    case "PAID":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PARTIAL":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-red-50 text-red-700 border-red-200";
  }
}

function bspStatusColor(status: string) {
  switch (status) {
    case "SETTLED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "REPORTED":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "N/A":
      return "bg-gray-100 text-gray-500 border-gray-200";
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

export default function MasterLedgerPage() {
  const [tab, setTab] = useState<"account" | "master" | "bsp" | "tickets" | "due" | "segments" | "bspcheck">("account");

  const tabs: {
    key: "account" | "master" | "bsp" | "tickets" | "due" | "segments" | "bspcheck";
    label: string;
    icon: any;
  }[] = [
    { key: "account", label: "Ledger", icon: Scale },
    { key: "master", label: "Master Ledger", icon: BookOpenText },
    { key: "bsp", label: "IATA BSP Stock Register", icon: Ticket },
    { key: "tickets", label: "Ticket Record", icon: Receipt },
    { key: "due", label: "Due Payments Report", icon: AlarmClock },
    { key: "segments", label: "Segment Counter", icon: Layers },
    { key: "bspcheck", label: "BSP Statement Check", icon: ScanSearch },
  ];

  return (
    <Layout>
      <div className="border-b border-gray-200 bg-white px-8 pt-4">
        <div className="flex items-center gap-1">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-1.5 text-xs font-medium px-4 py-2.5 rounded-t-xl border-b-2 transition-colors ${
                  active
                    ? "border-blue-600 text-blue-700 bg-gradient-to-b from-blue-50/70 to-white"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                <t.icon size={13} /> {t.label}
              </button>
            );
          })}
        </div>
      </div>
      {tab === "account" ? (
        <AccountLedgerTab />
      ) : tab === "bsp" ? (
        <BspStockTab />
      ) : tab === "tickets" ? (
        <TicketRecordTab />
      ) : tab === "due" ? (
        <DuePaymentsTab />
      ) : tab === "segments" ? (
        <SegmentCounterTab />
      ) : tab === "bspcheck" ? (
        <BspStatementCheckTab />
      ) : (
        <MasterLedgerTab />
      )}
    </Layout>
  );
}

function MasterLedgerTab() {
  const [draftFilters, setDraftFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const monthFilter = useMonthFilter();
  const [filterOpen, setFilterOpen] = useState(false);
  const [exportCopy, setExportCopy] = useState<LedgerCopy>("office");
  const [dayView, setDayView] = useState(true);
  const [dateSort, setDateSort] = useState<DateSortDir>("desc");

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(appliedFilters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    // The month tab narrows the range the API already understands, so summaries
    // and exports stay in step with the month on screen.
    const range = monthParams(monthFilter.month, appliedFilters.dateFrom, appliedFilters.dateTo);
    params.set("dateFrom", range.dateFrom);
    params.set("dateTo", range.dateTo);
    return params.toString();
  }, [appliedFilters, monthFilter.month]);

  const ledgerQuery = useQuery({
    queryKey: ["ledger", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/ledger${queryString ? `?${queryString}` : ""}`);
      return res.json() as Promise<{ rows: LedgerRow[]; summary: any }>;
    },
  });

  const optionsQuery = useQuery({
    queryKey: ["ledger-options"],
    queryFn: async () => (await api.ledger.options.$get()).json(),
  });

  const rawRows = ledgerQuery.data?.rows ?? [];
  const rows = useMemo(() => sortByDate(rawRows, (r) => r.issueDate, dateSort), [rawRows, dateSort]);
  const summary = ledgerQuery.data?.summary ?? {
    globalSales: 0,
    consolidatedGdsCost: 0,
    consolidatedMarkupProfit: 0,
    outstandingBalance: 0,
  };

  const consolidatedPl = profitLoss(summary.consolidatedMarkupProfit);

  const dayGroups = useMemo(() => groupByDay(rows, (r) => r.issueDate, dateSort), [rows, dateSort]);

  const activeFilterCount = useMemo(
    () => Object.values(appliedFilters).filter((v) => String(v ?? "").trim() !== "").length,
    [appliedFilters]
  );

  const handleSearch = () => setAppliedFilters(draftFilters);
  const handleClear = () => {
    setDraftFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
  };

  const withCopy = (copy: LedgerCopy) => {
    const params = new URLSearchParams(queryString);
    params.set("copy", copy);
    return params.toString();
  };

  const exportExcel = (copy: LedgerCopy) => {
    const a = document.createElement("a");
    a.href = `/api/ledger/excel?${withCopy(copy)}`;
    a.click();
  };

  const exportCsv = (copy: LedgerCopy) => {
    const cols = ledgerColumnsFor(copy);
    const lines = [cols.map((c) => c.label).join(",")];
    for (const row of rows) {
      const values = cols.map((c) => {
        const v = row[c.key];
        const str =
          c.key === "issueDate" || c.key === "dueDate"
            ? fmtDateShort(String(v ?? ""))
            : c.key === "markup"
              ? Number(v ?? 0).toFixed(2)
              : typeof v === "number"
                ? v.toFixed(2)
                : String(v ?? "");
        return `"${str.replace(/"/g, '""')}"`;
      });
      lines.push(values.join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Master-Sales-Ledger-${copy === "customer" ? "Customer" : "Office"}-Copy.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const bspStatementExcel = () => {
    const a = document.createElement("a");
    a.href = `/api/ledger/bsp-statement/excel?${queryString}`;
    a.click();
  };

  const [bspBusy, setBspBusy] = useState<string | null>(null);

  const fetchBspPdf = async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`/api/ledger/bsp-statement/pdf?${queryString}`);
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        return await res.blob();
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 800));
      }
    }
    throw lastErr;
  };

  const bspStatementPdf = async () => {
    setBspBusy("Preparing BSP Statement PDF…");
    try {
      const blob = await fetchBspPdf();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "BSP-Statement-Report.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      window.alert("Could not generate the BSP Statement PDF. Please try again.");
    } finally {
      setBspBusy(null);
    }
  };

  const bspStatementPrint = async () => {
    setBspBusy("Preparing BSP Statement for print…");
    try {
      const blob = await fetchBspPdf();
      const url = URL.createObjectURL(blob);
      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
      frame.src = url;
      frame.onload = () => {
        setTimeout(() => {
          try {
            frame.contentWindow?.focus();
            frame.contentWindow?.print();
          } catch {
            window.open(url, "_blank");
          }
        }, 400);
      };
      document.body.appendChild(frame);
      setTimeout(() => {
        frame.remove();
        URL.revokeObjectURL(url);
      }, 5 * 60000);
    } catch {
      window.alert("Could not prepare the BSP Statement for print. Please try again.");
    } finally {
      setBspBusy(null);
    }
  };

  const savePdf = (copy: LedgerCopy) => {
    window.open(`/api/ledger/pdf?${withCopy(copy)}`, "_blank");
  };

  const printLedger = (copy: LedgerCopy) => {
    const win = window.open(`/api/ledger/pdf?${withCopy(copy)}#print`, "_blank");
    if (win) {
      const timer = setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          /* PDF viewer handles printing */
        }
      }, 1600);
      win.addEventListener?.("beforeunload", () => clearTimeout(timer));
    }
  };

  return (
    <>
      {bspBusy && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          {bspBusy}
        </div>
      )}
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
            <BookOpenText size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Full Master Sales Ledger</h1>
            <p className="text-[11px] text-gray-400">
              Global consolidated travel enterprise statement comprising all Ticketing registers and Auxiliary journals.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-gray-200 p-0.5 bg-gray-50">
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
          <ExportMenu
            onExcel={exportExcel}
            onCsv={exportCsv}
            onPdf={savePdf}
            onPrint={printLedger}
            onBspExcel={bspStatementExcel}
            onBspPdf={bspStatementPdf}
            onBspPrint={bspStatementPrint}
            officeCount={LEDGER_COLUMNS.length}
            customerCount={ledgerColumnsFor("customer").length}
          />
        </div>
      </div>

      <div className="p-8 space-y-5">
        {/* Year + month navigation — filters every ledger row, summary card and export */}
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        {/* Summary cards */}
        <div className="grid grid-cols-4 gap-4">
          <SummaryCard icon={TrendingUp} label="Global Enterprise Sales" value={fmtMoney(summary.globalSales)} />
          <SummaryCard icon={Fuel} label="Consolidated GDS Cost" value={fmtMoney(summary.consolidatedGdsCost)} accent="text-blue-600" />
          <SummaryCard
            icon={DollarSign}
            label={consolidatedPl.kind === "LOSS" ? "Consolidated Markup Loss" : "Consolidated Markup Profit"}
            value={fmtMoney(consolidatedPl.amount)}
            accent={
              consolidatedPl.kind === "PROFIT"
                ? "text-emerald-600"
                : consolidatedPl.kind === "LOSS"
                  ? "text-red-600"
                  : "text-gray-400"
            }
          />
          <SummaryCard icon={Wallet} label="Outstanding Account Balance" value={fmtMoney(summary.outstandingBalance)} accent="text-amber-600" />
        </div>

        {/* Advanced filter console */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <button
            onClick={() => setFilterOpen((s) => !s)}
            className={`w-full flex items-center justify-between px-5 py-3.5 hover:bg-gray-50/70 transition-colors ${
              filterOpen ? "border-b border-gray-100" : ""
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <SlidersHorizontal size={14} className="text-gray-400" /> ADVANCED FILTER CONSOLE
              {activeFilterCount > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {activeFilterCount} ACTIVE
                </span>
              )}
            </span>
            <span className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
              {filterOpen ? "Hide Filters" : "Show Filters"}
              {filterOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
          </button>

          {filterOpen && (
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-4 gap-3">
                <Field label="Smart Search">
                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      value={draftFilters.search}
                      onChange={(e) => setDraftFilters({ ...draftFilters, search: e.target.value })}
                      placeholder="Customer, Passenger, Ticket, Inv, PO..."
                      className="w-full border border-gray-200 rounded-lg pl-7 pr-2 py-2 text-xs"
                    />
                  </div>
                </Field>
                <Field label="Issue Date From">
                  <input
                    type="date"
                    value={draftFilters.dateFrom}
                    onChange={(e) => setDraftFilters({ ...draftFilters, dateFrom: e.target.value })}
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <Field label="Issue Date To">
                  <input
                    type="date"
                    value={draftFilters.dateTo}
                    onChange={(e) => setDraftFilters({ ...draftFilters, dateTo: e.target.value })}
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <SelectField
                  label="Customer"
                  value={draftFilters.customer}
                  onChange={(v) => setDraftFilters({ ...draftFilters, customer: v })}
                  options={optionsQuery.data?.customers ?? []}
                  allLabel="All Customers"
                />
              </div>

              <div className="grid grid-cols-5 gap-3">
                <SelectField
                  label="Airline (All)"
                  value={draftFilters.airline}
                  onChange={(v) => setDraftFilters({ ...draftFilters, airline: v })}
                  options={optionsQuery.data?.airlines ?? []}
                  allLabel="All Airlines"
                />
                <SelectField
                  label="Agent"
                  value={draftFilters.agent}
                  onChange={(v) => setDraftFilters({ ...draftFilters, agent: v })}
                  options={optionsQuery.data?.agents ?? []}
                  allLabel="All Agents"
                />
                <SelectField
                  label="Type"
                  value={draftFilters.type}
                  onChange={(v) => setDraftFilters({ ...draftFilters, type: v })}
                  options={optionsQuery.data?.types ?? []}
                  allLabel="All Service Types"
                />
                <SelectField
                  label="GDS"
                  value={draftFilters.gds}
                  onChange={(v) => setDraftFilters({ ...draftFilters, gds: v })}
                  options={optionsQuery.data?.gdsList ?? []}
                  allLabel="All GDS"
                />
                <SelectField
                  label="Carrier Supplier"
                  value={draftFilters.carrierSupplier}
                  onChange={(v) => setDraftFilters({ ...draftFilters, carrierSupplier: v })}
                  options={(optionsQuery.data as any)?.carrierSuppliers ?? []}
                  allLabel="All Carrier Suppliers"
                />
              </div>

              <div className="grid grid-cols-5 gap-3">
                <Field label="PO Number">
                  <input
                    value={draftFilters.poNumber}
                    onChange={(e) => setDraftFilters({ ...draftFilters, poNumber: e.target.value })}
                    placeholder="Search PO..."
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <Field label="Invoice #">
                  <input
                    value={draftFilters.invoiceNumber}
                    onChange={(e) => setDraftFilters({ ...draftFilters, invoiceNumber: e.target.value })}
                    placeholder="Search Invoice..."
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <Field label="Booking Ref">
                  <input
                    value={draftFilters.bookingRef}
                    onChange={(e) => setDraftFilters({ ...draftFilters, bookingRef: e.target.value })}
                    placeholder="Search Booking Ref..."
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <Field label="Ticket No">
                  <input
                    value={draftFilters.ticketNo}
                    onChange={(e) => setDraftFilters({ ...draftFilters, ticketNo: e.target.value })}
                    placeholder="Search Ticket No..."
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <SelectField
                  label="Class (COS)"
                  value={draftFilters.cos}
                  onChange={(v) => setDraftFilters({ ...draftFilters, cos: v })}
                  options={optionsQuery.data?.classes ?? []}
                  allLabel="All COS Classes"
                />
              </div>

              <div className="grid grid-cols-4 gap-3">
                <Field label="Passenger">
                  <input
                    value={draftFilters.passenger}
                    onChange={(e) => setDraftFilters({ ...draftFilters, passenger: e.target.value })}
                    placeholder="Search Passenger..."
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <Field label="Sector">
                  <input
                    value={draftFilters.sector}
                    onChange={(e) => setDraftFilters({ ...draftFilters, sector: e.target.value })}
                    placeholder="Search sector (e.g. CMB-DXB)..."
                    className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
                  />
                </Field>
                <div className="col-span-2 flex items-end gap-2">
                  <GradientButton onClick={handleSearch} className="flex items-center gap-1.5">
                    <Search size={14} /> Search
                  </GradientButton>
                  <button
                    onClick={handleClear}
                    className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-4 py-2.5 rounded-xl"
                  >
                    <X size={14} /> Clear Filters
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-4 pt-1">
                <span className="text-[11px] text-gray-400 self-center">Export options:</span>

                <div className="flex items-center rounded-lg border border-gray-200 p-0.5 bg-gray-50">
                  <button
                    onClick={() => setExportCopy("office")}
                    className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-md ${
                      exportCopy === "office" ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white" : "text-gray-500"
                    }`}
                  >
                    <Building2 size={12} /> Office Copy
                  </button>
                  <button
                    onClick={() => setExportCopy("customer")}
                    className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-md ${
                      exportCopy === "customer" ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white" : "text-gray-500"
                    }`}
                  >
                    <UserRound size={12} /> Customer Copy
                  </button>
                </div>

                <span className="text-[10px] text-gray-400">
                  {exportCopy === "office"
                    ? `Full details — all ${LEDGER_COLUMNS.length} columns`
                    : `Limited — ${ledgerColumnsFor("customer").length} columns, costs & margin hidden`}
                </span>

                <button onClick={() => exportExcel(exportCopy)} className="flex items-center gap-1 text-xs font-medium text-emerald-600">
                  <FileSpreadsheet size={13} /> Excel
                </button>
                <button onClick={() => exportCsv(exportCopy)} className="flex items-center gap-1 text-xs font-medium text-emerald-600">
                  <FileDown size={13} /> CSV
                </button>
                <button onClick={() => savePdf(exportCopy)} className="flex items-center gap-1 text-xs font-medium text-red-600">
                  <FileText size={13} /> PDF
                </button>
                <button onClick={() => printLedger(exportCopy)} className="flex items-center gap-1 text-xs font-medium text-gray-600">
                  <Printer size={13} /> Print
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Data table */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-2.5 bg-blue-50/50 border-b border-gray-100 text-[11px] font-medium text-blue-700 text-right">
            Cumulative Volume: {fmtMoney(rows.reduce((s, r) => s + r.invAmount, 0))}
          </div>
          <div className="overflow-x-auto">
            {ledgerQuery.isLoading ? (
              <div className="p-10 text-center text-sm text-gray-400">Loading...</div>
            ) : rows.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-2">
                <BookOpenText size={26} className="text-gray-300" />
                No ledger entries match these filters.
              </div>
            ) : (
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-gray-900">
                    {LEDGER_COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        className={`px-3 py-2.5 text-[10px] font-semibold text-white uppercase tracking-wide ${
                          col.align === "right" ? "text-right" : "text-left"
                        }`}
                      >
                        {col.label}
                        {col.key === "issueDate" && (
                          <DateSortToggle dir={dateSort} onChange={setDateSort} />
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                {dayView ? (
                  dayGroups.map((group) => {
                    const dayInv = group.rows.reduce((s, r) => s + r.invAmount, 0);
                    const dayDue = group.rows.reduce((s, r) => s + r.due, 0);
                    return (
                      <tbody key={group.key}>
                        <tr className="bg-blue-50/70 border-y border-blue-100">
                          <td colSpan={4} className="px-3 py-1.5">
                            <span className="text-[11px] font-semibold text-gray-900">{fmtDateShort(group.key)}</span>
                            <span className="text-[10px] text-gray-400 ml-2">{group.rows.length} entries</span>
                          </td>
                          <td
                            colSpan={LEDGER_COLUMNS.length - 4}
                            className="px-3 py-1.5 text-right text-[10px] font-semibold text-gray-700 tabular-nums"
                          >
                            DAY TOTAL — Inv Amount {fmtNumber(dayInv)} · Due{" "}
                            <span className="text-red-600">{fmtNumber(dayDue)}</span>
                          </td>
                        </tr>
                        {group.rows.map((row, idx) => (
                          <LedgerTableRow key={idx} row={row} />
                        ))}
                      </tbody>
                    );
                  })
                ) : (
                <tbody>
                  {rows.map((row, idx) => (
                    <LedgerTableRow key={idx} row={row} />
                  ))}
                </tbody>
                )}
              </table>
            )}
          </div>
        </div>
      </div>
    </>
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function SelectField({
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
    <Field label={label}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </Field>
  );
}

function ExportMenu({
  onExcel,
  onCsv,
  onPdf,
  onPrint,
  onBspExcel,
  onBspPdf,
  onBspPrint,
  officeCount,
  customerCount,
}: {
  onExcel: (copy: LedgerCopy) => void;
  onCsv: (copy: LedgerCopy) => void;
  onPdf: (copy: LedgerCopy) => void;
  onPrint: (copy: LedgerCopy) => void;
  onBspExcel: () => void;
  onBspPdf: () => void;
  onBspPrint: () => void;
  officeCount: number;
  customerCount: number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const Group = ({
    copy,
    icon: Icon,
    title,
    caption,
  }: {
    copy: LedgerCopy;
    icon: any;
    title: string;
    caption: string;
  }) => (
    <div className="px-3 py-2.5">
      <div className="flex items-center gap-2 mb-0.5">
        <Icon size={13} className={copy === "office" ? "text-gray-900" : "text-blue-600"} />
        <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">{title}</span>
      </div>
      <p className="text-[10px] text-gray-400 mb-2 pl-[21px]">{caption}</p>
      <div className="flex items-center gap-1.5 pl-[21px]">
        <MenuAction icon={FileSpreadsheet} label="Excel" tone="emerald" onClick={() => { onExcel(copy); setOpen(false); }} />
        <MenuAction icon={FileDown} label="CSV" tone="emerald" onClick={() => { onCsv(copy); setOpen(false); }} />
        <MenuAction icon={FileText} label="PDF" tone="red" onClick={() => { onPdf(copy); setOpen(false); }} />
        <MenuAction icon={Printer} label="Print" tone="gray" onClick={() => { onPrint(copy); setOpen(false); }} />
      </div>
    </div>
  );

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((s) => !s)}
        className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-95 text-white text-sm font-medium px-3.5 py-2 rounded-lg"
      >
        <Download size={15} /> Export
        <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[330px] bg-white border border-gray-200 rounded-xl shadow-lg shadow-gray-200/60 z-30 overflow-hidden">
          <div className="px-3 py-2 border-b border-gray-100 text-[10px] font-semibold text-gray-400 uppercase tracking-wide">
            Choose copy type
          </div>
          <Group
            copy="office"
            icon={Building2}
            title="Office Copy"
            caption={`Full details — all ${officeCount} columns incl. fare, commission & markup`}
          />
          <div className="h-px bg-gray-100" />
          <Group
            copy="customer"
            icon={UserRound}
            title="Customer Copy"
            caption={`${customerCount} columns only — cost, commission & margin withheld`}
          />
          <div className="h-px bg-gray-100" />
          <div className="px-3 py-2.5">
            <div className="flex items-center gap-2 mb-0.5">
              <Plane size={13} className="text-violet-600" />
              <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">BSP Statement Report</span>
            </div>
            <p className="text-[10px] text-gray-400 mb-2 pl-[21px]">
              Day-to-day sales, separated per issue date with day totals — ticket, add-ons, markup &amp; invoice amount
            </p>
            <div className="flex items-center gap-1.5 pl-[21px]">
              <MenuAction icon={FileSpreadsheet} label="Excel" tone="emerald" onClick={() => { onBspExcel(); setOpen(false); }} />
              <MenuAction icon={FileText} label="PDF" tone="red" onClick={() => { onBspPdf(); setOpen(false); }} />
              <MenuAction icon={Printer} label="Print" tone="gray" onClick={() => { onBspPrint(); setOpen(false); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuAction({
  icon: Icon,
  label,
  tone,
  onClick,
}: {
  icon: any;
  label: string;
  tone: "emerald" | "red" | "gray";
  onClick: () => void;
}) {
  const tones = {
    emerald: "text-emerald-700 border-emerald-200 hover:bg-emerald-50",
    red: "text-red-600 border-red-200 hover:bg-red-50",
    gray: "text-gray-600 border-gray-200 hover:bg-gray-50",
  } as const;
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1 text-[11px] font-medium px-2 py-1.5 rounded-lg border ${tones[tone]}`}
    >
      <Icon size={12} /> {label}
    </button>
  );
}

function LedgerTableRow({ row }: { row: LedgerRow }) {
  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50">
      {LEDGER_COLUMNS.map((col) => {
        const value = row[col.key];
        if (col.key === "invoiceNumber") {
          return (
            <td key={col.key} className="px-3 py-2 whitespace-nowrap">
              <InvoiceLink invoiceId={row.invoiceId} invoiceNumber={row.invoiceNumber} />
            </td>
          );
        }
        if (col.key === "poNumber") {
          return (
            <td key={col.key} className="px-3 py-2 whitespace-nowrap">
              <PoLink poId={row.poId} poNumber={row.poNumber} />
            </td>
          );
        }
        if (col.key === "paymentStatus" || col.key === "bspStatus") {
          const tone = col.key === "paymentStatus" ? paymentStatusColor(String(value)) : bspStatusColor(String(value));
          return (
            <td key={col.key} className="px-3 py-2">
              <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${tone}`}>{value}</span>
            </td>
          );
        }
        if (col.key === "markup") {
          const pl = profitLoss(Number(value ?? 0));
          return (
            <td
              key={col.key}
              className={`px-3 py-2 text-right whitespace-nowrap tabular-nums font-medium ${
                pl.kind === "PROFIT" ? "text-emerald-600" : pl.kind === "LOSS" ? "text-red-600" : "text-gray-400"
              }`}
            >
              {fmtNumber(pl.amount)}
            </td>
          );
        }
        const display =
          col.key === "issueDate" || col.key === "dueDate"
            ? fmtDateShort(String(value ?? "")) || "-"
            : typeof value === "number"
              ? fmtNumber(value)
              : value ?? "-";
        return (
          <td
            key={col.key}
            className={`px-3 py-2 text-gray-700 ${col.align === "right" ? "text-right tabular-nums" : ""} ${
              col.key === "invoiceNumber" ? "font-medium text-gray-900" : ""
            }`}
          >
            {display}
          </td>
        );
      })}
    </tr>
  );
}
