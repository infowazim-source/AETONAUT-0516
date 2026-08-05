import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtMoney, todayIso } from "../../lib/format";
import { Plus, Trash2, BookOpen } from "lucide-react";
import { EmptyState } from "./invoices-tab";

export function LedgerTab({ customerId }: { customerId: number }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ date: todayIso(), description: "", debit: "", credit: "" });
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["customer-ledger", customerId],
    queryFn: async () => (await api.customers[":id"].ledger.$get({ param: { id: String(customerId) } })).json(),
  });

  const addEntry = useMutation({
    mutationFn: async () => {
      const res = await api.customers[":id"].ledger.$post({
        param: { id: String(customerId) },
        json: { date: form.date, description: form.description, debit: Number(form.debit || 0), credit: Number(form.credit || 0) },
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-ledger", customerId] });
      setForm({ date: todayIso(), description: "", debit: "", credit: "" });
      setShowForm(false);
    },
  });

  const deleteEntry = useMutation({
    mutationFn: async (entryId: number) => {
      await api.customers[":id"].ledger[":entryId"].$delete({
        param: { id: String(customerId), entryId: String(entryId) },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customer-ledger", customerId] }),
  });

  const list = query.data?.ledger ?? [];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={() => setShowForm((s) => !s)}
          className="flex items-center gap-1.5 text-xs font-medium text-blue-600"
        >
          <Plus size={14} /> Add Ledger Entry
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addEntry.mutate();
          }}
          className="bg-white border border-gray-200 rounded-2xl p-4 grid grid-cols-5 gap-3"
        >
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs"
          />
          <input
            placeholder="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="col-span-2 border border-gray-200 rounded-lg px-3 py-2 text-xs"
            required
          />
          <input
            type="number"
            placeholder="Debit"
            value={form.debit}
            onChange={(e) => setForm({ ...form, debit: e.target.value })}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs text-right"
          />
          <input
            type="number"
            placeholder="Credit"
            value={form.credit}
            onChange={(e) => setForm({ ...form, credit: e.target.value })}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs text-right"
          />
          <div className="col-span-5 flex justify-end">
            <button
              type="submit"
              disabled={addEntry.isPending}
              className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-xs font-medium px-4 py-2 rounded-lg"
            >
              {addEntry.isPending ? "Saving..." : "Save Entry"}
            </button>
          </div>
        </form>
      )}

      {query.isLoading ? (
        <div className="p-8 text-sm text-gray-400">Loading...</div>
      ) : list.length === 0 ? (
        <EmptyState icon={BookOpen} text="No ledger entries yet." />
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
                <th className="font-medium px-5 py-3">Date</th>
                <th className="font-medium px-5 py-3">Description</th>
                <th className="font-medium px-5 py-3 text-right">Debit</th>
                <th className="font-medium px-5 py-3 text-right">Credit</th>
                <th className="font-medium px-5 py-3 text-right">Balance</th>
                <th className="font-medium px-5 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {list.map((entry: any) => (
                <tr key={entry.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-5 py-3 text-gray-600">{entry.date}</td>
                  <td className="px-5 py-3 text-gray-900">{entry.description}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-red-600">
                    {entry.debit ? fmtMoney(entry.debit) : "-"}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums text-emerald-600">
                    {entry.credit ? fmtMoney(entry.credit) : "-"}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums font-medium">{fmtMoney(entry.balance)}</td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => deleteEntry.mutate(entry.id)}
                      className="text-gray-300 hover:text-red-600"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
