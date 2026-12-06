import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, Search, Ticket, X } from "lucide-react";
import { fmtDateShort, fmtMoney, fmtNumber } from "../../lib/format";
import { DateSortToggle, sortByDate, type DateSortDir } from "../ui/date-sort-toggle";
import { MonthTabs, monthParams, useMonthFilter } from "../ui/month-tabs";
import { Link } from "wouter";
import { PoLink } from "./record-links";

type TicketRecordRow = {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  poId: number | null;
  poNumber: string | null;
  issueDate: string;
  type: string;
  customer: string;
  ticketNo: string;
  passengerName: string;
  sector: string;
  baseFare: number;
  tax: number;
  ticketTotal: number;
  invAmount: number;
  paymentStatus: string;
  paymentDate: string | null;
};

type Summary = {
  tickets: number;
  invoices: number;
  baseFare: number;
  tax: number;
  ticketTotal: number;
  invAmount: number;
};

const emptySummary: Summary = { tickets: 0, invoices: 0, baseFare: 0, tax: 0, ticketTotal: 0, invAmount: 0 };

const COLUMNS = [
  "Issue Date",
  "Type",
  "PO Number",
  "Customer",
  "Ticket No",
  "Sector",
  "Base Fare",
  "Tax",
  "Ticket Total",
  "Inv Amount",
  "Payment Status",
  "Payment Date",
];
const NUMERIC = new Set(["Base Fare", "Tax", "Ticket Total", "Inv Amount"]);

function statusTone(status: string) {
  switch (status) {
    case "PAID":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PARTIAL":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-red-50 text-red-700 border-red-200";
  }
}

