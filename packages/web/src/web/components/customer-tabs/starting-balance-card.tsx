import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Wallet, Pencil, X, History } from "lucide-react";
import { fmtMoney, fmtDateShort } from "../../lib/format";
import type { Customer } from "../../types/customer";

type AuditEntry = {
  id: number;
  oldAmount: number;
  oldBalanceType: string | null;
  oldDate: string | null;
  newAmount: number;
  newBalanceType: string | null;
  newDate: string | null;
  remarks: string | null;
  performedBy: string;
  createdAt: string;
};

/**
 * Manual Starting Balance setup — entered once when the account is opened, editable later
 * by authorized users only through this dedicated action (never via the general profile
 * edit form), with every change logged to a permanent audit trail.
 */
export function StartingBalanceCard({ customer }: { customer: Customer }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    startingBalance: String(customer.startingBalance ?? 0),
    balanceType: customer.balanceType ?? "Debit",
    startingBalanceDate: customer.startingBalanceDate ?? "",
    openingBalanceRemarks: customer.openingBalanceRemarks ?? "",
  });

  const auditQuery = useQuery({
    queryKey: ["starting-balance-audit", customer.id],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customer.id}/starting-balance/audit`);
      if (!res.ok) throw new Error("Failed to load audit history");
      return res.json() as Promise<{ audit: AuditEntry[] }>;
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/customers/${customer.id}/starting-balance`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startingBalance: Number(form.startingBalance || 0),
          balanceType: form.balanceType,
          startingBalanceDate: form.startingBalanceDate || null,
          openingBalanceRemarks: form.openingBalanceRemarks || null,
        }),
      });
      if (!res.ok) throw new Error("Failed to save starting balance");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-record", customer.id] });
      queryClient.invalidateQueries({ queryKey: ["starting-balance-audit", customer.id] });
      queryClient.invalidateQueries({ queryKey: ["customer-invoice-statement", customer.id] });
      queryClient.invalidateQueries({ queryKey: ["customer-summary", customer.id] });
      queryClient.invalidateQueries({ queryKey: ["customer-report", customer.id] });
      queryClient.invalidateQueries({ queryKey: ["credit-alerts"] });
      setEditing(false);
    },
  });

  const hasStartingBalance = !!customer.startingBalanceDate || Number(customer.startingBalance ?? 0) !== 0;

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-1.5 text-gray-900">
          <Wallet size={15} className="text-blue-600" />
          <h3 className="text-sm font-semibold">Starting Balance Setup</h3>
        </div>
        {!editing && (
          <button
            onClick={() => {
              setForm({
                startingBalance: String(customer.startingBalance ?? 0),
                balanceType: customer.balanceType ?? "Debit",
                startingBalanceDate: customer.startingBalanceDate ?? "",
                openingBalanceRemarks: customer.openingBalanceRemarks ?? "",
              });
              setEditing(true);
            }}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-medium px-3 py-1.5 rounded-lg"
          >
            <Pencil size={12} /> {hasStartingBalance ? "Edit Starting Balance" : "Set Starting Balance"}
          </button>
        )}
      </div>

      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
          className="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          <label className="block">
            <span className="text-xs font-medium text-gray-500 mb-1 block">Starting Balance (LKR)</span>
            <input
              type="number"
              step="0.01"
              value={form.startingBalance}
              onChange={(e) => setForm({ ...form, startingBalance: e.target.value })}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-500 mb-1 block">Balance Type</span>
            <select
              value={form.balanceType}
              onChange={(e) => setForm({ ...form, balanceType: e.target.value })}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
            >
              <option>Debit</option>
              <option>Credit</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-500 mb-1 block">Starting Balance Date</span>
            <input
              type="date"
              value={form.startingBalanceDate}
              onChange={(e) => setForm({ ...form, startingBalanceDate: e.target.value })}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-500 mb-1 block">Opening Balance Remarks</span>
            <input
              value={form.openingBalanceRemarks}
              onChange={(e) => setForm({ ...form, openingBalanceRemarks: e.target.value })}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </label>
          <div className="col-span-2 sm:col-span-4 flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-sm font-medium text-gray-500 px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={save.isPending}
              className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
            >
              {save.isPending ? "Saving..." : "Save Starting Balance"}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Starting Balance" value={fmtMoney(Number(customer.startingBalance ?? 0))} />
          <Field
            label="Balance Type"
            value={customer.balanceType ?? "Debit"}
            accent={customer.balanceType === "Credit" ? "text-emerald-600" : "text-amber-600"}
          />
          <Field label="As At Date" value={customer.startingBalanceDate ? fmtDateShort(customer.startingBalanceDate) : "Not set"} />
          <Field label="Remarks" value={customer.openingBalanceRemarks || "-"} />
        </div>
      )}

      {!!auditQuery.data?.audit?.length && (
        <div className="mt-4 pt-4 border-t border-gray-100">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400 tracking-wide mb-2">
            <History size={12} /> CHANGE HISTORY
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {auditQuery.data.audit.map((a) => (
              <div key={a.id} className="flex items-center justify-between text-[11px] text-gray-500 border-b border-gray-50 pb-1.5">
                <span>
                  {fmtMoney(a.oldAmount)} ({a.oldBalanceType ?? "Debit"}) <X size={9} className="inline mx-1 text-gray-300" />{" "}
                  <span className="font-semibold text-gray-800">
                    {fmtMoney(a.newAmount)} ({a.newBalanceType ?? "Debit"})
                  </span>
                </span>
                <span className="text-gray-400 shrink-0 ml-2">
                  {a.performedBy} · {new Date(a.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">{label}</div>
      <div className={`text-sm font-semibold text-gray-900 ${accent ?? ""}`}>{value}</div>
    </div>
  );
}
