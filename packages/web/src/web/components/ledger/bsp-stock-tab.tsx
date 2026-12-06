import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MonthTabs, monthParams, useMonthFilter } from "../ui/month-tabs";
import { Link } from "wouter";
import {
  CalendarDays,
  FileSpreadsheet,
  FileText,
  Layers,
  Pencil,
  Plane,
  Printer,
  Receipt,
  Search,
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import { fmtDateShort, fmtMoney, fmtNumber } from "../../lib/format";
import { GradientButton } from "../ui/info-card";
import { InvoiceLink, PoLink } from "./record-links";

export type BspStockRow = {
  poId: number;
  poNumber: string;
  invoiceId: number | null;
  invoiceNumber: string;
  issueDate: string;
  carrierSupplier: string;
  customer: string;
  sType: string;
  gdsEngine: string;
  al: string;
  documentNo: string;
  sector: string;
  passengerName: string;
  cos: string;
  total: number;
  status: string;
};

type BspStockSummary = {
  documents: number;
  purchaseOrders: number;
  days: number;
  totalValue: number;
  carriers: number;
  byStatus: { status: string; documents: number; total: number }[];
  byType: { sType: string; documents: number; total: number }[];
  byDay: { date: string; documents: number; total: number }[];
};

const emptyFilters = {
  dateFrom: "",
  dateTo: "",
  carrier: "",
  customer: "",
  sType: "",
  gds: "",
  al: "",
  status: "",
  search: "",
};

const emptySummary: BspStockSummary = {
  documents: 0,
  purchaseOrders: 0,
  days: 0,
  totalValue: 0,
  carriers: 0,
  byStatus: [],
  byType: [],
  byDay: [],
};

const COLUMN_COUNT = 15;

function statusColor(status: string) {
  switch (status) {
    case "Completed":
    case "Invoiced":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Issued":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Cancelled":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

function sTypeColor(sType: string) {
  switch (sType) {
    case "Void":
    case "Refund":
    case "ADM":
      return "bg-red-50 text-red-700 border-red-200";
    case "Reissue":
    case "EMD":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "ACM":
      return "bg-violet-50 text-violet-700 border-violet-200";
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}

/** Split the register into day buckets, newest day first. */
function groupByDay(rows: BspStockRow[]) {
  const map = new Map<string, BspStockRow[]>();
  for (const r of rows) {
    const key = r.issueDate || "—";
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  return [...map.entries()]
    .map(([date, dayRows]) => ({
      date,
      rows: dayRows,
      total: dayRows.reduce((s, r) => s + r.total, 0),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function BspStockTab() {
  const [draft, setDraft] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const monthFilter = useMonthFilter();

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(applied).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    // The month tab narrows the range the API already understands, so summaries
    // and exports stay in step with the month on screen.
    const range = monthParams(monthFilter.month, applied.dateFrom, applied.dateTo);
    params.set("dateFrom", range.dateFrom);
    params.set("dateTo", range.dateTo);
    return params.toString();
  }, [applied, monthFilter.month]);

  const stockQuery = useQuery({
    queryKey: ["bsp-stock", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/bsp-stock${queryString ? `?${queryString}` : ""}`);
      return res.json() as Promise<{ rows: BspStockRow[]; summary: BspStockSummary }>;
    },
  });

  const optionsQuery = useQuery({
    queryKey: ["bsp-stock-options"],
    queryFn: async () => {
      const res = await fetch("/api/bsp-stock/options");
      return res.json() as Promise<{
        carriers: string[];
        customers: string[];
        sTypes: string[];
        gdsList: string[];
        alCodes: string[];
        classes: string[];
        statuses: string[];
      }>;
    },
  });

  const rows = stockQuery.data?.rows ?? [];
  const summary = stockQuery.data?.summary ?? emptySummary;
  const days = useMemo(() => groupByDay(rows), [rows]);

  const savePdf = () => window.open(`/api/bsp-stock/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
  const exportExcel = () => {
    const a = document.createElement("a");
    a.href = `/api/bsp-stock/excel${queryString ? `?${queryString}` : ""}`;
    a.click();
  };
  const printRegister = () => {
    const win = window.open(`/api/bsp-stock/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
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

  return (
    <>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
            <Ticket size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">IATA BSP Stock Register</h1>
            <p className="text-[11px] text-gray-400">
              Auto-posted from Purchase Information &amp; Bookings · every ticket document listed day by day
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={savePdf}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-red-600 text-xs font-medium px-3 py-2 rounded-xl"
          >
            <FileText size={13} /> PDF
          </button>
          <button
            onClick={exportExcel}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-emerald-600 text-xs font-medium px-3 py-2 rounded-xl"
          >
            <FileSpreadsheet size={13} /> Excel
          </button>
          <button
            onClick={printRegister}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs font-medium px-3 py-2 rounded-xl"
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      <div className="p-8 space-y-5">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        <div className="grid grid-cols-4 gap-4">
          <StatCard icon={Ticket} label="Documents Issued" value={String(summary.documents)} accent="text-blue-600" />
          <StatCard icon={CalendarDays} label="Trading Days" value={String(summary.days)} />
          <StatCard icon={Layers} label="Purchase Orders" value={String(summary.purchaseOrders)} />
          <StatCard
            icon={Wallet}
            label="Stock Value (LKR)"
            value={fmtNumber(summary.totalValue)}
            accent="text-violet-600"
          />
        </div>

        {/* Filters */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-6 gap-3">
            <Field label="From">
              <input
                type="date"
                value={draft.dateFrom}
                onChange={(e) => setDraft({ ...draft, dateFrom: e.target.value })}
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
            <Field label="To">
              <input
                type="date"
                value={draft.dateTo}
                onChange={(e) => setDraft({ ...draft, dateTo: e.target.value })}
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
            <SelectField
              label="Carrier / Supplier"
              value={draft.carrier}
              onChange={(v) => setDraft({ ...draft, carrier: v })}
              options={optionsQuery.data?.carriers ?? []}
              allLabel="All carriers"
            />
            <SelectField
              label="Customer"
              value={draft.customer}
              onChange={(v) => setDraft({ ...draft, customer: v })}
              options={optionsQuery.data?.customers ?? []}
              allLabel="All customers"
            />
            <SelectField
              label="S-Type"
              value={draft.sType}
              onChange={(v) => setDraft({ ...draft, sType: v })}
              options={optionsQuery.data?.sTypes ?? []}
              allLabel="All types"
            />
            <SelectField
              label="GDS Engine"
              value={draft.gds}
              onChange={(v) => setDraft({ ...draft, gds: v })}
              options={optionsQuery.data?.gdsList ?? []}
              allLabel="All GDS"
            />
            <SelectField
              label="AL Code"
              value={draft.al}
              onChange={(v) => setDraft({ ...draft, al: v })}
              options={optionsQuery.data?.alCodes ?? []}
              allLabel="All AL codes"
            />
            <SelectField
              label="Status"
              value={draft.status}
              onChange={(v) => setDraft({ ...draft, status: v })}
              options={optionsQuery.data?.statuses ?? []}
              allLabel="All statuses"
            />
            <div className="col-span-2">
              <Field label="Search">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    value={draft.search}
                    onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && setApplied(draft)}
                    placeholder="Document no, PO, invoice, passenger, sector..."
                    className="w-full border border-gray-200 rounded-lg pl-7 pr-2 py-2 text-xs"
                  />
                </div>
              </Field>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <GradientButton onClick={() => setApplied(draft)} className="flex items-center gap-1.5">
              <Search size={14} /> Apply Filters
            </GradientButton>
            <button
              onClick={() => {
                setDraft(emptyFilters);
                setApplied(emptyFilters);
              }}
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-4 py-2.5 rounded-xl"
            >
              <X size={14} /> Clear
            </button>
          </div>
        </div>

        {/* Register table — grouped day to day */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-gray-900">
                  {[
                    "Issue Date",
                    "PO Number",
                    "Invoice Number",
                    "Carrier / Supplier",
                    "Customer",
                    "S-Type",
                    "GDS Engine",
                    "AL",
                    "Document No",
                    "Sector",
                    "Passenger Name",
                    "COS",
                  ].map((h) => (
                    <th
                      key={h}
                      className="px-3 py-2.5 text-left text-[10px] font-semibold text-white uppercase tracking-wide"
                    >
                      {h}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right text-[10px] font-semibold text-white uppercase tracking-wide">
                    Total (LKR)
                  </th>
                  <th className="px-3 py-2.5 text-left text-[10px] font-semibold text-white uppercase tracking-wide">
                    Status
                  </th>
                  <th className="px-3 py-2.5 text-right text-[10px] font-semibold text-white uppercase tracking-wide">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {stockQuery.isLoading ? (
                  <tr>
                    <td colSpan={COLUMN_COUNT} className="p-10 text-center text-sm text-gray-400">
                      Loading...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMN_COUNT} className="p-10 text-center text-sm text-gray-400">
                      No stock documents yet. Ticket documents appear here automatically once a purchase order with
                      "Post to BSP Stock Register" enabled is saved.
                    </td>
                  </tr>
                ) : (
                  days.map((day) => (
                    <DayBlock key={day.date} date={day.date} rows={day.rows} total={day.total} />
                  ))
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-900">
                    <td
                      colSpan={12}
                      className="px-3 py-3 text-[11px] font-semibold text-gray-900 uppercase tracking-wide"
                    >
                      Grand Total — {summary.documents} document{summary.documents === 1 ? "" : "s"} over{" "}
                      {summary.days} day{summary.days === 1 ? "" : "s"}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums font-bold text-blue-700">
                      {fmtNumber(summary.totalValue)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Breakdowns */}
        <div className="grid grid-cols-2 gap-4">
          <BreakdownCard
            title="Stock by S-Type"
            icon={Ticket}
            rows={summary.byType.map((t) => ({ label: t.sType, documents: t.documents, total: t.total }))}
          />
          <BreakdownCard
            title="Stock by PO Status"
            icon={Plane}
            rows={summary.byStatus.map((s) => ({ label: s.status, documents: s.documents, total: s.total }))}
          />
        </div>

        {/* Day-by-day summary */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-100">
            <CalendarDays size={14} className="text-gray-400" />
            <span className="text-sm font-semibold text-gray-900">Day-to-Day Stock Movement</span>
          </div>
          {summary.byDay.length === 0 ? (
            <div className="px-5 py-6 text-xs text-gray-400">Nothing posted yet.</div>
          ) : (
            <div className="divide-y divide-gray-50">
              {summary.byDay.map((d) => (
                <div key={d.date} className="flex items-center justify-between px-5 py-2.5">
                  <span className="text-xs font-medium text-gray-900 tracking-wide">{fmtDateShort(d.date) || "—"}</span>
                  <div className="flex items-center gap-6">
                    <span className="text-[11px] text-gray-400 tabular-nums">
                      {d.documents} document{d.documents === 1 ? "" : "s"}
                    </span>
                    <span className="text-xs font-semibold text-gray-900 tabular-nums w-32 text-right">
                      {fmtMoney(d.total)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Summary bar */}
        <div className="rounded-2xl bg-gray-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="text-[11px] uppercase tracking-widest text-gray-400">BSP Stock Position</div>
          <div className="flex items-center gap-8">
            <SummaryPill label="Documents" value={String(summary.documents)} />
            <SummaryPill label="Carriers" value={String(summary.carriers)} />
            <SummaryPill label="Trading Days" value={String(summary.days)} />
            <SummaryPill label="Stock Value" value={fmtMoney(summary.totalValue)} tone="text-blue-400" />
          </div>
        </div>
      </div>
    </>
  );
}

/** One day of the register: a banded header, its documents, and a day subtotal. */
function DayBlock({ date, rows, total }: { date: string; rows: BspStockRow[]; total: number }) {
  return (
    <>
      <tr className="bg-gradient-to-r from-blue-50 to-violet-50 border-y border-blue-100">
        <td colSpan={12} className="px-3 py-2">
          <div className="flex items-center gap-2">
            <CalendarDays size={13} className="text-blue-600" />
            <span className="text-[11px] font-semibold text-gray-900 tracking-wide">
              {fmtDateShort(date) || "NO DATE"}
            </span>
            <span className="text-[10px] text-gray-500">
              {rows.length} document{rows.length === 1 ? "" : "s"}
            </span>
          </div>
        </td>
        <td className="px-3 py-2 text-right text-[11px] font-semibold text-blue-700 tabular-nums">
          {fmtNumber(total)}
        </td>
        <td colSpan={2} />
      </tr>

      {rows.map((row, idx) => (
        <tr key={`${row.poNumber}-${row.documentNo}-${idx}`} className="border-b border-gray-50 hover:bg-gray-50">
          <td className="px-3 py-2.5 text-gray-600">{fmtDateShort(row.issueDate) || "-"}</td>
          <td className="px-3 py-2.5">
            <PoLink poId={row.poId} poNumber={row.poNumber} />
          </td>
          <td className="px-3 py-2.5">
            <InvoiceLink invoiceId={row.invoiceId} invoiceNumber={row.invoiceNumber} />
          </td>
          <td className="px-3 py-2.5 text-gray-900">{row.carrierSupplier || "-"}</td>
          <td className="px-3 py-2.5 text-gray-600">{row.customer || "-"}</td>
          <td className="px-3 py-2.5">
            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${sTypeColor(row.sType)}`}>
              {row.sType}
            </span>
          </td>
          <td className="px-3 py-2.5 text-gray-600">{row.gdsEngine || "-"}</td>
          <td className="px-3 py-2.5 font-medium text-gray-900 tabular-nums">{row.al || "-"}</td>
          <td className="px-3 py-2.5 text-gray-900 tabular-nums">{row.documentNo || "-"}</td>
          <td className="px-3 py-2.5 font-medium text-gray-900 tracking-wide">{row.sector || "-"}</td>
          <td className="px-3 py-2.5 text-gray-600">{row.passengerName || "-"}</td>
          <td className="px-3 py-2.5 text-gray-500">{row.cos || "-"}</td>
          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-gray-900">{fmtNumber(row.total)}</td>
          <td className="px-3 py-2.5">
            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusColor(row.status)}`}>
              {row.status}
            </span>
          </td>
          <td className="px-3 py-2.5">
            <div className="flex items-center justify-end gap-1">
              <Link
                href={`/purchase-orders/${row.poId}/edit`}
                title="Open purchase order"
                className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-blue-600 hover:bg-gray-50"
              >
                <Pencil size={13} />
              </Link>
              {row.invoiceId ? (
                <Link
                  href={`/invoices/${row.invoiceId}`}
                  title="Open invoice"
                  className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-blue-600 hover:bg-gray-50"
                >
                  <Receipt size={13} />
                </Link>
              ) : (
                <span
                  title="No invoice raised yet"
                  className="w-7 h-7 rounded-lg border border-gray-100 flex items-center justify-center text-gray-300"
                >
                  <Receipt size={13} />
                </span>
              )}
            </div>
          </td>
        </tr>
      ))}

      <tr className="bg-gray-50/70 border-b border-gray-200">
        <td colSpan={12} className="px-3 py-2 text-right text-[10px] font-medium text-gray-500 uppercase tracking-wide">
          {fmtDateShort(date) || "NO DATE"} subtotal
        </td>
        <td className="px-3 py-2 text-right text-[11px] font-bold text-gray-900 tabular-nums">{fmtNumber(total)}</td>
        <td colSpan={2} />
      </tr>
    </>
  );
}

function BreakdownCard({
  title,
  icon: Icon,
  rows,
}: {
  title: string;
  icon: any;
  rows: { label: string; documents: number; total: number }[];
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-100">
        <Icon size={14} className="text-gray-400" />
        <span className="text-sm font-semibold text-gray-900">{title}</span>
      </div>
      {rows.length === 0 ? (
        <div className="px-5 py-6 text-xs text-gray-400">Nothing posted yet.</div>
      ) : (
        <div className="divide-y divide-gray-50">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between px-5 py-2.5">
              <span className="text-xs text-gray-900">{r.label}</span>
              <div className="flex items-center gap-6">
                <span className="text-[11px] text-gray-400 tabular-nums">
                  {r.documents} doc{r.documents === 1 ? "" : "s"}
                </span>
                <span className="text-xs font-semibold text-gray-900 tabular-nums w-32 text-right">
                  {fmtMoney(r.total)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SummaryPill({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-wider text-gray-400">{label}</div>
      <div className={`text-sm font-semibold tabular-nums ${tone ?? "text-white"}`}>{value}</div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, accent }: { icon: any; label: string; value: string; accent?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-center gap-2 text-gray-400 mb-2.5">
        <Icon size={14} />
        <span className="text-[11px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-xl font-semibold tabular-nums ${accent ?? "text-gray-900"}`}>{value}</div>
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
        className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs bg-white"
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
