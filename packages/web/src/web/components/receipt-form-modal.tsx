import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { X, Wallet, Zap, AlertTriangle, Coins, Search } from "lucide-react";
import { fmtMoney, fmtDateShort, todayIso } from "../lib/format";
import { PAYMENT_METHODS } from "../types";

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

type CustomerLite = {
  id: number;
  name: string;
  customerCode: string | null;
  outstandingBalance?: number;
};

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function ReceiptFormModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [bank, setBank] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [receivedBy, setReceivedBy] = useState("");
  const [remark, setRemark] = useState("");
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [lines, setLines] = useState<Record<number, string>>({});

  const { data: nextNo } = useQuery<{ receiptNumber: string; paymentNumber: string }>({
    queryKey: ["receipt-next-number"],
    queryFn: async () => (await fetch("/api/receipts/next-number")).json(),
  });

  const { data: customerData } = useQuery<{ customers: CustomerLite[] } | CustomerLite[]>({
    queryKey: ["customers"],
    queryFn: async () => (await fetch("/api/customers")).json(),
  });

  const customers: CustomerLite[] = useMemo(() => {
    const raw: any = customerData;
    const list: CustomerLite[] = Array.isArray(raw) ? raw : (raw?.customers ?? []);
    const q = customerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name?.toLowerCase().includes(q) ||
        (c.customerCode ?? "").toLowerCase().includes(q)
    );
  }, [customerData, customerSearch]);

  const selectedCustomer = useMemo(() => {
    const raw: any = customerData;
    const list: CustomerLite[] = Array.isArray(raw) ? raw : (raw?.customers ?? []);
    return list.find((c) => c.id === customerId) ?? null;
  }, [customerData, customerId]);

  const { data: openData, isLoading: openLoading } = useQuery<{
    invoices: OpenInvoice[];
    totalOutstanding: number;
  }>({
    queryKey: ["receipt-open-invoices", customerId],
    enabled: !!customerId,
    queryFn: async () => (await fetch(`/api/receipts/open-invoices/${customerId}`)).json(),
  });

  const openInvoices = openData?.invoices ?? [];

  useEffect(() => {
    setLines({});
  }, [customerId]);

  const amountNum = round2(Number(amount || 0));
  const manualTotal = round2(
    Object.values(lines).reduce((s, v) => s + (Number(v) || 0), 0)
  );
  const hasManual = manualTotal > 0.009;
  const allocatedPreview = hasManual ? Math.min(manualTotal, amountNum) : autoAllocate ? Math.min(amountNum, openData?.totalOutstanding ?? 0) : 0;
  const creditPreview = round2(Math.max(0, amountNum - allocatedPreview));
  const overAllocated = hasManual && manualTotal > amountNum + 0.009;

  const save = useMutation({
    mutationFn: async () => {
      const allocations = Object.entries(lines)
        .map(([invoiceId, v]) => ({ invoiceId: Number(invoiceId), amountApplied: Number(v) || 0 }))
        .filter((a) => a.amountApplied > 0.009);
      const res = await fetch("/api/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          customerName: selectedCustomer?.name ?? "",
          customerCode: selectedCustomer?.customerCode ?? null,
          paymentDate,
          paymentMethod,
          bank: bank || null,
          referenceNumber: referenceNumber || null,
          amount: amountNum,
          receivedBy: receivedBy || "Staff",
          remark: remark || null,
          allocations,
          autoAllocate: allocations.length === 0 && autoAllocate,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save receipt");
      return res.json();
    },
    onSuccess: onSaved,
  });

  const canSave = !!customerId && amountNum > 0.009 && !overAllocated && !save.isPending;

  function fillAll() {
    const next: Record<number, string> = {};
    let remaining = amountNum;
    for (const inv of openInvoices) {
      if (remaining <= 0.009) break;
      const apply = Math.min(inv.balanceDue, remaining);
      next[inv.id] = String(round2(apply));
      remaining = round2(remaining - apply);
    }
    setLines(next);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-5xl my-6 bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-blue-600 to-violet-600">
          <div className="flex items-center gap-3 text-white">
            <div className="h-9 w-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Wallet size={18} />
            </div>
            <div>
              <h2 className="text-base font-semibold leading-tight">Record Payment / Receipt</h2>
              <p className="text-[11px] text-white/80">
                {nextNo ? `${nextNo.receiptNumber} · ${nextNo.paymentNumber}` : "Generating numbers…"}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Customer + payment details */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-1 space-y-3">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Customer
              </label>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customers…"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {customers.length === 0 && (
                  <p className="px-3 py-4 text-xs text-slate-400">No customers found.</p>
                )}
                {customers.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCustomerId(c.id)}
                    className={`w-full text-left px-3 py-2 hover:bg-slate-50 ${
                      customerId === c.id ? "bg-blue-50/70" : ""
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-800 truncate">{c.name}</p>
                    <p className="text-[10px] text-slate-500">{c.customerCode ?? "—"}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 grid grid-cols-2 gap-4">
              <Field label="Payment Date">
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Payment Method">
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={inputCls}>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Bank">
                <input value={bank} onChange={(e) => setBank(e.target.value)} placeholder="e.g. Commercial Bank" className={inputCls} />
              </Field>
              <Field label="Reference Number">
                <input
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Cheque / slip / txn ref"
                  className={inputCls}
                />
              </Field>
              <Field label="Amount Received (LKR)">
                <input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className={`${inputCls} font-semibold text-emerald-700`}
                />
              </Field>
              <Field label="Received By">
                <input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="Staff name" className={inputCls} />
              </Field>
              <div className="col-span-2">
                <Field label="Remark">
                  <input value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Optional note" className={inputCls} />
                </Field>
              </div>
            </div>
          </div>

          {/* Set-off */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Invoice Set-Off</h3>
                <p className="text-[11px] text-slate-500">
                  {customerId
                    ? `${openInvoices.length} open invoice(s) · Outstanding ${fmtMoney(openData?.totalOutstanding ?? 0)}`
                    : "Select a customer to load open invoices"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
                  <input
                    type="checkbox"
                    checked={autoAllocate}
                    onChange={(e) => setAutoAllocate(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Auto set-off (FIFO)
                </label>
                <button
                  type="button"
                  onClick={fillAll}
                  disabled={!customerId || amountNum <= 0.009}
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-40"
                >
                  <Zap size={12} /> Fill lines
                </button>
                {Object.keys(lines).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLines({})}
                    className="text-[11px] font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {customerId && openLoading && <p className="px-4 py-6 text-xs text-slate-500">Loading open invoices…</p>}
            {customerId && !openLoading && openInvoices.length === 0 && (
              <p className="px-4 py-6 text-xs text-slate-500">
                No open invoices. The full amount will be stored as customer credit.
              </p>
            )}
            {openInvoices.length > 0 && (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <th className="px-4 py-2 font-medium">Invoice</th>
                    <th className="px-3 py-2 font-medium">Issue</th>
                    <th className="px-3 py-2 font-medium">Due</th>
                    <th className="px-3 py-2 font-medium text-right">Total</th>
                    <th className="px-3 py-2 font-medium text-right">Paid</th>
                    <th className="px-3 py-2 font-medium text-right">Balance</th>
                    <th className="px-4 py-2 font-medium text-right w-36">Apply</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {openInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2 font-semibold text-slate-800">{inv.invoiceNumber}</td>
                      <td className="px-3 py-2 text-slate-600">{fmtDateShort(inv.issueDate)}</td>
                      <td className="px-3 py-2">
                        <span className={inv.overdue ? "text-red-600 font-medium" : "text-slate-600"}>
                          {inv.dueDate ? fmtDateShort(inv.dueDate) : "—"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-slate-700">{fmtMoney(inv.invoiceTotal)}</td>
                      <td className="px-3 py-2 text-right text-slate-500">{fmtMoney(inv.paymentsReceivedTotal)}</td>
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

          {/* Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SummaryTile label="Amount Received" value={fmtMoney(amountNum)} tone="slate" />
            <SummaryTile label="Applied to Invoices" value={fmtMoney(allocatedPreview)} tone="blue" />
            <SummaryTile
              label={creditPreview > 0.009 ? "Overpayment → Customer Credit" : "Customer Credit"}
              value={fmtMoney(creditPreview)}
              tone={creditPreview > 0.009 ? "violet" : "slate"}
            />
          </div>

          {overAllocated && (
            <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <AlertTriangle size={14} />
              Set-off lines ({fmtMoney(manualTotal)}) exceed the amount received ({fmtMoney(amountNum)}).
            </div>
          )}
          {creditPreview > 0.009 && !overAllocated && (
            <div className="flex items-center gap-2 text-xs text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2">
              <Coins size={14} />
              {fmtMoney(creditPreview)} will be held as customer credit and can be applied to future invoices.
            </div>
          )}
          {save.isError && (
            <p className="text-xs text-red-600">{(save.error as Error).message}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 text-slate-600 hover:bg-white"
          >
            Cancel
          </button>
          <button
            onClick={() => save.mutate()}
            disabled={!canSave}
            className="px-5 py-2 text-xs font-semibold rounded-xl text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-95 disabled:opacity-40"
          >
            {save.isPending ? "Saving…" : "Save Receipt"}
          </button>
        </div>
      </div>
    </div>
  );
}

const inputCls =
  "w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</label>
      {children}
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "slate" | "blue" | "violet";
}) {
  const tones = {
    slate: "border-slate-200 bg-slate-50 text-slate-800",
    blue: "border-blue-200 bg-blue-50 text-blue-700",
    violet: "border-violet-200 bg-violet-50 text-violet-700",
  } as const;
  return (
    <div className={`rounded-xl border px-4 py-3 ${tones[tone]}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">{label}</p>
      <p className="text-base font-bold mt-0.5">{value}</p>
    </div>
  );
}
