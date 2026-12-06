import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  Building2,
  Coins,
  Download,
  FileSpreadsheet,
  Link2,
  Pencil,
  Printer,
  Receipt as ReceiptIcon,
  User,
  X,
} from "lucide-react";
import { fmtDateShort, fmtMoney, fmtNumber } from "../lib/format";
import type { ReceiptRow } from "../pages/receipts";

/**
 * COMPLETE RECEIPT / PAYMENT RECORD
 * ---------------------------------------------------------------------------
 * The drill-down target for every clickable Receipt Number in the app
 * (Account Ledger, Master Ledger, invoice payment ledgers). It shows the whole
 * money trail for one receipt: who paid, how, what it was set off against, and
 * what credit is still sitting unapplied.
 */

function statusBadge(status: string) {
  switch (status) {
    case "Allocated":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Partially Allocated":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-blue-50 text-blue-700 border-blue-200";
  }
}

export function ReceiptRecordModal({
  receiptId,
  onClose,
  onEdit,
  onAllocate,
}: {
  receiptId: number;
  onClose: () => void;
  onEdit?: (r: ReceiptRow) => void;
  onAllocate?: (r: ReceiptRow) => void;
}) {
  const query = useQuery({
    queryKey: ["receipt-record", receiptId],
    queryFn: async () => {
      const res = await fetch(`/api/receipts/${receiptId}`);
      if (!res.ok) throw new Error("Receipt not found");
      return res.json() as Promise<{ receipt: ReceiptRow }>;
    },
  });

  const r = query.data?.receipt;

  const print = () => {
    const win = window.open(`/api/receipts/${receiptId}/pdf`, "_blank");
    if (win)
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          /* the PDF viewer handles printing */
        }
      }, 1400);
  };

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/40 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-6">
      <div className="bg-white w-full max-w-4xl rounded-2xl border border-gray-200 shadow-xl my-4">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
              <ReceiptIcon size={18} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-gray-900 leading-tight">
                  {r ? r.receiptNumber : "Receipt Record"}
                </h2>
                {r && (
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusBadge(r.status)}`}
                  >
                    {r.status}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-400">
                {r ? `Payment No. ${r.paymentNumber} · complete payment record` : "Loading payment record..."}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <X size={18} />
          </button>
        </div>

        {query.isLoading ? (
          <div className="p-12 text-center text-sm text-gray-400">Loading payment record...</div>
        ) : !r ? (
          <div className="p-12 text-center text-sm text-gray-400">
            This receipt no longer exists — it may have been deleted.
          </div>
        ) : (
          <>
            <div className="p-6 space-y-5">
              {/* Money position */}
              <div className="grid grid-cols-3 gap-4">
                <Money label="Amount Received" value={fmtMoney(r.amount)} />
                <Money label="Set Off Against Invoices" value={fmtMoney(r.allocatedAmount)} tone="text-emerald-600" />
                <Money
                  label="Unapplied Credit"
                  value={fmtMoney(r.unallocatedAmount)}
                  tone={r.unallocatedAmount > 0.009 ? "text-blue-600" : "text-gray-400"}
                />
              </div>

              {/* Payment details */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                  <Coins size={13} className="text-gray-400" />
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">
                    Payment Details
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-x-6 gap-y-4 px-5 py-4">
                  <Detail label="Receipt No." value={r.receiptNumber} strong />
                  <Detail label="Payment No." value={r.paymentNumber} strong />
                  <Detail label="Payment Date" value={fmtDateShort(r.paymentDate)} />
                  <Detail label="Method" value={r.paymentMethod} />
                  <Detail label="Bank / Account" value={r.bank || "—"} />
                  <Detail label="Reference No." value={r.referenceNumber || "—"} />
                  <Detail label="Received By" value={r.receivedBy || "—"} />
                  <Detail label="Status" value={r.status} />
                </div>
              </div>

              {/* Customer */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                  <User size={13} className="text-gray-400" />
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">
                    Paid By
                  </span>
                </div>
                <div className="px-5 py-4 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-gray-900">{r.customerName}</div>
                    <div className="text-[11px] text-gray-400 flex items-center gap-1.5 mt-0.5">
                      <Building2 size={11} /> {r.customerCode ?? "—"}
                    </div>
                  </div>
                  {r.customerId && (
                    <Link
                      href={`/customers?customer=${r.customerId}`}
                      className="text-[11px] font-medium text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
                    >
                      Open customer profile →
                    </Link>
                  )}
                </div>
              </div>

              {/* Allocations */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                  <Link2 size={13} className="text-gray-400" />
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">
                    Invoice Set-Off ({r.allocations.length})
                  </span>
                </div>
                {r.allocations.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-gray-400">
                    Not set off against any invoice yet — the full amount is sitting as customer credit.
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide bg-gray-50/60 border-b border-gray-100">
                        <th className="font-medium px-5 py-2.5">Invoice No.</th>
                        <th className="font-medium px-5 py-2.5">Set Off On</th>
                        <th className="font-medium px-5 py-2.5">Basis</th>
                        <th className="font-medium px-5 py-2.5 text-right">Amount Applied</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.allocations.map((a) => (
                        <tr key={a.id} className="border-b border-gray-50">
                          <td className="px-5 py-2.5">
                            {a.invoiceId ? (
                              <Link
                                href={`/invoices/${a.invoiceId}`}
                                className="font-medium text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
                              >
                                {a.invoiceNumber}
                              </Link>
                            ) : (
                              <span className="font-medium text-gray-900">{a.invoiceNumber}</span>
                            )}
                          </td>
                          <td className="px-5 py-2.5 text-gray-600">{fmtDateShort(a.allocatedOn)}</td>
                          <td className="px-5 py-2.5 text-gray-400">{a.note ?? "—"}</td>
                          <td className="px-5 py-2.5 text-right tabular-nums font-medium text-emerald-700">
                            {fmtNumber(a.amountApplied)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-50 border-t border-gray-900">
                        <td colSpan={3} className="px-5 py-2.5 text-[10px] font-semibold text-gray-900 uppercase tracking-wide">
                          Total Set Off
                        </td>
                        <td className="px-5 py-2.5 text-right tabular-nums font-semibold text-emerald-700">
                          {fmtNumber(r.allocatedAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>

              {r.remark ? (
                <div className="bg-gray-50 border border-gray-200 rounded-2xl px-5 py-4">
                  <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1">Remark</div>
                  <div className="text-xs text-gray-700">{r.remark}</div>
                </div>
              ) : null}
            </div>

            {/* Actions */}
            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {r.unallocatedAmount > 0.009 && onAllocate && (
                  <button
                    onClick={() => onAllocate(r)}
                    className="flex items-center gap-1.5 border border-blue-200 text-blue-600 hover:bg-blue-50 text-xs font-medium px-3 py-2 rounded-xl"
                  >
                    <Link2 size={13} /> Set Off Against Invoices
                  </button>
                )}
                {onEdit && (
                  <button
                    onClick={() => onEdit(r)}
                    className="flex items-center gap-1.5 border border-violet-200 text-violet-600 hover:bg-violet-50 text-xs font-medium px-3 py-2 rounded-xl"
                  >
                    <Pencil size={13} /> Edit Receipt
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={print}
                  className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs font-medium px-3 py-2 rounded-xl"
                >
                  <Printer size={13} /> Print
                </button>
                <a
                  href={`/api/receipts/${receiptId}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-red-600 text-xs font-medium px-3 py-2 rounded-xl"
                >
                  <Download size={13} /> PDF
                </a>
                <a
                  href={`/api/receipts/${receiptId}/excel`}
                  className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-emerald-600 text-xs font-medium px-3 py-2 rounded-xl"
                >
                  <FileSpreadsheet size={13} /> Excel
                </a>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Money({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4">
      <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1.5">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone ?? "text-gray-900"}`}>{value}</div>
    </div>
  );
}

function Detail({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1">{label}</div>
      <div className={`text-xs ${strong ? "font-semibold text-gray-900" : "text-gray-700"}`}>{value}</div>
    </div>
  );
}
