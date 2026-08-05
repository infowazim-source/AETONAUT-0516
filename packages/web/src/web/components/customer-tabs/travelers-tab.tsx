import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Plus, Trash2, PlaneTakeoff } from "lucide-react";
import { EmptyState } from "./invoices-tab";

const emptyTraveler = { surname: "", otherNames: "", passportNumber: "", nationality: "", dob: "", expiryDate: "" };

export function TravelersTab({ customerId }: { customerId: number }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyTraveler);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["customer-travelers", customerId],
    queryFn: async () => (await api.customers[":id"].travelers.$get({ param: { id: String(customerId) } })).json(),
  });

  const addTraveler = useMutation({
    mutationFn: async () => {
      const res = await api.customers[":id"].travelers.$post({
        param: { id: String(customerId) },
        json: form,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-travelers", customerId] });
      setForm(emptyTraveler);
      setShowForm(false);
    },
  });

  const deleteTraveler = useMutation({
    mutationFn: async (travelerId: number) => {
      await api.customers[":id"].travelers[":travelerId"].$delete({
        param: { id: String(customerId), travelerId: String(travelerId) },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customer-travelers", customerId] }),
  });

  const list = query.data?.travelers ?? [];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={() => setShowForm((s) => !s)}
          className="flex items-center gap-1.5 text-xs font-medium text-blue-600"
        >
          <Plus size={14} /> Add Traveler
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addTraveler.mutate();
          }}
          className="bg-white border border-gray-200 rounded-2xl p-4 grid grid-cols-3 gap-3"
        >
          <input
            placeholder="Surname *"
            value={form.surname}
            onChange={(e) => setForm({ ...form, surname: e.target.value.toUpperCase() })}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs uppercase"
            required
          />
          <input
            placeholder="Other Names"
            value={form.otherNames}
            onChange={(e) => setForm({ ...form, otherNames: e.target.value.toUpperCase() })}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs uppercase"
          />
          <input
            placeholder="Passport Number"
            value={form.passportNumber}
            onChange={(e) => setForm({ ...form, passportNumber: e.target.value.toUpperCase() })}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs uppercase"
          />
          <input
            placeholder="Nationality"
            value={form.nationality}
            onChange={(e) => setForm({ ...form, nationality: e.target.value })}
            className="border border-gray-200 rounded-lg px-3 py-2 text-xs"
          />
          <label className="block">
            <span className="text-[10px] text-gray-400">Date of Birth</span>
            <input
              type="date"
              value={form.dob}
              onChange={(e) => setForm({ ...form, dob: e.target.value })}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-gray-400">Passport Expiry</span>
            <input
              type="date"
              value={form.expiryDate}
              onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs"
            />
          </label>
          <div className="col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={addTraveler.isPending}
              className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-xs font-medium px-4 py-2 rounded-lg"
            >
              {addTraveler.isPending ? "Saving..." : "Save Traveler"}
            </button>
          </div>
        </form>
      )}

      {query.isLoading ? (
        <div className="p-8 text-sm text-gray-400">Loading...</div>
      ) : list.length === 0 ? (
        <EmptyState icon={PlaneTakeoff} text="No traveler profiles saved for this customer." />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {list.map((t: any) => (
            <div key={t.id} className="bg-white border border-gray-200 rounded-2xl p-4 relative">
              <button
                onClick={() => deleteTraveler.mutate(t.id)}
                className="absolute top-3 right-3 text-gray-300 hover:text-red-600"
              >
                <Trash2 size={14} />
              </button>
              <div className="font-semibold text-sm text-gray-900">
                {t.surname}/{t.otherNames}
              </div>
              <div className="text-xs text-gray-500 mt-2 space-y-1">
                <div>Passport: {t.passportNumber || "-"}</div>
                <div>Nationality: {t.nationality || "-"}</div>
                <div>DOB: {t.dob || "-"}</div>
                <div>Expiry: {t.expiryDate || "-"}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
