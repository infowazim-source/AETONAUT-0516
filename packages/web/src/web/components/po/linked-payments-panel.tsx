import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Link2, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { fmtNumber, fmtDateShort } from "../../lib/format";

export type LinkedPayment = {
  key: string;
  paymentNumber: string | null;
  documentNumber: string | null;
  date: string;
  method: string;
  bank: string | null;
  reference: string | null;
  amount: number;
  direction: "in" | "out";
  source: string;
  sourceLabel: string;
  remark: string | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  receiptId: number | null;
  cashbookEntryId: number | null;
};

const sourceTone: Record<string, string> = {
  Receipt: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Cash Register": "bg-blue-50 text-blue-700 border-blue-200",
  Invoice: "bg-violet-50 text-violet-700 border-violet-200",
  "Purchase Order": "bg-gray-100 text-gray-600 border-gray-200",
};

/**
 * Read-only rail of every payment linked to this purchase order — its own
 * payment lines plus receipts (PAY-xxxxxx) and Daily Cash Flow entries that
 * were booked against the PO or its invoice.
 */
/** Received / paid-out roll-up of everything linked to a purchase order. */
export function useLinkedPaymentsSummary(poId: number | null) {
  const query = useQuery({
    queryKey: ["po-linked-payments", poId],
    enabled: poId != null,
    queryFn: async () => {
      const res = await fetch(`/api/purchase-orders/${poId}/linked-payments`);
      if (!res.ok) throw new Error("Failed to load linked payments");
      return res.json() as Promise<{
        linkedPayments: LinkedPayment[];
        summary: { count: number; received: number; paidOut: number };
      }>;
    },
  });
  return query.data?.summary ?? { count: 0, received: 0, paidOut: 0 };
}

export function LinkedPaymentsPanel({ poId }: { poId: number }) {
  const query = useQuery({
    queryKey: ["po-linked-payments", poId],
    queryFn: async () => {
      const res = await fetch(`/api/purchase-orders/${poId}/linked-payments`);
      if (!res.ok) throw new Error("Failed to load linked payments");
      return res.json() as Promise<{
        linkedPayments: LinkedPayment[];
        summary: { count: number; received: number; paidOut: number };
      }>;
    },
  });

  const rows = query.data?.linkedPayments ?? [];
  const summary = query.data?.summary;
  const external = rows.filter((r) => r.source !== "Purchase Order");

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden mb-5">
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-50 to-violet-50 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <Link2 size={14} className="text-blue-600" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-600">
            Linked Payments — Payments &amp; Receipts / Daily Cash Flow
          </span>
        </div>
        {summary && (
          <div className="flex items-center gap-4 text-[11px]">
            <span className="text-gray-500">
              Received{" "}
              <span className="font-semibold text-emerald-700 tabular-nums">
                {fmtNumber(summary.received)}
              </span>
            </span>
            <span className="text-gray-500">
              Paid Out{" "}
              <span className="font-semibold text-red-600 tabular-nums">{fmtNumber(summary.paidOut)}</span>
            </span>
          </div>
        )}
      </div>

      {query.isLoading ? (
        <div className="px-4 py-6 text-center text-xs text-gray-400">Loading linked payments...</div>
      ) : external.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-gray-400">
          No payments linked from Payments &amp; Receipts or the Cash Register yet.
        </div>
      ) : (
        <table className="w-full text-[12px]">
          <thead>
            <tr className="text-left text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400 border-b border-gray-200">
              <th className="px-3 py-2.5">Payment No.</th>
              <th className="px-3 py-2.5">Document</th>
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">Method</th>
              <th className="px-3 py-2.5">Bank / Account</th>
              <th className="px-3 py-2.5">Reference</th>
              <th className="px-3 py-2.5">Invoice</th>
              <th className="px-3 py-2.5">Source</th>
              <th className="px-3 py-2.5 text-right">Amount (LKR)</th>
            </tr>
          </thead>
          <tbody>
            {external.map((r) => (
              <tr key={r.key} className="border-b border-gray-50">
                <td className="px-3 py-2.5 font-mono font-semibold text-gray-900">
                  {r.receiptId && r.paymentNumber ? (
                    <Link
                      href={`/receipts?receipt=${r.receiptId}`}
                      title="Open the complete payment record"
                      className="text-blue-600 hover:text-violet-600 hover:underline"
                    >
                      {r.paymentNumber}
                    </Link>
                  ) : (
                    r.paymentNumber || "-"
                  )}
                </td>
                <td className="px-3 py-2.5 font-mono text-gray-600">
                  {r.receiptId ? (
                    <Link
                      href={`/receipts?receipt=${r.receiptId}`}
                      className="text-blue-600 hover:text-violet-600 hover:underline"
                    >
                      {r.documentNumber || "-"}
                    </Link>
                  ) : (
                    r.documentNumber || "-"
                  )}
                </td>
                <td className="px-3 py-2.5 font-mono">{fmtDateShort(r.date)}</td>
                <td className="px-3 py-2.5 uppercase">{r.method}</td>
                <td className="px-3 py-2.5 text-gray-600">{r.bank || "-"}</td>
                <td className="px-3 py-2.5 font-mono text-gray-500">{r.reference || "-"}</td>
                <td className="px-3 py-2.5">
                  {r.invoiceId && r.invoiceNumber ? (
                    <Link
                      href={`/invoices/${r.invoiceId}`}
                      className="text-blue-600 hover:text-violet-600 hover:underline font-medium"
                    >
                      {r.invoiceNumber}
                    </Link>
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`inline-block border px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      sourceTone[r.source] ?? "bg-gray-100 text-gray-600 border-gray-200"
                    }`}
                  >
                    {r.source}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                  <span className="inline-flex items-center gap-1 justify-end">
                    {r.direction === "in" ? (
                      <ArrowDownLeft size={12} className="text-emerald-600" />
                    ) : (
                      <ArrowUpRight size={12} className="text-red-600" />
                    )}
                    <span className={r.direction === "in" ? "text-emerald-700" : "text-red-600"}>
                      {fmtNumber(r.amount)}
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
