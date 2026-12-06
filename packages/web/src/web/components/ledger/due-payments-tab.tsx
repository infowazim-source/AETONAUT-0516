import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MonthTabs, monthParams, useMonthFilter } from "../ui/month-tabs";
import {
  AlarmClock,
  CalendarClock,
  CalendarDays,
  Clock,
  FileSpreadsheet,
  FileText,
  List,
  Printer,
  Search,
  TriangleAlert,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { fmtDateShort, fmtMoney, fmtNumber } from "../../lib/format";
import { DateSortToggle, sortByDate, type DateSortDir } from "../ui/date-sort-toggle";
import { GradientButton } from "../ui/info-card";
import { InvoiceLink, PoLink } from "./record-links";

type AgingBucket = "Not Yet Due" | "1-30 Days" | "31-60 Days" | "61-90 Days" | "90+ Days";

export type DuePaymentRow = {
  invoiceId: number;
  invoiceNumber: string;
  poId: number | null;
  poNumber: string | null;
  issueDate: string;
  dueDate: string;
  customerId: number | null;
  customer: string;
  customerCompany: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  passengers: string;
  invoiceTotal: number;
  paid: number;
  due: number;
  daysOverdue: number;
  daysToDue: number;
  agingBucket: AgingBucket;
  dueStatus: string;
  invoiceStatus: string;
  lastPaymentDate: string | null;
  lastPaymentAmount: number;
  lastPaymentMethod: string | null;
};

type DuePaymentsSummary = {
  invoices: number;
  customers: number;
  totalInvoiced: number;
  totalPaid: number;
  totalDue: number;
  overdueAmount: number;
  overdueCount: number;
  dueTodayAmount: number;
  upcomingAmount: number;
  oldestDueDate: string | null;
  averageDaysOverdue: number;
  buckets: { bucket: AgingBucket; invoices: number; amount: number }[];
  byCustomer: { customer: string; invoices: number; due: number; oldestDueDate: string | null; maxDaysOverdue: number }[];
  byDay: { date: string; invoices: number; amount: number }[];
};

const emptySummary: DuePaymentsSummary = {
  invoices: 0,
  customers: 0,
  totalInvoiced: 0,
  totalPaid: 0,
  totalDue: 0,
  overdueAmount: 0,
  overdueCount: 0,
  dueTodayAmount: 0,
  upcomingAmount: 0,
  oldestDueDate: null,
  averageDaysOverdue: 0,
  buckets: [],
  byCustomer: [],
  byDay: [],
};

const emptyFilters = {
  search: "",
  customer: "",
  bucket: "",
  dueStatus: "",
  invoiceStatus: "",
  dateFrom: "",
  dateTo: "",
  minDue: "",
  minDaysOverdue: "",
  overdueOnly: "",
};

function bucketTone(bucket: string) {
  switch (bucket) {
    case "Not Yet Due":
      return "bg-gray-100 text-gray-600 border-gray-200";
    case "1-30 Days":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "31-60 Days":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "61-90 Days":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-red-50 text-red-700 border-red-200";
  }
}

function dueStatusTone(status: string) {
  switch (status) {
    case "Overdue":
      return "bg-red-50 text-red-700 border-red-200";
    case "Due Today":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}

function invoiceStatusTone(status: string) {
  switch (status) {
    case "Paid":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Partial":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Overdue":
      return "bg-red-50 text-red-700 border-red-200";
    case "Sent":
      return "bg-blue-50 text-blue-700 border-blue-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

/** Ascending day bands keyed on due date. */
function groupByDueDate(rows: DuePaymentRow[], dir: "asc" | "desc" = "asc") {
  const map = new Map<string, DuePaymentRow[]>();
  for (const r of rows) {
    const list = map.get(r.dueDate) ?? [];
    list.push(r);
    map.set(r.dueDate, list);
  }
  return [...map.entries()]
    .sort((a, b) => (dir === "desc" ? (a[0] < b[0] ? 1 : -1) : a[0] < b[0] ? -1 : 1))
    .map(([date, items]) => ({ date, items }));
}

const COL_COUNT = 13;

export function DuePaymentsTab() {
  const [draft, setDraft] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const monthFilter = useMonthFilter();
  const [dayView, setDayView] = useState(true);
  const [dateSort, setDateSort] = useState<DateSortDir>("desc");

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(applied).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    // The month tab narrows the due-date range the API already understands, so
    // summaries and exports stay in step with the month on screen.
    const range = monthParams(monthFilter.month, applied.dateFrom, applied.dateTo);
    params.set("dateFrom", range.dateFrom);
    params.set("dateTo", range.dateTo);
    return params.toString();
  }, [applied, monthFilter.month]);

  const dueQuery = useQuery({
    queryKey: ["due-payments", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/due-payments${queryString ? `?${queryString}` : ""}`);
      return res.json() as Promise<{ rows: DuePaymentRow[]; summary: DuePaymentsSummary; asOf: string }>;
    },
  });

  const optionsQuery = useQuery({
    queryKey: ["due-payments-options"],
    queryFn: async () => {
      const res = await fetch("/api/due-payments/options");
      return res.json() as Promise<{
        customers: string[];
        buckets: string[];
        dueStatuses: string[];
        invoiceStatuses: string[];
      }>;
    },
  });

  const rawRows = dueQuery.data?.rows ?? [];
  const rows = useMemo(() => sortByDate(rawRows, (r) => r.dueDate, dateSort), [rawRows, dateSort]);
  const summary = dueQuery.data?.summary ?? emptySummary;
  const asOf = dueQuery.data?.asOf ?? "";
  const days = useMemo(() => groupByDueDate(rows, dateSort), [rows, dateSort]);

  const activeCount = Object.values(applied).filter((v) => String(v ?? "").trim() !== "").length;

  const apply = () => setApplied(draft);
  const clear = () => {
    setDraft(emptyFilters);
    setApplied(emptyFilters);
  };

  const savePdf = () => window.open(`/api/due-payments/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
  const exportExcel = () => {
    const a = document.createElement("a");
    a.href = `/api/due-payments/excel${queryString ? `?${queryString}` : ""}`;
    a.click();
  };
  const printReport = () => {
    const win = window.open(`/api/due-payments/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
    if (win) {
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          /* the PDF viewer handles printing */
        }
      }, 1600);
    }
  };

  const setBucket = (bucket: string) => {
    const next = { ...emptyFilters, bucket: bucket === applied.bucket ? "" : bucket };
    setDraft(next);
    setApplied(next);
  };

  return (
    <>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
            <AlarmClock size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Due Payments Report</h1>
            <p className="text-[11px] text-gray-400">
              Every invoice still carrying a balance, aged from its due date{asOf ? ` — as at ${fmtDateShort(asOf)}` : ""}.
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
          <button
            onClick={exportExcel}
            className="flex items-center gap-1.5 border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-xs font-medium px-3 py-2 rounded-lg"
          >
            <FileSpreadsheet size={13} /> Export Excel
          </button>
          <button
            onClick={savePdf}
            className="flex items-center gap-1.5 border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium px-3 py-2 rounded-lg"
          >
            <FileText size={13} /> Download PDF
          </button>
          <button
            onClick={printReport}
            className="flex items-center gap-1.5 border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs font-medium px-3 py-2 rounded-lg"
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      <div className="p-8 space-y-5">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        {/* Headline stats */}
        <div className="grid grid-cols-4 gap-4">
          <StatCard
            icon={Wallet}
            label="Total Outstanding"
            value={fmtMoney(summary.totalDue)}
            caption={`${summary.invoices} invoice${summary.invoices === 1 ? "" : "s"} · ${summary.customers} customer${
              summary.customers === 1 ? "" : "s"
            }`}
          />
          <StatCard
            icon={TriangleAlert}
            label="Overdue"
            value={fmtMoney(summary.overdueAmount)}
            accent="text-red-600"
            caption={`${summary.overdueCount} invoice${summary.overdueCount === 1 ? "" : "s"} · avg ${
              summary.averageDaysOverdue
            } days late`}
          />
          <StatCard
            icon={Clock}
            label="Due Today"
            value={fmtMoney(summary.dueTodayAmount)}
            accent="text-amber-600"
            caption={asOf ? `Settlement date ${fmtDateShort(asOf)}` : "—"}
          />
          <StatCard
            icon={CalendarClock}
            label="Not Yet Due"
            value={fmtMoney(summary.upcomingAmount)}
            accent="text-blue-600"
            caption={summary.oldestDueDate ? `Oldest due date ${fmtDateShort(summary.oldestDueDate)}` : "—"}
          />
        </div>

        {/* Aging buckets */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-900">AGING ANALYSIS</span>
            <span className="text-[10px] text-gray-400">Click a bucket to filter the register</span>
          </div>
          <div className="grid grid-cols-5 divide-x divide-gray-100">
            {(summary.buckets.length ? summary.buckets : []).map((b) => {
              const share = summary.totalDue ? (b.amount / summary.totalDue) * 100 : 0;
              const active = applied.bucket === b.bucket;
              return (
                <button
                  key={b.bucket}
                  onClick={() => setBucket(b.bucket)}
                  className={`text-left px-5 py-4 transition-colors ${active ? "bg-blue-50/60" : "hover:bg-gray-50/70"}`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${bucketTone(b.bucket)}`}>
                      {b.bucket}
                    </span>
                    <span className="text-[10px] text-gray-400">{b.invoices}</span>
                  </div>
                  <div className="text-base font-semibold text-gray-900 tabular-nums">{fmtNumber(b.amount)}</div>
                  <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-600 to-violet-600"
                      style={{ width: `${Math.min(100, share)}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-gray-400 mt-1.5">{share.toFixed(1)}% of outstanding</div>
                </button>
              );
            })}
            {!summary.buckets.length && (
              <div className="col-span-5 px-5 py-6 text-center text-xs text-gray-400">No outstanding balances.</div>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              Filter Due Payments
              {activeCount > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {activeCount} ACTIVE
                </span>
              )}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <Field label="Search">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={draft.search}
                  onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                  placeholder="Invoice, PO, customer, passenger..."
                  className="w-full border border-gray-200 rounded-lg pl-7 pr-2 py-2 text-xs"
                />
              </div>
            </Field>
            <SelectField
              label="Customer"
              value={draft.customer}
              onChange={(v) => setDraft({ ...draft, customer: v })}
              options={optionsQuery.data?.customers ?? []}
              allLabel="All Customers"
            />
            <SelectField
              label="Aging Bucket"
              value={draft.bucket}
              onChange={(v) => setDraft({ ...draft, bucket: v })}
              options={optionsQuery.data?.buckets ?? []}
              allLabel="All Buckets"
            />
            <SelectField
              label="Due Status"
              value={draft.dueStatus}
              onChange={(v) => setDraft({ ...draft, dueStatus: v })}
              options={optionsQuery.data?.dueStatuses ?? []}
              allLabel="All Due Statuses"
            />
          </div>

          <div className="grid grid-cols-4 gap-3">
            <SelectField
              label="Invoice Status"
              value={draft.invoiceStatus}
              onChange={(v) => setDraft({ ...draft, invoiceStatus: v })}
              options={optionsQuery.data?.invoiceStatuses ?? []}
              allLabel="All Invoice Statuses"
            />
            <Field label="Due Date From">
              <input
                type="date"
                value={draft.dateFrom}
                onChange={(e) => setDraft({ ...draft, dateFrom: e.target.value })}
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
            <Field label="Due Date To">
              <input
                type="date"
                value={draft.dateTo}
                onChange={(e) => setDraft({ ...draft, dateTo: e.target.value })}
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
            <Field label="Minimum Balance Due (LKR)">
              <input
                type="number"
                value={draft.minDue}
                onChange={(e) => setDraft({ ...draft, minDue: e.target.value })}
                placeholder="0.00"
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
          </div>

          <div className="grid grid-cols-4 gap-3 items-end">
            <Field label="Minimum Days Overdue">
              <input
                type="number"
                value={draft.minDaysOverdue}
                onChange={(e) => setDraft({ ...draft, minDaysOverdue: e.target.value })}
                placeholder="0"
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
            <label className="flex items-center gap-2 pb-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.overdueOnly === "true"}
                onChange={(e) => setDraft({ ...draft, overdueOnly: e.target.checked ? "true" : "" })}
                className="w-4 h-4 rounded border-gray-300 accent-blue-600"
              />
              <span className="text-xs font-medium text-gray-700">Overdue invoices only</span>
            </label>
            <div className="col-span-2 flex items-center justify-end gap-2">
              <GradientButton onClick={apply} className="flex items-center gap-1.5">
                <Search size={14} /> Apply Filters
              </GradientButton>
              <button
                onClick={clear}
                className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-4 py-2.5 rounded-xl"
              >
                <X size={14} /> Clear
              </button>
            </div>
          </div>
        </div>

        {/* Register */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-2.5 bg-blue-50/50 border-b border-gray-100 text-[11px] font-medium text-blue-700 flex items-center justify-between">
            <span>
              {rows.length} outstanding invoice{rows.length === 1 ? "" : "s"} · earliest due date first
            </span>
            <span>Total Due: {fmtMoney(summary.totalDue)}</span>
          </div>
          <div className="overflow-x-auto">
            {dueQuery.isLoading ? (
              <div className="p-10 text-center text-sm text-gray-400">Loading...</div>
            ) : rows.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-2">
                <AlarmClock size={26} className="text-gray-300" />
                No due payments match these filters.
              </div>
            ) : (
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-gray-900">
                    {[
                      "INVOICE #",
                      "PO NUMBER",
                      "ISSUED",
                      "DUE DATE",
                      "CUSTOMER",
                      "PASSENGER",
                      "INV TOTAL",
                      "PAID",
                      "DUE",
                      "DAYS O/D",
                      "AGING",
                      "STATUS",
                      "LAST PAYMENT",
                    ].map((label, i) => (
                      <th
                        key={label}
                        className={`px-3 py-2.5 text-[10px] font-semibold text-white uppercase tracking-wide ${
                          i >= 6 && i <= 9 ? "text-right" : "text-left"
                        }`}
                      >
                        {label}
                        {label === "DUE DATE" && <DateSortToggle dir={dateSort} onChange={setDateSort} />}
                      </th>
                    ))}
                  </tr>
                </thead>
                {dayView ? (
                  days.map((day) => {
                    const dayTotal = day.items.reduce((s, r) => s + r.due, 0);
                    return (
                      <tbody key={day.date}>
                        <tr className="bg-blue-50/70 border-y border-blue-100">
                          <td colSpan={5} className="px-3 py-1.5">
                            <span className="text-[11px] font-semibold text-gray-900">DUE {fmtDateShort(day.date)}</span>
                            <span className="text-[10px] text-gray-400 ml-2">
                              {day.items.length} invoice{day.items.length === 1 ? "" : "s"}
                            </span>
                          </td>
                          <td
                            colSpan={COL_COUNT - 5}
                            className="px-3 py-1.5 text-right text-[10px] font-semibold text-gray-700 tabular-nums"
                          >
                            DAY TOTAL DUE — <span className="text-red-600">{fmtNumber(dayTotal)}</span>
                          </td>
                        </tr>
                        {day.items.map((row) => (
                          <DueRow key={row.invoiceId} row={row} />
                        ))}
                      </tbody>
                    );
                  })
                ) : (
                  <tbody>
                    {rows.map((row) => (
                      <DueRow key={row.invoiceId} row={row} />
                    ))}
                  </tbody>
                )}
                <tfoot>
                  <tr className="bg-gray-900 text-white">
                    <td colSpan={6} className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide">
                      Grand Total Outstanding
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtNumber(summary.totalInvoiced)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtNumber(summary.totalPaid)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtNumber(summary.totalDue)}</td>
                    <td colSpan={4} className="px-3 py-2.5 text-[10px] text-gray-300">
                      {summary.overdueCount} overdue · avg {summary.averageDaysOverdue} days late
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        </div>

        {/* Outstanding by customer */}
        {summary.byCustomer.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
              <Users size={14} className="text-gray-400" />
              <span className="text-sm font-semibold text-gray-900">OUTSTANDING BY CUSTOMER</span>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-5 py-2 text-left text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                    Customer
                  </th>
                  <th className="px-5 py-2 text-right text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                    Invoices
                  </th>
                  <th className="px-5 py-2 text-right text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                    Amount Due
                  </th>
                  <th className="px-5 py-2 text-right text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                    Oldest Due Date
                  </th>
                  <th className="px-5 py-2 text-right text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                    Max Days O/D
                  </th>
                </tr>
              </thead>
              <tbody>
                {summary.byCustomer.map((c) => (
                  <tr key={c.customer} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-5 py-2 font-medium text-gray-900">{c.customer}</td>
                    <td className="px-5 py-2 text-right text-gray-600 tabular-nums">{c.invoices}</td>
                    <td className="px-5 py-2 text-right font-semibold text-gray-900 tabular-nums">{fmtNumber(c.due)}</td>
                    <td className="px-5 py-2 text-right text-gray-600">{fmtDateShort(c.oldestDueDate ?? "") || "-"}</td>
                    <td
                      className={`px-5 py-2 text-right tabular-nums font-medium ${
                        c.maxDaysOverdue > 0 ? "text-red-600" : "text-gray-500"
                      }`}
                    >
                      {c.maxDaysOverdue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

function DueRow({ row }: { row: DuePaymentRow }) {
  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50">
      <td className="px-3 py-2">
        <InvoiceLink invoiceId={row.invoiceId} invoiceNumber={row.invoiceNumber} />
      </td>
      <td className="px-3 py-2">
        <PoLink poId={row.poId} poNumber={row.poNumber} />
      </td>
      <td className="px-3 py-2 text-gray-600">{fmtDateShort(row.issueDate) || "-"}</td>
      <td className={`px-3 py-2 font-medium ${row.daysOverdue > 0 ? "text-red-600" : "text-gray-700"}`}>
        {fmtDateShort(row.dueDate) || "-"}
      </td>
      <td className="px-3 py-2 text-gray-700">
        <span className="font-medium text-gray-900">{row.customer}</span>
        {row.customerCompany && <span className="text-gray-400"> · {row.customerCompany}</span>}
      </td>
      <td className="px-3 py-2 text-gray-600">{row.passengers}</td>
      <td className="px-3 py-2 text-right text-gray-700 tabular-nums">{fmtNumber(row.invoiceTotal)}</td>
      <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">{fmtNumber(row.paid)}</td>
      <td className="px-3 py-2 text-right font-semibold text-red-600 tabular-nums">{fmtNumber(row.due)}</td>
      <td
        className={`px-3 py-2 text-right tabular-nums font-medium ${
          row.daysOverdue > 0 ? "text-red-600" : "text-gray-400"
        }`}
      >
        {row.daysOverdue > 0 ? row.daysOverdue : row.daysToDue === 0 ? "0" : `in ${row.daysToDue}`}
      </td>
      <td className="px-3 py-2">
        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${bucketTone(row.agingBucket)}`}>
          {row.agingBucket}
        </span>
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-1">
          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${dueStatusTone(row.dueStatus)}`}>
            {row.dueStatus}
          </span>
          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${invoiceStatusTone(row.invoiceStatus)}`}>
            {row.invoiceStatus}
          </span>
        </div>
      </td>
      <td className="px-3 py-2 text-gray-600">
        {row.lastPaymentDate ? (
          <span title={row.lastPaymentMethod ?? ""}>
            {fmtDateShort(row.lastPaymentDate)}
            <span className="text-gray-400"> · {fmtNumber(row.lastPaymentAmount)}</span>
          </span>
        ) : (
          <span className="text-gray-300">No payment yet</span>
        )}
      </td>
    </tr>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  accent,
  caption,
}: {
  icon: any;
  label: string;
  value: string;
  accent?: string;
  caption?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-center gap-2 text-gray-400 mb-2.5">
        <Icon size={14} />
        <span className="text-[11px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-xl font-semibold tabular-nums ${accent ?? "text-gray-900"}`}>{value}</div>
      {caption && <div className="text-[10px] text-gray-400 mt-1.5">{caption}</div>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[10px] font-medium text-gray-500 uppercase tracking-wide mb-1.5">{label}</label>
      {children}
    </div>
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
