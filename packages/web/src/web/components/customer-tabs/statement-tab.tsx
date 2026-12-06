import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Printer, FileStack } from "lucide-react";
import { fmtMoney, fmtNumber, statusColor } from "../../lib/format";
import { EmptyState } from "./invoices-tab";

type StatementRow = {
  id: number;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  pnr?: string | null;
  invoiceTotal: number;
  paymentsReceivedTotal: number;
  balanceDue: number;
  status: string;
};

type Summary = {
  totalInvoices: number;
  totalSales: number;
  totalPayments: number;
  outstandingBalance: number;
  overdueAmount: number;
  creditBalance: number;
};

const STATUSES = ["Draft", "Sent", "Partial", "Paid", "Overdue", "Cancelled"];

export function StatementTab({ customerId }: { customerId: number }) {
  const [draft, setDraft] = useState({ dateFrom: "", dateTo: "", status: "" });
  const [applied, setApplied] = useState({ dateFrom: "", dateTo: "", status: "" });

  const generateStatement = () => setApplied(draft);
  // Picking a date (or status) generates the statement straight away — no separate click
  // needed — 
  const update = (patch: Partial<typeof draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setApplied(next);
  };
  const clearFilters = () => {
    setDraft({ dateFrom: "", dateTo: "", status: "" });
    setApplied({ dateFrom: "", dateTo: "", status: "" });
  };

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (applied.dateFrom) p.set("dateFrom", applied.dateFrom);
    if (applied.dateTo) p.set("dateTo", applied.dateTo);
    if (applied.status) p.set("status", applied.status);
    const s = p.toString();
    return s ? `?${s}` : "";
  }, [applied]);

  const query = useQuery({
    queryKey: ["customer-invoice-statement", customerId, qs],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customerId}/invoice-statement${qs}`);
      if (!res.ok) throw new Error("Failed to load statement");
      return res.json() as Promise<{ rows: StatementRow[]; summary: Summary }>;
    },
  });

  const custQuery = useQuery({
    queryKey: ["customer-record", customerId],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customerId}`);
      if (!res.ok) throw new Error("Failed to load customer");
      return res.json();
    },
  });

  const data = query.data;
  const rows = data?.rows ?? [];
  const summary = data?.summary;
  const customer = custQuery.data?.customer;

  const periodLabel =
    applied.dateFrom || applied.dateTo
      ? `${applied.dateFrom || "Inception"} to ${applied.dateTo || "Present"}`
      : "All Time";

  const downloadPdf = () => window.open(`/api/customers/${customerId}/invoice-statement/pdf${qs}`, "_blank");
  const exportExcel = () => window.open(`/api/customers/${customerId}/invoice-statement/excel${qs}`, "_blank");
  const printStatement = () => {
    const el = document.getElementById("statement-print-area");
    if (!el) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`<html><head><title>Statement</title>
      <style>
        @page { size: A4; margin: 16mm; }
        body { margin: 0; font-family: Helvetica, Arial, sans-serif; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 6px 8px; font-size: 12px; text-align: left; }
        th { background: #111827; color: #fff; text-transform: uppercase; font-size: 10px; }
        td.right, th.right { text-align: right; }
        tr { border-bottom: 1px solid #F3F4F6; }
      </style>
    </head><body>${el.innerHTML}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  };

  if (query.isLoading && !query.data) return <div className="p-8 text-sm text-gray-400">Loading...</div>;
  if (!data || !customer) return <EmptyState icon={FileStack} text="Could not load statement." />;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-gray-200 rounded-2xl p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 tracking-wide mb-1">DATE FROM</label>
          <input
            type="date"
            value={draft.dateFrom}
            onChange={(e) => update({ dateFrom: e.target.value })}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 tracking-wide mb-1">DATE TO</label>
          <input
            type="date"
            value={draft.dateTo}
            onChange={(e) => update({ dateTo: e.target.value })}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 tracking-wide mb-1">STATUS</label>
          <select
            value={draft.status}
            onChange={(e) => update({ status: e.target.value })}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        {draft.dateFrom && draft.dateTo && draft.dateFrom > draft.dateTo && (
          <div className="text-[11px] text-red-600 self-center">Date From is after Date To</div>
        )}
        <div className="flex gap-2">
          <button
            onClick={generateStatement}
            className="bg-gray-900 hover:bg-gray-800 text-white text-xs font-medium px-3 py-2 rounded-lg"
          >
            Generate Statement
          </button>
          <button
            onClick={clearFilters}
            className="border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-medium px-3 py-2 rounded-lg"
          >
            Clear
          </button>
        </div>
        <div className="flex-1" />
        <div className="flex gap-2">
          <button
            onClick={printStatement}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-medium px-3 py-2 rounded-lg"
          >
            <Printer size={14} /> Print
          </button>
          <button
            onClick={exportExcel}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-3 py-2 rounded-lg"
          >
            <FileSpreadsheet size={14} /> Export Excel
          </button>
          <button
            onClick={downloadPdf}
            className="flex items-center gap-1.5 bg-gray-900 hover:bg-gray-800 text-white text-xs font-medium px-3 py-2 rounded-lg"
          >
            <Download size={14} /> Download PDF
          </button>
        </div>
      </div>

      <div id="statement-print-area" className="bg-white border border-gray-200 rounded-2xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="" className="w-9 h-9 object-contain" />
            <div>
              <div className="text-lg font-bold tracking-wide text-gray-900">AERONAUT TRAVELS</div>
              <div className="text-[10px] font-semibold text-gray-400 tracking-widest mt-0.5">
                YOUR INTERNATIONAL TRAVEL PARTNER
              </div>
            </div>
          </div>
          <div className="text-xl font-bold text-gray-900 tracking-wide">CUSTOMER STATEMENT</div>
        </div>

        <div className="mb-5">
          <div className="text-[10px] font-semibold text-gray-400 tracking-wide mb-1">CUSTOMER</div>
          <div className="text-sm font-bold text-gray-900">{customer.name}</div>
          {customer.company && <div className="text-xs text-gray-500">{customer.company}</div>}
          <div className="text-xs text-gray-500 mt-1">
            Customer ID: {customer.customerCode} &nbsp;|&nbsp; Statement Period: {periodLabel} &nbsp;|&nbsp;
            Generated: {new Date().toISOString().slice(0, 10)}
          </div>
        </div>

        <div className="grid grid-cols-5 gap-3 mb-5">
          <StatBox label="Total Invoices" value={fmtNumber(summary!.totalInvoices)} />
          <StatBox label="Total Sales" value={fmtMoney(summary!.totalSales)} />
          <StatBox label="Total Payments" value={fmtMoney(summary!.totalPayments)} />
          <StatBox label="Outstanding" value={fmtMoney(summary!.outstandingBalance)} accent />
          <StatBox label="Overdue" value={fmtMoney(summary!.overdueAmount)} />
        </div>

        {rows.length === 0 ? (
          <div className="text-xs text-gray-400 py-6 text-center">No invoices recorded for this period.</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-300">
                <th className="text-left font-semibold text-[10px] text-gray-500 py-2">DATE</th>
                <th className="text-left font-semibold text-[10px] text-gray-500 py-2">INVOICE NO</th>
                <th className="text-left font-semibold text-[10px] text-gray-500 py-2">PNR</th>
                <th className="text-left font-semibold text-[10px] text-gray-500 py-2">DUE DATE</th>
                <th className="text-right font-semibold text-[10px] text-gray-500 py-2">TOTAL</th>
                <th className="text-right font-semibold text-[10px] text-gray-500 py-2">PAYMENT</th>
                <th className="text-right font-semibold text-[10px] text-gray-500 py-2">BALANCE DUE</th>
                <th className="text-left font-semibold text-[10px] text-gray-500 py-2 pl-4">STATUS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-gray-50">
                  <td className="py-2 text-gray-600">{r.issueDate}</td>
                  <td className="py-2 font-semibold text-gray-900">{r.invoiceNumber}</td>
                  <td className="py-2 text-gray-600">{r.pnr || "-"}</td>
                  <td className="py-2 text-gray-600">{r.dueDate}</td>
                  <td className="py-2 text-right text-gray-700">{fmtNumber(r.invoiceTotal)}</td>
                  <td className="py-2 text-right text-gray-700">{fmtNumber(r.paymentsReceivedTotal)}</td>
                  <td className="py-2 text-right font-semibold text-gray-900">{fmtNumber(r.balanceDue)}</td>
                  <td className="py-2 pl-4">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusColor(r.status)}`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="flex justify-end mt-10">
          <div className="w-40 text-center">
            <div className="border-t border-gray-400 mb-1" />
            <div className="text-xs font-semibold text-gray-700">Authorised Signatory</div>
          </div>
        </div>

        <div className="text-center text-[11px] text-gray-500 mt-6">
          This is a system-generated statement from Aeronaut Travels (Pvt) Ltd. For queries, contact
          aeronauttravels@gmail.com
        </div>
      </div>
    </div>
  );
}

function StatBox({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="border border-gray-200 rounded-xl p-3">
      <div className="text-[9px] font-semibold text-gray-400 tracking-wide mb-1">{label}</div>
      <div className={`text-sm font-bold ${accent ? "text-blue-600" : "text-gray-900"}`}>{value}</div>
    </div>
  );
}
