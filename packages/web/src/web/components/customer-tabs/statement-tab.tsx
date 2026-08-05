import { useQuery } from "@tanstack/react-query";
import { fmtMoney, fmtNumber } from "../../lib/format";
import { Download, FileSpreadsheet, Printer, FileStack } from "lucide-react";
import { EmptyState } from "./invoices-tab";

export function StatementTab({ customerId }: { customerId: number }) {
  const query = useQuery({
    queryKey: ["customer-statement", customerId],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customerId}/statement`);
      return res.json();
    },
  });

  const data = query.data;
  const entries = data?.entries ?? [];

  const downloadPdf = () => window.open(`/api/customers/${customerId}/statement/pdf`, "_blank");
  const exportExcel = () => window.open(`/api/customers/${customerId}/statement/excel`, "_blank");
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

  if (query.isLoading) return <div className="p-8 text-sm text-gray-400">Loading...</div>;
  if (!data) return <EmptyState icon={FileStack} text="Could not load statement." />;

  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2">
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

      <div id="statement-print-area" className="bg-white border border-gray-200 rounded-2xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <div>
            <div className="text-lg font-bold tracking-wide text-gray-900">AERONAUT TRAVELS</div>
            <div className="text-[10px] font-semibold text-gray-400 tracking-widest mt-0.5">
              YOUR INTERNATIONAL TRAVEL PARTNER
            </div>
          </div>
          <div className="text-xl font-bold text-gray-900 tracking-wide">STATEMENT</div>
        </div>

        <div className="mb-5">
          <div className="text-[10px] font-semibold text-gray-400 tracking-wide mb-1">ACCOUNT STATEMENT FOR</div>
          <div className="text-sm font-bold text-gray-900">{data.customer.name}</div>
          {data.customer.company && <div className="text-xs text-gray-500">{data.customer.company}</div>}
          <div className="text-xs text-gray-500 mt-1">
            Customer ID: {data.customer.customerCode} &nbsp;|&nbsp; Statement as of{" "}
            {new Date().toISOString().slice(0, 10)}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3 mb-5">
          <StatBox label="Opening Balance" value={fmtMoney(data.openingBalance)} />
          <StatBox label="Total Debit" value={fmtMoney(data.totalDebit)} />
          <StatBox label="Total Credit" value={fmtMoney(data.totalCredit)} />
          <StatBox label="Closing Balance" value={fmtMoney(data.closingBalance)} accent />
        </div>

        {entries.length === 0 ? (
          <div className="text-xs text-gray-400 py-6 text-center">No ledger movement recorded yet.</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-300">
                <th className="text-left font-semibold text-[10px] text-gray-500 py-2">DATE</th>
                <th className="text-left font-semibold text-[10px] text-gray-500 py-2">DESCRIPTION</th>
                <th className="text-right font-semibold text-[10px] text-gray-500 py-2">DEBIT</th>
                <th className="text-right font-semibold text-[10px] text-gray-500 py-2">CREDIT</th>
                <th className="text-right font-semibold text-[10px] text-gray-500 py-2">BALANCE</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-gray-50 border-b border-gray-100">
                <td className="py-2 text-gray-400">-</td>
                <td className="py-2 font-semibold text-gray-700">Opening Balance</td>
                <td className="py-2 text-right text-gray-400">-</td>
                <td className="py-2 text-right text-gray-400">-</td>
                <td className="py-2 text-right font-semibold text-gray-900">{fmtNumber(data.openingBalance)}</td>
              </tr>
              {entries.map((e: any, idx: number) => (
                <tr key={idx} className="border-b border-gray-50">
                  <td className="py-2 text-gray-600">{e.date}</td>
                  <td className="py-2 text-gray-800">{e.description}</td>
                  <td className="py-2 text-right text-red-600">{e.debit ? fmtNumber(e.debit) : "-"}</td>
                  <td className="py-2 text-right text-emerald-600">{e.credit ? fmtNumber(e.credit) : "-"}</td>
                  <td className="py-2 text-right font-semibold text-gray-900">{fmtNumber(e.balance)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-gray-900">
                <td className="py-2" />
                <td className="py-2 font-bold text-gray-900">Closing Balance</td>
                <td className="py-2 text-right font-bold text-gray-900">{fmtNumber(data.totalDebit)}</td>
                <td className="py-2 text-right font-bold text-gray-900">{fmtNumber(data.totalCredit)}</td>
                <td className="py-2 text-right font-bold text-gray-900">{fmtNumber(data.closingBalance)}</td>
              </tr>
            </tbody>
          </table>
        )}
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
