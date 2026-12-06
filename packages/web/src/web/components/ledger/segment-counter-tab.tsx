import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MonthTabs, monthParams, useMonthFilter } from "../ui/month-tabs";
import {
  Building2,
  FileSpreadsheet,
  FileText,
  Layers,
  Plane,
  Printer,
  Route,
  Search,
  Ticket,
  X,
} from "lucide-react";
import { fmtDateShort } from "../../lib/format";
import { DateSortToggle, sortByDate, type DateSortDir } from "../ui/date-sort-toggle";
import { GradientButton } from "../ui/info-card";

export type SegmentRow = {
  poId: number;
  poNumber: string;
  poStatus: string;
  issueDate: string;
  airlineSelection: string;
  alCode: string;
  invoiceNumber: string;
  documentNo: string;
  passengerName: string;
  sector: string;
  segments: number;
  bookingAgent: string;
  gds: string;
  customerName: string;
};

type SegmentSummary = {
  tickets: number;
  purchaseOrders: number;
  totalSegments: number;
  agents: number;
  byAgent: { agent: string; tickets: number; segments: number }[];
  byAirline: { airline: string; tickets: number; segments: number }[];
};

const emptyFilters = {
  dateFrom: "",
  dateTo: "",
  agent: "",
  airline: "",
  alCode: "",
  search: "",
};

const emptySummary: SegmentSummary = {
  tickets: 0,
  purchaseOrders: 0,
  totalSegments: 0,
  agents: 0,
  byAgent: [],
  byAirline: [],
};

