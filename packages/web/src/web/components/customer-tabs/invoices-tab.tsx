import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { api } from "../../lib/api";
import { fmtMoney, statusColor } from "../../lib/format";
import { FileText } from "lucide-react";

export function InvoicesTab({ customerId }: { customerId: number }) {
  const query = useQuery({
    queryKey: ["customer-invoices", customerId],
    queryFn: async () => (await api.customers[":id"].invoices.$get({ param: { id: String(customerId) } })).json(),
  });

  const list = query.data?.invoices ?? [];

  if (query.isLoading) return <div className="p-8 text-sm text-gray-400">Loading...</div>;
  if (list.length === 0)
    return (
      <EmptyState icon={FileText} text="No invoices linked to this customer yet." />
    );

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
            <th className="font-medium px-5 py-3">Invoice No.</th>
            <th className="font-medium px-5 py-3">Issue Date</th>
            <th className="font-medium px-5 py-3">Due Date</th>
            <th className="font-medium px-5 py-3 text-right">Amount</th>
            <th className="font-medium px-5 py-3 text-right">Paid</th>
            <th className="font-medium px-5 py-3 text-right">Balance</th>
            <th className="font-medium px-5 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          {list.map((inv: any) => (
            <tr key={inv.id} className="border-b border-gray-50 hover:bg-gray-50">
              <td className="px-5 py-3">
                <Link to={`/invoices/${inv.id}`} className="font-medium text-gray-900">
                  {inv.invoiceNumber}
                </Link>
              </td>
              <td className="px-5 py-3 text-gray-600">{inv.issueDate}</td>
              <td className="px-5 py-3 text-gray-600">{inv.dueDate}</td>
              <td className="px-5 py-3 text-right tabular-nums">{fmtMoney(inv.invoiceTotal)}</td>
              <td className="px-5 py-3 text-right tabular-nums">{fmtMoney(inv.paymentsReceivedTotal)}</td>
              <td className="px-5 py-3 text-right tabular-nums">{fmtMoney(inv.balanceDue)}</td>
              <td className="px-5 py-3">
                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${statusColor(inv.status)}`}>
                  {inv.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({ icon: Icon, text }: { icon: any; text: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-10 flex flex-col items-center gap-3 text-sm text-gray-400">
      <Icon size={26} className="text-gray-300" />
      {text}
    </div>
  );
}