function typeTone(type: string) {
  switch (type) {
    case "Refund":
    case "Void":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "ADM":
    case "ACM":
      return "bg-violet-50 text-violet-700 border-violet-200";
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}

export function TicketRecordTab() {
  const monthFilter = useMonthFilter();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [dateSort, setDateSort] = useState<DateSortDir>("desc");

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (type) params.set("type", type);
    if (status) params.set("paymentStatus", status);
    const range = monthParams(monthFilter.month);
    params.set("dateFrom", range.dateFrom);
    params.set("dateTo", range.dateTo);
    return params.toString();
  }, [search, type, status, monthFilter.month]);

  const query = useQuery({
    queryKey: ["ticket-record", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/ticket-record?${queryString}`);
      return res.json() as Promise<{ rows: TicketRecordRow[]; summary: Summary }>;
    },
  });

  const rawRows = query.data?.rows ?? [];
  const rows = useMemo(() => sortByDate(rawRows, (r) => r.issueDate, dateSort), [rawRows, dateSort]);
  const summary = query.data?.summary ?? emptySummary;
  const hasFilters = !!(search || type || status);

  const exportCsv = () => {
    const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [COLUMNS.map(esc).join(",")];
    for (const r of rows) {
      lines.push(
        [
          r.issueDate,
          r.type,
          r.poNumber ?? "",
          r.customer,
          r.ticketNo,
          r.sector,
          r.baseFare,
          r.tax,
          r.ticketTotal,
          r.invAmount,
          r.paymentStatus,
          r.paymentDate ?? "",
        ]
          .map(esc)
          .join(","),
      );
    }
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Ticket-Record-${monthFilter.month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
            <Ticket size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Ticket Record</h1>
            <p className="text-[11px] text-gray-400">
              Every ticket document billed on an invoice. Payment status and date follow the parent invoice.
            </p>
          </div>
        </div>
        <button
          onClick={exportCsv}
          disabled={rows.length === 0}
          className="flex items-center gap-1.5 border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 text-xs font-medium px-2.5 py-2 rounded-lg"
        >
          <FileSpreadsheet size={13} /> Export CSV
        </button>
      </div>

      <div className="p-8 space-y-5">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        <div className="grid grid-cols-4 gap-4">
          {[
            { label: "Tickets", value: String(summary.tickets), caption: `${summary.invoices} invoices` },
            { label: "Base Fare", value: fmtMoney(summary.baseFare), caption: "" },
            { label: "Tax", value: fmtMoney(summary.tax), caption: "" },
            { label: "Ticket Total", value: fmtMoney(summary.ticketTotal), caption: `Inv Amount ${fmtMoney(summary.invAmount)}` },
          ].map((s) => (
            <div key={s.label} className="bg-white border border-gray-200 rounded-xl px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{s.label}</div>
              <div className="text-lg font-semibold text-gray-900 mt-0.5">{s.value}</div>
              {s.caption && <div className="text-[11px] text-gray-400">{s.caption}</div>}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, ticket no, PO, passenger, sector…"
              className="w-full border border-gray-200 rounded-lg pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-blue-400"
            />
          </div>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="border border-gray-200 rounded-lg px-2.5 py-2 text-xs bg-white"
          >
            <option value="">All types</option>
            {["Ticket", "Refund", "Void", "ADM", "ACM"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="border border-gray-200 rounded-lg px-2.5 py-2 text-xs bg-white"
          >
            <option value="">All payment statuses</option>
            {["PAID", "PARTIAL", "UNPAID"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {hasFilters && (
            <button
              onClick={() => {
                setSearch("");
                setType("");
                setStatus("");
              }}
              className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
            >
              <X size={12} /> Clear
            </button>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {query.isLoading && !query.data ? (
            <div className="p-10 text-center text-sm text-gray-400">Loading…</div>
          ) : rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-400">No tickets for {monthFilter.label}.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-gray-900">
                    {COLUMNS.map((label) => (
                      <th
                        key={label}
                        className={`px-2.5 py-2.5 text-[10px] font-semibold text-white uppercase tracking-wide ${
                          NUMERIC.has(label) ? "text-right" : "text-left"
                        }`}
                      >
                        {label}
                        {label === "Issue Date" && <DateSortToggle dir={dateSort} onChange={setDateSort} />}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-gray-100 hover:bg-blue-50/30">
                      <td className="px-2.5 py-2 text-gray-700">{fmtDateShort(r.issueDate)}</td>
                      <td className="px-2.5 py-2">
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${typeTone(r.type)}`}>
                          {r.type}
                        </span>
                      </td>
                      <td className="px-2.5 py-2">
                        <PoLink poId={r.poId} poNumber={r.poNumber} />
                      </td>
                      <td className="px-2.5 py-2 text-gray-900">{r.customer}</td>
                      <td className="px-2.5 py-2 font-mono text-[11px] text-gray-700">
                        <span title={`${r.passengerName} · ${r.invoiceNumber}`}>{r.ticketNo || "—"}</span>
                      </td>
                      <td className="px-2.5 py-2 text-gray-700">{r.sector || "—"}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums">{fmtNumber(r.baseFare)}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums">{fmtNumber(r.tax)}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums">{fmtNumber(r.ticketTotal)}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums">
                        <Link
                          href={`/invoices/${r.invoiceId}`}
                          title={`Open invoice ${r.invoiceNumber}`}
                          className="text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
                        >
                          {fmtNumber(r.invAmount)}
                        </Link>
                      </td>
                      <td className="px-2.5 py-2">
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusTone(r.paymentStatus)}`}
                        >
                          {r.paymentStatus}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-gray-700">{r.paymentDate ? fmtDateShort(r.paymentDate) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold text-gray-900">
                    <td colSpan={6} className="px-2.5 py-2.5 text-right text-[10px] uppercase tracking-wide text-gray-500">
                      Total ({rows.length} tickets)
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums">{fmtNumber(summary.baseFare)}</td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums">{fmtNumber(summary.tax)}</td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums">{fmtNumber(summary.ticketTotal)}</td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums">{fmtNumber(summary.invAmount)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
