import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { fmtDateShort, fmtMoney, fmtNumber, statusColor } from "../lib/format";
import { groupByDay } from "../lib/day-groups";
import { Plus, FileText, CalendarDays, List } from "lucide-react";

export default function InvoicesPage() {
  const invoicesQuery = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => (await api.invoices.$get()).json(),
  });

  const [grouped, setGrouped] = useState(true);
  const list = invoicesQuery.data?.invoices ?? [];

  const dayGroups = useMemo(() => groupByDay(list as any[], (inv: any) => inv.issueDate), [list]);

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
      <div className="p-8">
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {invoicesQuery.isLoading ? (
            <div className="p-10 text-center text-sm text-gray-400">Loading...</div>
          ) : list.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-400 flex flex-col items-center gap-3">
              <FileText size={28} className="text-gray-300" />
              No invoices yet.
              <Link to="/invoices/new" className="text-blue-600 font-medium">
                Create your first invoice
              </Link>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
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
                        <td colSpan={5} className="px-5 py-2">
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
                        <InvoiceRow key={inv.id} inv={inv} />
                      ))}
                    </tbody>
                  );
                })
              ) : (
                <tbody>
                  {list.map((inv: any) => (
                    <InvoiceRow key={inv.id} inv={inv} />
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

function InvoiceRow({ inv }: { inv: any }) {
  return (
    <tr className="border-b border-gray-50 hover:bg-gray-50">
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
