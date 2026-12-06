import { GeneralCustomerPanel, isGeneralCustomer, type GeneralCustomerDetails } from "./general-customer-panel";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { X, Wallet, Zap, AlertTriangle, Coins, Search, Pencil, Lock, Link2, DollarSign } from "lucide-react";
import { fmtMoney, fmtDateShort, todayIso } from "../lib/format";
import { PAYMENT_METHODS, RECEIPT_BANK_OPTIONS } from "../types";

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

type CreditReceipt = {
  id: number;
  receiptNumber: string;
  paymentNumber: string;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber: string | null;
  bank: string | null;
  amount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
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

/** Payment method that draws on the customer's existing (unapplied) credit instead of new money. */
const CUSTOMER_CREDIT_METHOD = "Customer Available Credit";

/** Shape needed to prefill the modal in edit mode. */
type EditableReceipt = {
  id: number;
  receiptNumber: string;
  paymentNumber: string;
  customerId: number | null;
  customerName: string;
  customerCode: string | null;
  paymentDate: string;
  paymentMethod: string;
  bank: string | null;
  referenceNumber: string | null;
  amount: number;
  receivedBy: string;
  remark: string | null;
  customerPhone?: string | null;
  contactName?: string | null;
  customerRemark?: string | null;
  customerNotes?: string | null;
  allocations: { id: number; invoiceNumber: string; amountApplied: number; allocatedOn: string; note: string | null }[];
  allocatedAmount: number;
  unallocatedAmount: number;
};

export function ReceiptFormModal({
  onClose,
  onSaved,
  receipt,
}: {
  onClose: () => void;
  onSaved: () => void;
  /** Pass an existing receipt to open the modal in edit mode. */
  receipt?: EditableReceipt | null;
}) {
  const isEdit = !!receipt;
  const [customerId, setCustomerId] = useState<number | null>(receipt?.customerId ?? null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [paymentDate, setPaymentDate] = useState(receipt?.paymentDate ?? todayIso());
  const [paymentMethod, setPaymentMethod] = useState(receipt?.paymentMethod ?? PAYMENT_METHODS[0]);
  const initialBank = receipt?.bank ?? "";
  const [bankChoice, setBankChoice] = useState(
    initialBank === "" || RECEIPT_BANK_OPTIONS.includes(initialBank) ? initialBank : "Other"
  );
  const [bankOther, setBankOther] = useState(
    initialBank !== "" && !RECEIPT_BANK_OPTIONS.includes(initialBank) ? initialBank : ""
  );
  const bank = bankChoice === "Other" ? bankOther.trim() : bankChoice;
  const [referenceNumber, setReferenceNumber] = useState(receipt?.referenceNumber ?? "");
  const [amount, setAmount] = useState(receipt ? String(receipt.amount) : "");
  const [receivedBy, setReceivedBy] = useState(receipt?.receivedBy ?? "");
  const [remark, setRemark] = useState(receipt?.remark ?? "");
  const [autoAllocate, setAutoAllocate] = useState(!isEdit);
  const [gc, setGc] = useState<GeneralCustomerDetails>({
    billToName: receipt?.customerName ?? "",
    contactNo: receipt?.customerPhone ?? "",
    customerName: receipt?.contactName ?? "",
    remark: receipt?.customerRemark ?? "",
    notes: receipt?.customerNotes ?? "",
  });
  const [lines, setLines] = useState<Record<number, string>>({});
  /** Selected overpayments / advance credits of this customer to set off in the same action. */
  const [creditLines, setCreditLines] = useState<Record<number, string>>({});
  /** "auto" spreads the selected credit oldest-first; "choose" lets the user target specific invoices. */
  const [creditMode, setCreditMode] = useState<"auto" | "choose">("auto");
  /** Credit amount the user targets at each invoice (choose mode only). */
  const [creditApply, setCreditApply] = useState<Record<number, string>>({});
  /** Quick "search invoice number" picker — jumps to a specific invoice and applies credit to it. */
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [highlightInvoiceId, setHighlightInvoiceId] = useState<number | null>(null);
  const invoiceRowRefs = useRef(new Map<number, HTMLTableRowElement>());

  const { data: nextNo } = useQuery<{ receiptNumber: string; paymentNumber: string }>({
    queryKey: ["receipt-next-number"],
    queryFn: async () => (await fetch("/api/receipts/next-number")).json(),
    enabled: !isEdit,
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
    const found = list.find((c) => c.id === customerId) ?? null;
    if (found) return found;
    if (receipt) return { id: receipt.customerId ?? 0, name: receipt.customerName, customerCode: receipt.customerCode };
    return null;
  }, [customerData, customerId, receipt]);

  const isGeneral = useMemo(() => {
    const raw: any = customerData;
    const list: CustomerLite[] = Array.isArray(raw) ? raw : (raw?.customers ?? []);
    const found = list.find((c) => c.id === customerId);
    return isGeneralCustomer(found ?? (receipt ? { name: receipt.customerName } : null));
  }, [customerData, customerId, receipt]);

  const { data: openData, isLoading: openLoading } = useQuery<{
    invoices: OpenInvoice[];
    totalOutstanding: number;
  }>({
    queryKey: ["receipt-open-invoices", customerId],
    enabled: !!customerId && !isEdit,
    queryFn: async () => (await fetch(`/api/receipts/open-invoices/${customerId}`)).json(),
  });

  const openInvoices = openData?.invoices ?? [];

  // Unapplied overpayments / advances already sitting on this customer's account.
  const { data: creditsData, isLoading: creditsLoading } = useQuery<{
    credits: CreditReceipt[];
    totalCredit: number;
  }>({
    queryKey: ["customer-open-credits", customerId],
    enabled: !!customerId && !isEdit,
    queryFn: async () => (await fetch(`/api/receipts/credit-balances/${customerId}`)).json(),
  });
  const openCredits = creditsData?.credits ?? [];
  const openCreditTotal = round2(creditsData?.totalCredit ?? 0);

  // Live credit position of the selected customer (available + unapplied receipt credit).
  const { data: creditData } = useQuery<{
    summary: { availableCredit: number; unappliedCredit: number; creditLimit: number; outstandingBalance: number };
  }>({
    queryKey: ["customer-summary", customerId],
    enabled: !!customerId,
    queryFn: async () => (await fetch(`/api/customers/${customerId}/summary`)).json(),
  });
  const availableCredit = round2(creditData?.summary?.availableCredit ?? 0);
  const unappliedCredit = round2(creditData?.summary?.unappliedCredit ?? 0);
  const usingCustomerCredit = paymentMethod === CUSTOMER_CREDIT_METHOD;

  useEffect(() => {
    setLines({});
    setCreditLines({});
    setCreditApply({});
    setInvoiceSearch("");
    setHighlightInvoiceId(null);
  }, [customerId]);

  const amountNum = round2(Number(amount || 0));

  /** Total credit the user ticked on the Overpayments & Credit panel. */
  const creditSelectedTotal = round2(
    openCredits.reduce((s, cr) => s + Math.min(round2(Number(creditLines[cr.id] ?? 0) || 0), cr.unallocatedAmount), 0)
  );

  /**
   * How much credit lands on each invoice. "auto" fills the oldest invoices
   * first; "choose" uses exactly what the user typed per invoice, capped by the
   * invoice balance and by the credit still left in the pool.
   */
  const creditTargets = useMemo(() => {
    const out: { invoiceId: number; amount: number }[] = [];
    let pool = creditSelectedTotal;
    for (const inv of openInvoices) {
      if (pool <= 0.009) break;
      const want =
        creditMode === "choose" ? round2(Number(creditApply[inv.id] ?? 0) || 0) : inv.balanceDue;
      if (want <= 0.009) continue;
      const apply = round2(Math.min(want, inv.balanceDue, pool));
      if (apply <= 0.009) continue;
      out.push({ invoiceId: inv.id, amount: apply });
      pool = round2(pool - apply);
    }
    return out;
  }, [creditSelectedTotal, openInvoices, creditMode, creditApply]);

  const creditByInvoice = useMemo(() => {
    const m = new Map<number, number>();
    for (const t of creditTargets) m.set(t.invoiceId, t.amount);
    return m;
  }, [creditTargets]);

  /**
   * Splits the per-invoice credit targets back across the selected credit
   * receipts (oldest receipt drawn down first), producing one allocate call per
   * source receipt.
   */
  const creditPlan = useMemo(() => {
    const sources = openCredits
      .map((cr) => ({
        id: cr.id,
        receiptNumber: cr.receiptNumber,
        remaining: round2(Math.min(round2(Number(creditLines[cr.id] ?? 0) || 0), cr.unallocatedAmount)),
      }))
      .filter((src) => src.remaining > 0.009);

    const plan = new Map<
      number,
      { receiptId: number; receiptNumber: string; allocations: { invoiceId: number; amountApplied: number }[]; applied: number }
    >();
    for (const target of creditTargets) {
      let need = target.amount;
      for (const src of sources) {
        if (need <= 0.009) break;
        if (src.remaining <= 0.009) continue;
        const take = round2(Math.min(src.remaining, need));
        const entry =
          plan.get(src.id) ?? { receiptId: src.id, receiptNumber: src.receiptNumber, allocations: [], applied: 0 };
        entry.allocations.push({ invoiceId: target.invoiceId, amountApplied: take });
        entry.applied = round2(entry.applied + take);
        plan.set(src.id, entry);
        src.remaining = round2(src.remaining - take);
        need = round2(need - take);
      }
    }
    return Array.from(plan.values());
  }, [openCredits, creditLines, creditTargets]);

  const creditSetoffTotal = round2(creditPlan.reduce((s, p) => s + p.applied, 0));
  const creditUnusable = round2(Math.max(0, creditSelectedTotal - creditSetoffTotal));
  const outstandingAfterCredit = round2(Math.max(0, (openData?.totalOutstanding ?? 0) - creditSetoffTotal));
  /** What the user typed into the per-invoice credit boxes, before any capping. */
  const creditRequestedTotal = round2(
    openInvoices.reduce((s, inv) => s + (round2(Number(creditApply[inv.id] ?? 0) || 0) || 0), 0)
  );
  const creditOverSelected = creditMode === "choose" && creditRequestedTotal > creditSelectedTotal + 0.009;
  const showCreditColumn = !isEdit && creditMode === "choose" && openCredits.length > 0;

  const manualTotal = round2(
    Object.values(lines).reduce((s, v) => s + (Number(v) || 0), 0)
  );
  const hasManual = manualTotal > 0.009;
  const alreadyAllocated = receipt?.allocatedAmount ?? 0;
  const allocatedPreview = isEdit
    ? alreadyAllocated
    : hasManual
      ? Math.min(manualTotal, amountNum)
      : autoAllocate
        ? Math.min(amountNum, outstandingAfterCredit)
        : 0;
  const creditPreview = round2(Math.max(0, amountNum - allocatedPreview));
  const overAllocated = hasManual && manualTotal > amountNum + 0.009;
  // In edit mode the receipt may never drop below what is already set off.
  const belowAllocated = isEdit && amountNum < alreadyAllocated - 0.009;

  const save = useMutation({
    mutationFn: async () => {
      if (isEdit && receipt) {
        const res = await fetch(`/api/receipts/${receipt.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentDate,
            paymentMethod,
            bank: bank || null,
            referenceNumber: referenceNumber || null,
            amount: amountNum,
            receivedBy: receivedBy || "Staff",
            remark: remark || null,
            ...(isGeneral
              ? {
                  customerName: gc.billToName.trim(),
                  customerPhone: gc.contactNo.trim() || null,
                  contactName: gc.customerName.trim() || null,
                  customerRemark: gc.remark.trim() || null,
                  customerNotes: gc.notes.trim() || null,
                }
              : {}),
          }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to update receipt");
        return res.json();
      }
      // Existing overpayments / advances are set off FIRST so the new money is
      // applied against the balances that actually remain afterwards.
      for (const p of creditPlan) {
        const cr = await fetch(`/api/receipts/${p.receiptId}/allocate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allocations: p.allocations, date: paymentDate }),
        });
        if (!cr.ok) {
          throw new Error(
            ((await cr.json()) as any).error ?? `Failed to set off credit ${p.receiptNumber}`
          );
        }
      }

      const allocations = Object.entries(lines)
        .map(([invoiceId, v]) => ({ invoiceId: Number(invoiceId), amountApplied: Number(v) || 0 }))
        .filter((a) => a.amountApplied > 0.009);

      // Credit-only action: nothing new was received, so no receipt is created.
      if (amountNum <= 0.009) return { creditOnly: true };

      const res = await fetch("/api/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          customerName: isGeneral
            ? gc.billToName.trim() || selectedCustomer?.name || ""
            : selectedCustomer?.name ?? "",
          ...(isGeneral
            ? {
                customerPhone: gc.contactNo.trim() || null,
                contactName: gc.customerName.trim() || null,
                customerRemark: gc.remark.trim() || null,
                customerNotes: gc.notes.trim() || null,
              }
            : {}),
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

  // Drawing on existing credit can never exceed what the customer actually holds.
  const creditExceeded = usingCustomerCredit && amountNum > availableCredit + 0.009;

  const canSave =
    (isEdit || !!customerId) &&
    (!isGeneral || gc.billToName.trim().length > 0) &&
    (amountNum > 0.009 || (!isEdit && creditSetoffTotal > 0.009)) &&
    !overAllocated &&
    !belowAllocated &&
    !creditExceeded &&
    !save.isPending;

  /** Spreads the selected credit across the open invoices, oldest first. */
  function fillCredit() {
    const next: Record<number, string> = {};
    let remaining = creditSelectedTotal;
    for (const inv of openInvoices) {
      if (remaining <= 0.009) break;
      const apply = round2(Math.min(inv.balanceDue, remaining));
      next[inv.id] = String(apply);
      remaining = round2(remaining - apply);
    }
    setCreditApply(next);
  }

  const invoiceSearchQuery = invoiceSearch.trim().toLowerCase();
  const invoiceSearchResults = useMemo(() => {
    if (!invoiceSearchQuery) return [];
    return openInvoices.filter((inv) => inv.invoiceNumber.toLowerCase().includes(invoiceSearchQuery)).slice(0, 8);
  }, [openInvoices, invoiceSearchQuery]);
  const openCreditFullTotal = round2(openCredits.reduce((s, cr) => s + cr.unallocatedAmount, 0));

  /**
   * Picks one invoice by number and sets it off against available credit directly —
   * ticks all credit if none is selected yet, switches to "Choose invoices", fills in
   * the largest amount that invoice can still absorb, then scrolls it into view.
   */
  function pickInvoiceForCreditSetOff(inv: OpenInvoice) {
    if (openCredits.length === 0) return;
    setCreditMode("choose");
    const willTickAll = creditSelectedTotal <= 0.009;
    if (willTickAll) {
      setCreditLines(Object.fromEntries(openCredits.map((cr) => [cr.id, String(cr.unallocatedAmount)])));
    }
    const poolTotal = willTickAll ? openCreditFullTotal : creditSelectedTotal;
    setCreditApply((prev) => {
      const others = round2(
        Object.entries(prev).reduce((s, [id, v]) => (Number(id) === inv.id ? s : s + (round2(Number(v) || 0))), 0)
      );
      const available = round2(Math.max(0, poolTotal - others));
      const amount = round2(Math.min(available, inv.balanceDue));
      return { ...prev, [inv.id]: amount > 0.009 ? String(amount) : (prev[inv.id] ?? "") };
    });
    setInvoiceSearch("");
    setHighlightInvoiceId(inv.id);
    window.setTimeout(() => setHighlightInvoiceId((cur) => (cur === inv.id ? null : cur)), 2500);
    requestAnimationFrame(() => {
      invoiceRowRefs.current.get(inv.id)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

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
              {isEdit ? <Pencil size={18} /> : <Wallet size={18} />}
            </div>
            <div>
              <h2 className="text-base font-semibold leading-tight">
                {isEdit ? "Edit Payment / Receipt" : "Record Payment / Receipt"}
              </h2>
              <p className="text-[11px] text-white/80">
                {isEdit
                  ? `${receipt!.receiptNumber} · ${receipt!.paymentNumber}`
                  : nextNo
                    ? `${nextNo.receiptNumber} · ${nextNo.paymentNumber}`
                    : "Generating numbers…"}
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
              {isEdit ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                  <p className="text-sm font-semibold text-slate-800">{receipt!.customerName}</p>
                  <p className="text-[10px] text-slate-500">{receipt!.customerCode ?? "—"}</p>
                  <p className="mt-2 flex items-start gap-1.5 text-[10px] text-slate-500">
                    <Lock size={11} className="mt-px shrink-0" />
                    The customer is locked once a receipt exists. Delete and re-record the receipt to move it to
                    another customer.
                  </p>
                </div>
              ) : (
                <>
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
                </>
              )}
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
                {usingCustomerCredit && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-[10px] leading-snug text-violet-700">
                    <Coins size={11} className="mt-px shrink-0" />
                    Drawing on credit already on this account — available {fmtMoney(availableCredit)}
                    {unappliedCredit > 0.009 ? ` (unapplied receipts ${fmtMoney(unappliedCredit)})` : ""}.
                  </p>
                )}
              </Field>
              <Field label="Bank">
                <select
                  value={bankChoice}
                  onChange={(e) => {
                    setBankChoice(e.target.value);
                    if (e.target.value !== "Other") setBankOther("");
                  }}
                  className={inputCls}
                >
                  <option value="">Select bank…</option>
                  {RECEIPT_BANK_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                  <option value="Other">Other</option>
                </select>
                {bankChoice === "Other" && (
                  <input
                    value={bankOther}
                    onChange={(e) => setBankOther(e.target.value)}
                    placeholder="Type bank / account name"
                    autoFocus
                    className={`${inputCls} mt-2`}
                  />
                )}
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

          {isGeneral && (
            <GeneralCustomerPanel value={gc} onChange={(patch) => setGc((g) => ({ ...g, ...patch }))} />
          )}

          {/* Overpayments & credit already held for this customer — selectable for set-off */}
          {!isEdit && (
            <div className="rounded-2xl border border-violet-200 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-violet-50 border-b border-violet-200">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-violet-700">
                    Overpayments &amp; Credit
                  </h3>
                  <p className="text-[11px] text-violet-600/80">
                    {!customerId
                      ? "Select a customer to load unapplied overpayments and advances"
                      : openCredits.length === 0
                        ? "No unapplied credit on this account"
                        : `${openCredits.length} credit record(s) · ${fmtMoney(openCreditTotal)} available to set off`}
                  </p>
                </div>
                {openCredits.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-violet-200 overflow-hidden">
                      {(["auto", "choose"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setCreditMode(m)}
                          className={`px-2.5 py-1.5 text-[11px] font-medium ${
                            creditMode === m
                              ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white"
                              : "bg-white text-violet-700 hover:bg-violet-100"
                          }`}
                        >
                          {m === "auto" ? "Auto (oldest first)" : "Choose invoices"}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCreditLines(
                          Object.fromEntries(openCredits.map((cr) => [cr.id, String(cr.unallocatedAmount)]))
                        )
                      }
                      disabled={openInvoices.length === 0}
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border border-violet-200 text-violet-700 hover:bg-violet-100 disabled:opacity-40"
                    >
                      <Zap size={12} /> Select all credit
                    </button>
                    {Object.keys(creditLines).length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCreditLines({});
                          setCreditApply({});
                        }}
                        className="text-[11px] font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-white"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>

              {customerId && creditsLoading && (
                <p className="px-4 py-6 text-xs text-slate-500">Loading customer credit…</p>
              )}
              {customerId && !creditsLoading && openCredits.length === 0 && (
                <p className="px-4 py-6 text-xs text-slate-500">
                  This customer holds no unapplied overpayment or advance.
                </p>
              )}
              {!customerId && (
                <p className="px-4 py-6 text-xs text-slate-500">
                  Pick a customer on the left — any overpayment or advance they already paid will be listed here and
                  can be set off against the open invoices below.
                </p>
              )}
              {openCredits.length > 0 && (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-2 font-medium w-8"></th>
                      <th className="px-3 py-2 font-medium">Receipt</th>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Method / Ref</th>
                      <th className="px-3 py-2 font-medium text-right">Receipt Amount</th>
                      <th className="px-3 py-2 font-medium text-right">Credit Available</th>
                      <th className="px-4 py-2 font-medium text-right w-36">Set Off</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {openCredits.map((cr) => {
                      const selected = round2(Number(creditLines[cr.id] ?? 0) || 0) > 0.009;
                      return (
                        <tr key={cr.id} className={selected ? "bg-violet-50/50" : "hover:bg-slate-50/60"}>
                          <td className="px-4 py-2">
                            <input
                              type="checkbox"
                              checked={selected}
                              disabled={openInvoices.length === 0}
                              onChange={(e) =>
                                setCreditLines((prev) => {
                                  const next = { ...prev };
                                  if (e.target.checked) next[cr.id] = String(cr.unallocatedAmount);
                                  else delete next[cr.id];
                                  return next;
                                })
                              }
                              className="rounded border-slate-300 disabled:opacity-40"
                            />
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-800">
                            {cr.receiptNumber}
                            <span className="block text-[10px] font-normal text-slate-400">{cr.paymentNumber}</span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{fmtDateShort(cr.paymentDate)}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {cr.paymentMethod}
                            <span className="block text-[10px] text-slate-400">{cr.referenceNumber ?? cr.bank ?? "—"}</span>
                          </td>
                          <td className="px-3 py-2 text-right text-slate-600">{fmtMoney(cr.amount)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-violet-700">
                            {fmtMoney(cr.unallocatedAmount)}
                          </td>
                          <td className="px-4 py-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              max={cr.unallocatedAmount}
                              value={creditLines[cr.id] ?? ""}
                              disabled={openInvoices.length === 0}
                              onChange={(e) => setCreditLines((prev) => ({ ...prev, [cr.id]: e.target.value }))}
                              placeholder="0.00"
                              className="w-32 px-2 py-1 text-right text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500/30 disabled:bg-slate-50 disabled:opacity-50"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {openCredits.length > 0 && openInvoices.length === 0 && (
                <p className="px-4 py-3 text-[11px] text-amber-700 bg-amber-50 border-t border-amber-200">
                  No open invoice to set this credit against — it stays on the account until an invoice is raised.
                </p>
              )}
              {openCredits.length > 0 && openInvoices.length > 0 && (
                <div className="px-4 py-3 border-t border-violet-100 bg-violet-50/40">
                  <label className="block mb-1 text-[11px] font-semibold uppercase tracking-wide text-violet-700">
                    Set Off a Specific Invoice
                  </label>
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-violet-400" />
                    <input
                      value={invoiceSearch}
                      onChange={(e) => setInvoiceSearch(e.target.value)}
                      placeholder="Search invoice number to set off with this credit…"
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-violet-200 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                    />
                    {invoiceSearchQuery && (
                      <div className="absolute z-10 mt-1 w-full max-h-56 overflow-y-auto rounded-xl border border-violet-200 bg-white shadow-lg divide-y divide-slate-100">
                        {invoiceSearchResults.length === 0 && (
                          <p className="px-3 py-3 text-xs text-slate-400">
                            No open invoice matches “{invoiceSearch}”.
                          </p>
                        )}
                        {invoiceSearchResults.map((inv) => (
                          <button
                            key={inv.id}
                            type="button"
                            onClick={() => pickInvoiceForCreditSetOff(inv)}
                            className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-violet-50"
                          >
                            <span>
                              <span className="block text-xs font-semibold text-slate-800">{inv.invoiceNumber}</span>
                              <span className="block text-[10px] text-slate-500">
                                {fmtDateShort(inv.issueDate)} · Due {inv.dueDate ? fmtDateShort(inv.dueDate) : "—"}
                              </span>
                            </span>
                            <span className="text-xs font-semibold text-red-600">{fmtMoney(inv.balanceDue)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <p className="mt-1.5 text-[10px] text-violet-600/70">
                    Pick an invoice by number to jump straight to it and set it off with the available credit —
                    switches to “Choose invoices” automatically.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Set-off — existing allocations are read-only while editing */}
          {isEdit ? (
            <div className="rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Invoice Set-Off on this Receipt
                </h3>
                <p className="text-[11px] text-slate-500">
                  {receipt!.allocations.length} line(s) · {fmtMoney(alreadyAllocated)} applied ·{" "}
                  {fmtMoney(receipt!.unallocatedAmount)} unapplied credit. Use the Set Off / Reverse actions on the
                  register to change how this money is applied.
                </p>
              </div>
              {receipt!.allocations.length === 0 ? (
                <p className="px-4 py-6 text-xs text-slate-500">
                  Nothing set off yet — the full amount is held as customer credit.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-2 font-medium">Invoice</th>
                      <th className="px-3 py-2 font-medium">Set Off On</th>
                      <th className="px-3 py-2 font-medium">Basis</th>
                      <th className="px-4 py-2 font-medium text-right">Amount Applied</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {receipt!.allocations.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-2 font-semibold text-slate-800">
                          <span className="inline-flex items-center gap-1.5">
                            <Link2 size={11} className="text-blue-500" />
                            {a.invoiceNumber}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{fmtDateShort(a.allocatedOn)}</td>
                        <td className="px-3 py-2 text-slate-400">{a.note ?? "—"}</td>
                        <td className="px-4 py-2 text-right font-semibold text-emerald-700">
                          {fmtMoney(a.amountApplied)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Invoice Set-Off</h3>
                <p className="text-[11px] text-slate-500">
                  {customerId
                    ? `${openInvoices.length} open invoice(s) · Outstanding ${fmtMoney(openData?.totalOutstanding ?? 0)}`
                    : "Select a customer to load open invoices"}
                </p>
                {showCreditColumn && (
                  <p className="text-[11px] text-violet-600">
                    Apply Credit column active · {fmtMoney(creditSelectedTotal)} selected ·{" "}
                    {fmtMoney(round2(Math.max(0, creditSelectedTotal - creditSetoffTotal)))} still unassigned
                  </p>
                )}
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
                {showCreditColumn && (
                  <button
                    type="button"
                    onClick={fillCredit}
                    disabled={creditSelectedTotal <= 0.009}
                    className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border border-violet-200 text-violet-700 hover:bg-violet-50 disabled:opacity-40"
                  >
                    <DollarSign size={12} /> Fill credit
                  </button>
                )}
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
                    {showCreditColumn && (
                      <th className="px-3 py-2 font-medium text-right w-36 text-violet-700">Apply Credit</th>
                    )}
                    <th className="px-4 py-2 font-medium text-right w-36">
                      {showCreditColumn ? "Apply New Payment" : "Apply"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {openInvoices.map((inv) => (
                    <tr
                      key={inv.id}
                      ref={(el) => {
                        if (el) invoiceRowRefs.current.set(inv.id, el);
                        else invoiceRowRefs.current.delete(inv.id);
                      }}
                      className={
                        highlightInvoiceId === inv.id
                          ? "bg-violet-100/70 ring-1 ring-inset ring-violet-300 transition-colors"
                          : "hover:bg-slate-50/60 transition-colors"
                      }
                    >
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
                      <td className="px-3 py-2 text-right text-slate-700">{fmtMoney(inv.invoiceTotal)}</td>
                      <td className="px-3 py-2 text-right text-slate-500">{fmtMoney(inv.paymentsReceivedTotal)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-red-600">{fmtMoney(inv.balanceDue)}</td>
                      {showCreditColumn && (
                        <td className="px-3 py-1.5 text-right">
                          <input
                            type="number"
                            step="0.01"
                            max={inv.balanceDue}
                            value={creditApply[inv.id] ?? ""}
                            onChange={(e) => setCreditApply((p) => ({ ...p, [inv.id]: e.target.value }))}
                            placeholder="0.00"
                            className="w-32 px-2 py-1 text-right text-xs rounded-lg border border-violet-200 bg-violet-50/40 text-violet-800 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                          />
                        </td>
                      )}
                      <td className="px-4 py-1.5 text-right">
                        <input
                          type="number"
                          step="0.01"
                          max={inv.balanceDue}
                          value={lines[inv.id] ?? ""}
                          onChange={(e) => setLines((p) => ({ ...p, [inv.id]: e.target.value }))}
                          disabled={amountNum <= 0.009}
                          placeholder={amountNum <= 0.009 ? "Enter Amount Received first" : "0.00"}
                          title={
                            amountNum <= 0.009
                              ? "This column applies new money received on this receipt. Enter an Amount Received above, or use Apply Credit for existing overpayment / advance credit."
                              : undefined
                          }
                          className="w-32 px-2 py-1 text-right text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-slate-50 disabled:text-slate-400 disabled:placeholder:text-[10px] disabled:cursor-not-allowed"
                        />
                      </td>

                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          )}

          {/* Preview */}
          <div className={`grid grid-cols-1 gap-3 ${creditSetoffTotal > 0.009 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <SummaryTile label="Amount Received" value={fmtMoney(amountNum)} tone="slate" />
            {creditSetoffTotal > 0.009 && (
              <SummaryTile label="Credit Set Off" value={fmtMoney(creditSetoffTotal)} tone="violet" />
            )}
            <SummaryTile label="Applied to Invoices" value={fmtMoney(allocatedPreview)} tone="blue" />
            <SummaryTile
              label={creditPreview > 0.009 ? "Overpayment → Customer Credit" : "Customer Credit"}
              value={fmtMoney(creditPreview)}
              tone={creditPreview > 0.009 ? "violet" : "slate"}
            />
          </div>

          {belowAllocated && (
            <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              <AlertTriangle size={14} />
              This receipt already has {fmtMoney(alreadyAllocated)} set off against invoices — the amount cannot be
              lower than that. Reverse a set-off line first.
            </div>
          )}
          {usingCustomerCredit && (
            <div
              className={`flex items-center gap-2 text-xs rounded-xl px-3 py-2 border ${
                creditExceeded
                  ? "text-red-700 bg-red-50 border-red-200"
                  : "text-violet-700 bg-violet-50 border-violet-200"
              }`}
            >
              {creditExceeded ? <AlertTriangle size={14} /> : <Coins size={14} />}
              {creditExceeded
                ? `Amount ${fmtMoney(amountNum)} exceeds the credit available on this account (${fmtMoney(
                    availableCredit
                  )}). Lower the amount or pick another payment method.`
                : `Available credit on this account: ${fmtMoney(availableCredit)} · unapplied receipts ${fmtMoney(
                    unappliedCredit
                  )}. This receipt sets off ${fmtMoney(amountNum)} of it.`}
            </div>
          )}
          {creditOverSelected && (
            <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <AlertTriangle size={14} className="mt-px shrink-0" />
              <span>
                The credit you assigned to invoices ({fmtMoney(creditRequestedTotal)}) is more than the credit ticked
                on the Overpayments &amp; Credit panel ({fmtMoney(creditSelectedTotal)}). Only{" "}
                {fmtMoney(creditSetoffTotal)} will be applied, oldest invoice first — tick more credit or lower the
                lines.
              </span>
            </div>
          )}
          {overAllocated && (
            <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <AlertTriangle size={14} />
              Set-off lines ({fmtMoney(manualTotal)}) exceed the amount received ({fmtMoney(amountNum)}).
              {showCreditColumn
                ? " If this is existing credit, use the Apply Credit column instead, or hit Clear and try again."
                : " Hit Clear and try again, or raise the Amount Received."}
            </div>
          )}
          {creditSetoffTotal > 0.009 && (
            <div className="flex items-start gap-2 text-xs text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2">
              <DollarSign size={14} className="mt-px shrink-0" />
              <span>
                {fmtMoney(creditSetoffTotal)} of existing overpayment / advance credit will be set off against{" "}
                {creditByInvoice.size} invoice(s){" "}
                {creditMode === "choose" ? "you selected" : "— oldest first"} — leaving{" "}
                {fmtMoney(outstandingAfterCredit)} outstanding for the new payment.
                {creditUnusable > 0.009
                  ? creditMode === "choose"
                    ? ` ${fmtMoney(creditUnusable)} of the ticked credit is not assigned to any invoice and stays on the account.`
                    : ` ${fmtMoney(creditUnusable)} of the selected credit has no open balance to absorb it and stays on the account.`
                  : ""}
              </span>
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
            {save.isPending
              ? "Saving…"
              : isEdit
                ? "Update Receipt"
                : amountNum <= 0.009 && creditSetoffTotal > 0.009
                  ? "Set Off Credit"
                  : creditSetoffTotal > 0.009
                    ? "Save Receipt & Set Off Credit"
                    : "Save Receipt"}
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
