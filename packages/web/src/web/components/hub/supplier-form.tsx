import { useState } from "react";
import { X, Save } from "lucide-react";
import { Field, TextInput, NumberInput, SelectInput, GhostButton } from "../po/po-fields";
import { GradientButton } from "../ui/info-card";
import {
  SUPPLIER_TYPES,
  SUPPLIER_STATUSES,
  PAYMENT_TERMS,
  SUPPLIER_PAYMENT_METHODS,
  CURRENCIES,
  COUNTRIES,
  type SupplierInput,
  emptySupplier,
} from "../../types/supplier";

function FormSection({ index, title, children }: { index: string; title: string; children: React.ReactNode }) {
  return (
    <section className="border border-gray-200 rounded-2xl p-5">
      <h3 className="text-[13px] font-semibold text-gray-900 mb-4">
        {index}. {title}
      </h3>
      {children}
    </section>
  );
}

export function SupplierForm({
  initial,
  saving,
  onCancel,
  onSave,
}: {
  initial?: Partial<SupplierInput> & { supplierCode?: string | null };
  saving?: boolean;
  onCancel: () => void;
  onSave: (v: SupplierInput) => void;
}) {
  const [form, setForm] = useState<SupplierInput>({ ...emptySupplier(), ...(initial ?? {}) } as SupplierInput);
  const set = <K extends keyof SupplierInput>(k: K, v: SupplierInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/40 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-6">
      <div className="bg-white rounded-3xl w-full max-w-5xl my-4 border border-gray-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white rounded-t-3xl z-10">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-900">
              {initial?.name ? "Edit Supplier" : "New Supplier"}
            </h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Supplier Code {initial?.supplierCode ?? "auto generated on save"}
            </p>
          </div>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-900 p-1">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <FormSection index="1" title="Basic Information">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Supplier Name" className="md:col-span-2">
                <TextInput value={form.name} onChange={(v) => set("name", v)} placeholder="Sri Lankan Airlines" />
              </Field>
              <Field label="Supplier Code (Auto Generated)">
                <TextInput value={initial?.supplierCode ?? "Auto"} onChange={() => {}} disabled />
              </Field>
              <Field label="Supplier Type">
                <SelectInput value={form.supplierType} onChange={(v) => set("supplierType", v)} options={SUPPLIER_TYPES} />
              </Field>
              <Field label="IATA / Airline Code">
                <TextInput value={form.iataCode} onChange={(v) => set("iataCode", v)} upper mono placeholder="UL" />
              </Field>
              <Field label="Country">
                <SelectInput value={form.country} onChange={(v) => set("country", v)} options={COUNTRIES} />
              </Field>
              <Field label="Currency">
                <SelectInput value={form.currency} onChange={(v) => set("currency", v)} options={CURRENCIES} />
              </Field>
              <Field label="Payment Terms">
                <SelectInput value={form.paymentTerms} onChange={(v) => set("paymentTerms", v)} options={PAYMENT_TERMS} />
              </Field>
              <Field label="Credit Days">
                <NumberInput value={form.creditDays} onChange={(v) => set("creditDays", Number(v) || 0)} align="left" />
              </Field>
              <Field label="Status">
                <SelectInput value={form.status} onChange={(v) => set("status", v)} options={SUPPLIER_STATUSES} />
              </Field>
              <Field label="Supplier Credit Limit (LKR)">
                <NumberInput value={form.creditLimit} onChange={(v) => set("creditLimit", Number(v) || 0)} />
              </Field>
            </div>
          </FormSection>

          <FormSection index="2" title="Contact Information">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Contact Person">
                <TextInput value={form.contactPerson} onChange={(v) => set("contactPerson", v)} />
              </Field>
              <Field label="Department">
                <TextInput value={form.department} onChange={(v) => set("department", v)} />
              </Field>
              <Field label="Mobile">
                <TextInput value={form.mobile} onChange={(v) => set("mobile", v)} />
              </Field>
              <Field label="Office Number">
                <TextInput value={form.officeNumber} onChange={(v) => set("officeNumber", v)} />
              </Field>
              <Field label="Email">
                <TextInput value={form.email} onChange={(v) => set("email", v)} />
              </Field>
              <Field label="Website">
                <TextInput value={form.website} onChange={(v) => set("website", v)} />
              </Field>
              <Field label="Emergency Contact">
                <TextInput value={form.emergencyContact} onChange={(v) => set("emergencyContact", v)} />
              </Field>
              <Field label="Address" className="md:col-span-2">
                <TextInput value={form.address} onChange={(v) => set("address", v)} />
              </Field>
            </div>
          </FormSection>

          <FormSection index="3" title="Banking Information">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Bank">
                <TextInput value={form.bankName} onChange={(v) => set("bankName", v)} />
              </Field>
              <Field label="Account Name">
                <TextInput value={form.accountName} onChange={(v) => set("accountName", v)} />
              </Field>
              <Field label="Account Number">
                <TextInput value={form.accountNumber} onChange={(v) => set("accountNumber", v)} mono />
              </Field>
              <Field label="Branch">
                <TextInput value={form.branch} onChange={(v) => set("branch", v)} />
              </Field>
              <Field label="SWIFT">
                <TextInput value={form.swift} onChange={(v) => set("swift", v)} upper mono />
              </Field>
              <Field label="IBAN">
                <TextInput value={form.iban} onChange={(v) => set("iban", v)} upper mono />
              </Field>
              <Field label="Currency">
                <SelectInput value={form.bankCurrency} onChange={(v) => set("bankCurrency", v)} options={CURRENCIES} />
              </Field>
              <Field label="Payment Method">
                <SelectInput
                  value={form.paymentMethod}
                  onChange={(v) => set("paymentMethod", v)}
                  options={SUPPLIER_PAYMENT_METHODS}
                />
              </Field>
            </div>
          </FormSection>

          <FormSection index="13" title="Notes">
            <Field label="Internal Remarks">
              <textarea
                value={form.internalRemarks}
                onChange={(e) => set("internalRemarks", e.target.value)}
                rows={3}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </Field>
          </FormSection>
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100 sticky bottom-0 bg-white rounded-b-3xl">
          <GhostButton onClick={onCancel} className="py-2.5 px-4">
            Cancel
          </GhostButton>
          <GradientButton onClick={() => onSave(form)} disabled={saving || !form.name.trim()}>
            <span className="flex items-center gap-1.5">
              <Save size={15} /> {saving ? "Saving…" : "Save Supplier"}
            </span>
          </GradientButton>
        </div>
      </div>
    </div>
  );
}
