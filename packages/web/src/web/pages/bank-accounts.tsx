import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { Plus, X, Trash2, Landmark, Pencil, Check } from "lucide-react";

type BankForm = {
  accountName: string;
  accountNumber: string;
  bankName: string;
  branch: string;
  swift: string;
  note: string;
};

const EMPTY: BankForm = {
  accountName: "",
  accountNumber: "",
  bankName: "",
  branch: "",
  swift: "",
  note: "",
};

export default function BankAccountsPage() {
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<BankForm>(EMPTY);
  const queryClient = useQueryClient();

  const bankQuery = useQuery({
    queryKey: ["bank-accounts"],
    queryFn: async () => (await api["bank-accounts"].$get()).json(),
  });

  const close = () => {
    setForm(EMPTY);
    setEditId(null);
    setShowForm(false);
  };

  const saveBank = useMutation({
    mutationFn: async (data: BankForm) => {
      if (editId != null) {
        const res = await api["bank-accounts"][":id"].$put({
          param: { id: String(editId) },
          json: data,
        });
        return res.json();
      }
      const res = await api["bank-accounts"].$post({ json: data });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bank-accounts"] });
      close();
    },
  });

  const deleteBank = useMutation({
    mutationFn: async (id: number) => {
      await api["bank-accounts"][":id"].$delete({ param: { id: String(id) } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["bank-accounts"] }),
  });

  const list: any[] = (bankQuery.data as any)?.bankAccounts ?? [];

  const startEdit = (b: any) => {
    setEditId(b.id);
    setForm({
      accountName: b.accountName ?? "",
      accountNumber: b.accountNumber ?? "",
      bankName: b.bankName ?? "",
      branch: b.branch ?? "",
      swift: b.swift ?? "",
      note: b.note ?? "",
    });
    setShowForm(true);
  };

  return (
    <Layout>
      <PageHeader
        title="Bank Accounts"
        subtitle="Payment bank details shown on invoices"
        actions={
          <button
            onClick={() => (showForm ? close() : setShowForm(true))}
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
              saveBank.mutate(form);
            }}
            className="bg-white border border-gray-200 rounded-xl p-5"
          >
            <div className="text-sm font-semibold text-gray-900 mb-4">
              {editId != null ? "Edit Bank Account" : "New Bank Account"}
            </div>
            <div className="grid grid-cols-3 gap-4">
              <Input
                label="Account Name"
                required
                placeholder="AERONAUT TRAVELS PVT LTD"
                value={form.accountName}
                onChange={(v) => setForm({ ...form, accountName: v })}
              />
              <Input
                label="Account Number"
                required
                mono
                placeholder="100510011036"
                value={form.accountNumber}
                onChange={(v) => setForm({ ...form, accountNumber: v })}
              />
              <Input
                label="Bank Name"
                required
                placeholder="Nations Trust Bank PLC"
                value={form.bankName}
                onChange={(v) => setForm({ ...form, bankName: v })}
              />
              <Input
                label="Branch"
                required
                placeholder="WATTALA"
                value={form.branch}
                onChange={(v) => setForm({ ...form, branch: v })}
              />
              <Input
                label="SWIFT / BIC Code"
                required
                mono
                upper
                placeholder="NTBCLKLX"
                value={form.swift}
                onChange={(v) => setForm({ ...form, swift: v })}
              />
              <Input
                label="Note"
                placeholder="Optional note"
                value={form.note}
                onChange={(v) => setForm({ ...form, note: v })}
              />
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={close}
                className="text-sm font-medium px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveBank.isPending}
                className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
              >
                <Check size={15} />
                {saveBank.isPending ? "Saving..." : editId != null ? "Update Bank Account" : "Save Bank Account"}
              </button>
            </div>
          </form>
        )}

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <Th>Account Name</Th>
                  <Th>Account Number</Th>
                  <Th>Bank Name</Th>
                  <Th>Branch</Th>
                  <Th>SWIFT / BIC Code</Th>
                  <Th>Note</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {bankQuery.isLoading ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-sm text-gray-400">
                      Loading...
                    </td>
                  </tr>
                ) : list.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-sm text-gray-400">
                      <div className="flex flex-col items-center gap-3">
                        <Landmark size={28} className="text-gray-300" />
                        No bank accounts configured.
                      </div>
                    </td>
                  </tr>
                ) : (
                  list.map((b) => (
                    <tr key={b.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60">
                      <td className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">
                        {b.accountName || "-"}
                      </td>
                      <td className="px-4 py-3 font-mono text-gray-700 whitespace-nowrap">{b.accountNumber}</td>
                      <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{b.bankName}</td>
                      <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{b.branch || "-"}</td>
                      <td className="px-4 py-3 font-mono text-gray-700 whitespace-nowrap">{b.swift || "-"}</td>
                      <td className="px-4 py-3 text-gray-500">{b.note || "-"}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => startEdit(b)}
                            className="text-gray-300 hover:text-blue-600"
                            title="Edit"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => deleteBank.mutate(b.id)}
                            className="text-gray-300 hover:text-red-600"
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      className={`px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap ${className}`}
    >
      {children}
    </th>
  );
}

function Input({
  label,
  value,
  onChange,
  required,
  placeholder,
  mono,
  upper,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  placeholder?: string;
  mono?: boolean;
  upper?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-500 mb-1 block">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(upper ? e.target.value.toUpperCase() : e.target.value)}
        required={required}
        className={`w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 ${mono ? "font-mono" : ""}`}
      />
    </label>
  );
}