export function SegmentCounterTab() {
  const [draft, setDraft] = useState(emptyFilters);
  const [dateSort, setDateSort] = useState<DateSortDir>("desc");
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

  const segmentsQuery = useQuery({
    queryKey: ["segment-counter", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/segments${queryString ? `?${queryString}` : ""}`);
      return res.json() as Promise<{ rows: SegmentRow[]; summary: SegmentSummary }>;
    },
  });

  const optionsQuery = useQuery({
    queryKey: ["segment-counter-options"],
    queryFn: async () => {
      const res = await fetch("/api/segments/options");
      return res.json() as Promise<{ agents: string[]; airlines: string[]; alCodes: string[] }>;
    },
  });

  const rawRows = segmentsQuery.data?.rows ?? [];
  const rows = useMemo(() => sortByDate(rawRows, (r) => r.issueDate, dateSort), [rawRows, dateSort]);
  const summary = segmentsQuery.data?.summary ?? emptySummary;

  const savePdf = () => window.open(`/api/segments/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
  const exportExcel = () => {
    const a = document.createElement("a");
    a.href = `/api/segments/excel${queryString ? `?${queryString}` : ""}`;
    a.click();
  };
  const printCounter = () => {
    const win = window.open(`/api/segments/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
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
            <Layers size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Segment Counter</h1>
            <p className="text-[11px] text-gray-400">
              Every ticket booked through a Booking BK Agent desk, counted by sector. CMB-MAA = 1 segment ·
              CMB-MAA-CMB = 2 segments.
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
            onClick={printCounter}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs font-medium px-3 py-2 rounded-xl"
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      <div className="p-8 space-y-5">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        <div className="grid grid-cols-4 gap-4">
          <StatCard icon={Route} label="Total Segments" value={String(summary.totalSegments)} accent="text-blue-600" />
          <StatCard icon={Ticket} label="Ticket Lines Counted" value={String(summary.tickets)} />
          <StatCard icon={Building2} label="Purchase Orders" value={String(summary.purchaseOrders)} />
          <StatCard icon={Plane} label="Booking Desks" value={String(summary.agents)} accent="text-violet-600" />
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
              label="Booking BK Agent"
              value={draft.agent}
              onChange={(v) => setDraft({ ...draft, agent: v })}
              options={optionsQuery.data?.agents ?? []}
              allLabel="All booking agents"
            />
            <SelectField
              label="Airline Selection"
              value={draft.airline}
              onChange={(v) => setDraft({ ...draft, airline: v })}
              options={optionsQuery.data?.airlines ?? []}
              allLabel="All airlines"
            />
            <SelectField
              label="AL Code"
              value={draft.alCode}
              onChange={(v) => setDraft({ ...draft, alCode: v })}
              options={optionsQuery.data?.alCodes ?? []}
              allLabel="All AL codes"
            />
            <Field label="Search">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={draft.search}
                  onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && setApplied(draft)}
                  placeholder="PO, ticket, sector, pax..."
                  className="w-full border border-gray-200 rounded-lg pl-7 pr-2 py-2 text-xs"
                />
              </div>
            </Field>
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

        {/* Segment table */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-900">
                  {[
                    "#",
                    "Issue Date",
                    "Airline Selection",
                    "AL Code",
                    "Invoice Number",
                    "Document No",
                    "Sector",
                    "Passenger",
                    "BK Agent",
                  ].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-2.5 text-left text-[10px] font-semibold text-white uppercase tracking-wide whitespace-nowrap"
                    >
                      {h}
                      {h === "Issue Date" && <DateSortToggle dir={dateSort} onChange={setDateSort} />}
                    </th>
                  ))}
                  <th className="px-4 py-2.5 text-right text-[10px] font-semibold text-white uppercase tracking-wide">
                    Segment
                  </th>
                </tr>
              </thead>
              <tbody>
                {segmentsQuery.isLoading ? (
                  <tr>
                    <td colSpan={10} className="p-10 text-center text-sm text-gray-400">
                      Loading...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-10 text-center text-sm text-gray-400">
                      No segments posted yet. Segments appear here once a purchase order with a Booking BK Agent is
                      saved with ticket sectors.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => (
                    <tr key={`${row.poNumber}-${row.documentNo}-${idx}`} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-gray-400 tabular-nums">{idx + 1}</td>
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{fmtDateShort(row.issueDate) || "-"}</td>
                      <td className="px-4 py-2.5 text-gray-900 whitespace-nowrap">{row.airlineSelection || "-"}</td>
                      <td className="px-4 py-2.5 font-medium text-gray-900 tabular-nums">{row.alCode || "-"}</td>
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{row.invoiceNumber || "-"}</td>
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{row.documentNo || "-"}</td>
                      <td className="px-4 py-2.5 font-medium text-gray-900 tracking-wide whitespace-nowrap">
                        {row.sector || "-"}
                      </td>
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{row.passengerName || "-"}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border bg-blue-50 text-blue-700 border-blue-200">
                          {row.bookingAgent || "-"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-gray-900">{row.segments}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-900">
                    <td colSpan={9} className="px-4 py-3 text-[11px] font-semibold text-gray-900 uppercase tracking-wide">
                      Total Segments — {summary.tickets} ticket lines across {summary.purchaseOrders} purchase orders
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-bold text-blue-700">
                      {summary.totalSegments}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Breakdowns */}
        <div className="grid grid-cols-2 gap-4">
          <BreakdownCard
            title="Segments by Booking BK Agent"
            icon={Building2}
            rows={summary.byAgent.map((a) => ({ label: a.agent, tickets: a.tickets, segments: a.segments }))}
          />
          <BreakdownCard
            title="Segments by Airline"
            icon={Plane}
            rows={summary.byAirline.map((a) => ({ label: a.airline, tickets: a.tickets, segments: a.segments }))}
          />
        </div>

        {/* Summary bar */}
        <div className="rounded-2xl bg-gray-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="text-[11px] uppercase tracking-widest text-gray-400">Segment Reconciliation Position</div>
          <div className="flex items-center gap-8">
            <SummaryPill label="Ticket Lines" value={String(summary.tickets)} />
            <SummaryPill label="Purchase Orders" value={String(summary.purchaseOrders)} />
            <SummaryPill label="Total Segments" value={String(summary.totalSegments)} tone="text-blue-400" />
          </div>
        </div>
      </div>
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
  rows: { label: string; tickets: number; segments: number }[];
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-100">
        <Icon size={14} className="text-gray-400" />
        <span className="text-sm font-semibold text-gray-900">{title}</span>
      </div>
      {rows.length === 0 ? (
        <div className="px-5 py-6 text-xs text-gray-400">Nothing counted yet.</div>
      ) : (
        <div className="divide-y divide-gray-50">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between px-5 py-2.5">
              <span className="text-xs text-gray-900">{r.label}</span>
              <div className="flex items-center gap-6">
                <span className="text-[11px] text-gray-400 tabular-nums">{r.tickets} tickets</span>
                <span className="text-xs font-semibold text-gray-900 tabular-nums">{r.segments}</span>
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
