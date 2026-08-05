import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { statusColor } from "../../lib/format";
import { ClipboardList } from "lucide-react";
import { EmptyState } from "./invoices-tab";

export function PurchaseOrdersTab({ customerId }: { customerId: number }) {
  const query = useQuery({
    queryKey: ["customer-pos", customerId],
    queryFn: async () =>
      (await api.customers[":id"]["purchase-orders"].$get({ param: { id: String(customerId) } })).json(),
  });

  const list = query.data?.purchaseOrders ?? [];

  if (query.isLoading) return <div className="p-8 text-sm text-gray-400">Loading...</div>;
  if (list.length === 0) return <EmptyState icon={ClipboardList} text="No purchase orders linked to this customer yet." />;

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
            <th className="font-medium px-5 py-3">PO Number</th>
            <th className="font-medium px-5 py-3">Date</th>
            <th className="font-medium px-5 py-3">PNR</th>
            <th className="font-medium px-5 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          {list.map((po: any) => (
            <tr key={po.id} className="border-b border-gray-50 hover:bg-gray-50">
              <td className="px-5 py-3 font-medium text-gray-900">{po.poNumber}</td>
              <td className="px-5 py-3 text-gray-600">
                {new Date(po.createdAt).toISOString().slice(0, 10)}
              </td>
              <td className="px-5 py-3 text-gray-600">{po.pnr || "-"}</td>
              <td className="px-5 py-3">
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${statusColor(
                    po.status === "Invoiced" ? "Paid" : "Draft"
                  )}`}
                >
                  {po.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
