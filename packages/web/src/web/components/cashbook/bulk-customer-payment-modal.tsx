import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Field, DateInput, SelectInput, TextInput, NumberInput } from "../po/po-fields";
import { fmtDateShort, fmtMoney } from "../../lib/format";
import { todayIso } from "../../lib/format";
import { Search, X, Users } from "lucide-react";

type LinkOption = {
  id: number;
  number: string;
  label: string;
  counterpartyName: string;
  counterpartyType: string;
  counterpartyId?: number | null;
  amount: number;
  date: string;
  reference: string | null;
};

/**
 * Records a receipt against many outstanding invoices in one pass — each
 * selected line becomes its own cash inflow with its own receipt number.
 */
export function BulkCustomerPaymentModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [date, setDate] = useState(todayIso());
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [account, setAccount] = useState("Cash In Hand");
  const [reference, setReference] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  const optionsQuery = useQuery({
    queryKey: ["cashbook-options"],
    queryFn: async () =>
      (await fetch("/api/cashbook/options")).json() as Promise<{
        paymentMethods: string[];
        accounts: string[];
      }>,
  });

  const linksQuery = useQuery({
    queryKey: ["cashbook-links", "Invoice"],
    queryFn: async () =>
      (await fetch("/api/cashbook/links?module=Invoice")).json() as Promise<{ links: LinkOption[] }>,
  });

  const outstanding = useMemo(() => {
    const rows = (linksQuery.data?.links ?? []).filter((l) => l.amount > 0.009);
    if (!search.trim()) return rows;
    const t = search.toLowerCase();
    return rows.filter((l) => l.label.toLowerCase().includes(t));
  }, [linksQuery.data, search]);

  const total = useMemo(
    () => Object.values(selected).reduce((s, v) => s + (Number(v) || 0), 0),
    [selected],
  );
  const selectedCount = Object.keys(selected).length;

  const save = useMutation({
    mutationFn: async () => {
      const lines = Object.entries(selected)
        .map(([id, amount]) => {
          const link = outstanding.find((l) => String(l.id) === id);
          if (!link) return null;
          return {
            direction: "in",
            date,
            amount: Number(amount) || 0,
            paymentMethod,
            account,
            referenceCode: reference || link.reference || null,
            category: "Customer Payment",
            linkedModule: "Invoice",
            linkedRecordId: link.id,
            linkedRecordNumber: link.number,
            counterpartyType: "Customer",
            counterpartyId: link.counterpartyId ?? null,
            counterpartyName: link.counterpartyName,
            remarks: `Bulk customer payment against ${link.number}`,
          };
        })
        .filter(Boolean);
      const res = await fetch("/api/cashbook/bulk-customer-payment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lines, date, user: "Admin User", allowDuplicate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk payment failed");
      return data as { created: string[]; skipped: { customerName: string; reason: string }[] };
    },
    onSuccess: (d) => {
      const skipped = d.skipped.length
        ? ` · ${d.skipped.length} skipped (${d.skipped.map((s) => `${s.customerName}: ${s.reason}`).join("; ")})`
        : "";
      onSaved(`${d.created.length} receipt${d.created.length === 1 ? "" : "s"} issued${skipped}`);
    },
    onError: (e: any) => setError(e.message),
  });

  const toggle = (link: LinkOption) => {
    setSelected((s) => {
      const next = { ...s };
      if (next[link.id] !== undefined) delete next[link.id];
      else next[link.id] = String(link.amount);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/30 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="w-[880px] max-h-[86vh] bg-white rounded-2xl border border-gray-200 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
              <Users size={15} className="text-white" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Bulk Customer Payment</h3>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Select outstanding invoices — each line is posted as its own receipt.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700">
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-3 px-5 py-4 border-b border-gray-200 bg-gray-50/60">
          <Field label="Payment Date">
            <DateInput value={date} onChange={setDate} />
          </Field>
          <Field label="Payment Method">
            <SelectInput
              value={paymentMethod}
              onChange={setPaymentMethod}
              options={optionsQuery.data?.paymentMethods ?? ["Cash"]}
            />
          </Field>
          <Field label="Bank / Cash Account">
            <SelectInput
              value={account}
              onChange={setAccount}
              options={optionsQuery.data?.accounts ?? ["Cash In Hand"]}
            />
          </Field>
          <Field label="Reference Code">
            <TextInput value={reference} onChange={setReference} placeholder="Slip / cheque no." />
          </Field>
        </div>

        <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-300" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice or customer"
              className="w-72 border border-gray-200 rounded-lg pl-7 pr-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
          <button
            onClick={() =>
              setSelected(
                selectedCount === outstanding.length
                  ? {}
                  : Object.fromEntries(outstanding.map((l) => [l.id, String(l.amount)])),
              )
            }
            className="text-[11px] font-medium text-blue-700 hover:underline"
          >
            {selectedCount === outstanding.length && outstanding.length > 0 ? "Clear all" : "Select all"}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-900 sticky top-0">
              <tr>
                <th className="px-3 py-2.5 w-10"></th>
                <th className="px-3 py-2.5 text-left text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-300">Invoice</th>
                <th className="px-3 py-2.5 text-left text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-300">Customer</th>
                <th className="px-3 py-2.5 text-left text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-300">Date</th>
                <th className="px-3 py-2.5 text-right text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-300">Balance Due</th>
                <th className="px-3 py-2.5 text-right text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-300 w-40">Amount Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {outstanding.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-gray-400">
                    No outstanding invoices.
                  </td>
                </tr>
              )}
              {outstanding.map((l) => {
                const checked = selected[l.id] !== undefined;
                return (
                  <tr key={l.id} className={checked ? "bg-blue-50/40" : "hover:bg-gray-50/70"}>
                    <td className="px-3 py-2">
                      <input type="checkbox" checked={checked} onChange={() => toggle(l)} className="accent-blue-600" />
                    </td>
                    <td className="px-3 py-2 font-medium text-gray-900 whitespace-nowrap">{l.number}</td>
                    <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{l.counterpartyName}</td>
                    <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{fmtDateShort(l.date)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-gray-900">{fmtMoney(l.amount)}</td>
                    <td className="px-3 py-2">
                      <NumberInput
                        value={selected[l.id] ?? ""}
                        onChange={(v) => setSelected((s) => ({ ...s, [l.id]: v }))}
                        className="py-1 text-xs"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {error && (
          <div className="px-5 py-2.5 bg-red-50 border-t border-red-200 text-xs text-red-700">{error}</div>
        )}

        <div className="flex items-center justify-between px-5 py-4 border-t border-gray-200">
          <div className="flex items-center gap-4">
            <span className="text-[11px] text-gray-500">
              {selectedCount} selected · Total{" "}
              <span className="font-semibold text-gray-900 tabular-nums">{fmtMoney(total)}</span>
            </span>
            <label className="flex items-center gap-1.5 text-[11px] text-gray-500">
              <input
                type="checkbox"
                checked={allowDuplicate}
                onChange={(e) => setAllowDuplicate(e.target.checked)}
                className="accent-blue-600"
              />
              Allow duplicates
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              disabled={selectedCount === 0 || save.isPending}
              onClick={() => {
                setError(null);
                save.mutate();
              }}
              className="px-4 py-2 text-xs font-semibold text-white rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 disabled:opacity-50"
            >
              Post {selectedCount || ""} Receipt{selectedCount === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
