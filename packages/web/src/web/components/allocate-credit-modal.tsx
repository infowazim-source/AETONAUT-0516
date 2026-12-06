import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { X, Link2, Zap, AlertTriangle, Coins } from "lucide-react";
import { fmtMoney, fmtDateShort, todayIso } from "../lib/format";
import type { ReceiptRow } from "../pages/receipts";

type OpenInvoice = {
  id: number;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string | null;
  invoiceTotal: number;
  paymentsReceivedTotal: number;
  balanceDue: number;
  status: string;
  overdue: boolean;
};

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function AllocateCreditModal({
  receipt,
  onClose,
  onSaved,
}: {
  receipt: ReceiptRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [lines, setLines] = useState<Record<number, string>>({});
  const [date, setDate] = useState(todayIso());

  const { data, isLoading } = useQuery<{ invoices: OpenInvoice[]; totalOutstanding: number }>({
    queryKey: ["receipt-open-invoices", receipt.customerId],
    enabled: !!receipt.customerId,
    queryFn: async () => (await fetch(`/api/receipts/open-invoices/${receipt.customerId}`)).json(),
  });

  const openInvoices = data?.invoices ?? [];
  const available = receipt.unallocatedAmount;

  const manualTotal = round2(Object.values(lines).reduce((s, v) => s + (Number(v) || 0), 0));
  const remaining = round2(available - Math.min(manualTotal, available));
  const over = manualTotal > available + 0.009;

  const apply = useMutation({
    mutationFn: async (auto: boolean) => {
      const allocations = Object.entries(lines)
        .map(([invoiceId, v]) => ({ invoiceId: Number(invoiceId), amountApplied: Number(v) || 0 }))
        .filter((a) => a.amountApplied > 0.009);
      const res = await fetch(`/api/receipts/${receipt.id}/allocate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(auto ? { auto: true, date } : { allocations, date }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to apply credit");
      return res.json();
    },
    onSuccess: onSaved,
  });

  const fifoPreview = useMemo(() => {
    let rem = available;
    const out: Record<number, number> = {};
    for (const inv of openInvoices) {
      if (rem <= 0.009) break;
      const a = Math.min(inv.balanceDue, rem);
      out[inv.id] = round2(a);
      rem = round2(rem - a);
    }
    return out;
  }, [openInvoices, available]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl my-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-blue-600 to-violet-600">
          <div className="flex items-center gap-3 text-white">
            <div className="h-9 w-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Link2 size={18} />
            </div>
            <div>
              <h2 className="text-base font-semibold leading-tight">Apply Credit to Invoices</h2>
              <p className="text-[11px] text-white/80">
                {receipt.receiptNumber} · {receipt.customerName}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Tile label="Receipt Amount" value={fmtMoney(receipt.amount)} />
            <Tile label="Already Applied" value={fmtMoney(receipt.allocatedAmount)} />
            <Tile label="Available Credit" value={fmtMoney(available)} tone="violet" />
            <Tile label="Will Remain" value={fmtMoney(remaining)} tone="slate" />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <label className="block mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Allocation Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLines(Object.fromEntries(Object.entries(fifoPreview).map(([k, v]) => [k, String(v)])))}
                disabled={openInvoices.length === 0}
                className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-40"
              >
                <Zap size={12} /> Fill FIFO
              </button>
              <button
                type="button"
                onClick={() => apply.mutate(true)}
                disabled={openInvoices.length === 0 || apply.isPending}
                className="text-[11px] font-semibold px-3 py-1.5 rounded-lg text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-95 disabled:opacity-40"
              >
                Auto Set-Off (FIFO)
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            {isLoading && <p className="px-4 py-6 text-xs text-slate-500">Loading open invoices…</p>}
            {!isLoading && openInvoices.length === 0 && (
              <p className="px-4 py-6 text-xs text-slate-500">
                This customer has no open invoices. The credit stays on account.
              </p>
            )}
            {openInvoices.length > 0 && (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-slate-200">
                    <th className="px-4 py-2 font-medium">Invoice</th>
                    <th className="px-3 py-2 font-medium">Issue</th>
                    <th className="px-3 py-2 font-medium">Due</th>
                    <th className="px-3 py-2 font-medium text-right">Balance</th>
                    <th className="px-4 py-2 font-medium text-right w-36">Apply</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {openInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2 font-semibold">
                        <a
                          href={`/invoices/${inv.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="View invoice details"
                          className="text-blue-600 hover:text-blue-800 hover:underline underline-offset-2"
                        >
                          {inv.invoiceNumber}
                        </a>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{fmtDateShort(inv.issueDate)}</td>
                      <td className="px-3 py-2">
                        <span className={inv.overdue ? "text-red-600 font-medium" : "text-slate-600"}>
                          {inv.dueDate ? fmtDateShort(inv.dueDate) : "—"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-red-600">{fmtMoney(inv.balanceDue)}</td>
                      <td className="px-4 py-1.5 text-right">
                        <input
                          type="number"
                          step="0.01"
                          max={inv.balanceDue}
                          value={lines[inv.id] ?? ""}
                          onChange={(e) => setLines((p) => ({ ...p, [inv.id]: e.target.value }))}
                          placeholder="0.00"
                          className="w-32 px-2 py-1 text-right text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {over && (
            <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <AlertTriangle size={14} />
              Lines ({fmtMoney(manualTotal)}) exceed the available credit ({fmtMoney(available)}). Extra will be ignored.
            </div>
          )}
          {remaining > 0.009 && (
            <div className="flex items-center gap-2 text-xs text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2">
              <Coins size={14} />
              {fmtMoney(remaining)} will stay as customer credit.
            </div>
          )}
          {apply.isError && <p className="text-xs text-red-600">{(apply.error as Error).message}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 text-slate-600 hover:bg-white"
          >
            Cancel
          </button>
          <button
            onClick={() => apply.mutate(false)}
            disabled={manualTotal <= 0.009 || apply.isPending}
            className="px-5 py-2 text-xs font-semibold rounded-xl text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-95 disabled:opacity-40"
          >
            {apply.isPending ? "Applying…" : "Apply Set-Off"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, tone = "slate" }: { label: string; value: string; tone?: "slate" | "violet" }) {
  const tones = {
    slate: "border-slate-200 bg-slate-50 text-slate-800",
    violet: "border-violet-200 bg-violet-50 text-violet-700",
  } as const;
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${tones[tone]}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">{label}</p>
      <p className="text-sm font-bold mt-0.5">{value}</p>
    </div>
  );
}
