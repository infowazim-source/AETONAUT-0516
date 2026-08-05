import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { Plus, X, Trash2, Landmark } from "lucide-react";

export default function BankAccountsPage() {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ bankName: "", accountNumber: "", branch: "", swift: "" });
  const queryClient = useQueryClient();

  const bankQuery = useQuery({
    queryKey: ["bank-accounts"],
    queryFn: async () => (await api["bank-accounts"].$get()).json(),
  });

  const createBank = useMutation({
    mutationFn: async (data: typeof form) => {
      const res = await api["bank-accounts"].$post({ json: data });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bank-accounts"] });
      setForm({ bankName: "", accountNumber: "", branch: "", swift: "" });
      setShowForm(false);
    },
  });

  const deleteBank = useMutation({
    mutationFn: async (id: number) => {
      await api["bank-accounts"][":id"].$delete({ param: { id: String(id) } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["bank-accounts"] }),
  });

  const list = bankQuery.data?.bankAccounts ?? [];

  return (
    <Layout>
      <PageHeader
        title="Bank Accounts"
        subtitle="Payment bank details shown on invoices"
        actions={
          <button
            onClick={() => setShowForm((s) => !s)}
            className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
          >
            {showForm ? <X size={16} /> : <Plus size={16} />}
            {showForm ? "Cancel" : "Add Bank Account"}
          </button>
        }
      />
      <div className="p-8 space-y-6">
        {showForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createBank.mutate(form);
            }}
            className="bg-white border border-gray-200 rounded-xl p-5 grid grid-cols-2 gap-4"
          >
            <Input label="Bank / Account Name *" value={form.bankName} onChange={(v) => setForm({ ...form, bankName: v })} required />
            <Input label="Account Number *" value={form.accountNumber} onChange={(v) => setForm({ ...form, accountNumber: v })} required />
            <Input label="Branch" value={form.branch} onChange={(v) => setForm({ ...form, branch: v })} />
            <Input label="SWIFT Code" value={form.swift} onChange={(v) => setForm({ ...form, swift: v })} />
            <div className="col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={createBank.isPending}
                className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
              >
                {createBank.isPending ? "Saving..." : "Save Bank Account"}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-2 gap-4">
          {bankQuery.isLoading ? (
            <div className="col-span-2 p-10 text-center text-sm text-gray-400 bg-white border border-gray-200 rounded-xl">
              Loading...
            </div>
          ) : list.length === 0 ? (
            <div className="col-span-2 p-10 text-center text-sm text-gray-400 bg-white border border-gray-200 rounded-xl flex flex-col items-center gap-3">
              <Landmark size={28} className="text-gray-300" />
              No bank accounts configured.
            </div>
          ) : (
            list.map((b: any) => (
              <div key={b.id} className="bg-white border border-gray-200 rounded-xl p-5 relative">
                <button
                  onClick={() => deleteBank.mutate(b.id)}
                  className="absolute top-4 right-4 text-gray-300 hover:text-red-600"
                >
                  <Trash2 size={15} />
                </button>
                <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center mb-3">
                  <Landmark size={16} className="text-blue-600" />
                </div>
                <div className="font-semibold text-gray-900 text-sm">{b.bankName}</div>
                <div className="text-sm text-gray-600 mt-1">{b.accountNumber}</div>
                <div className="text-xs text-gray-400 mt-2">Branch: {b.branch || "-"}</div>
                <div className="text-xs text-gray-400">SWIFT: {b.swift || "-"}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </Layout>
  );
}

function Input({
  label,
  value,
  onChange,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-500 mb-1 block">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
      />
    </label>
  );
}
