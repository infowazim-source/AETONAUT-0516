import { useState } from "react";
import { X, Save } from "lucide-react";
import { Field, TextInput, SelectInput, GhostButton } from "../po/po-fields";
import { GradientButton } from "../ui/info-card";
import {
  AGENT_TYPES,
  AGENT_STATUSES,
  CURRENCIES,
  COUNTRIES,
  emptyAgent,
  type AgentInput,
} from "../../types/supplier";

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border border-gray-200 rounded-2xl p-5">
      <h3 className="text-[13px] font-semibold text-gray-900 mb-4">{title}</h3>
      {children}
    </section>
  );
}

export function AgentForm({
  initial,
  saving,
  onCancel,
  onSave,
}: {
  initial?: Partial<AgentInput> & { agentCode?: string | null };
  saving?: boolean;
  onCancel: () => void;
  onSave: (v: AgentInput) => void;
}) {
  const [form, setForm] = useState<AgentInput>({ ...emptyAgent(), ...(initial ?? {}) } as AgentInput);
  const set = <K extends keyof AgentInput>(k: K, v: AgentInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/40 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-6">
      <div className="bg-white rounded-3xl w-full max-w-5xl my-4 border border-gray-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white rounded-t-3xl z-10">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-900">{initial?.name ? "Edit Agent" : "New Agent"}</h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Agent Code {initial?.agentCode ?? "auto generated on save"}
            </p>
          </div>
          <button onClick={onCancel} className="text-gray-400 hover:text-gray-900 p-1">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <FormSection title="Agent Information">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Agent Name">
                <TextInput value={form.name} onChange={(v) => set("name", v)} />
              </Field>
              <Field label="Agent Code (Auto)">
                <TextInput value={initial?.agentCode ?? "Auto"} onChange={() => {}} disabled />
              </Field>
              <Field label="Company">
                <TextInput value={form.company} onChange={(v) => set("company", v)} />
              </Field>
              <Field label="Agent Type">
                <SelectInput value={form.agentType} onChange={(v) => set("agentType", v)} options={AGENT_TYPES} />
              </Field>
              <Field label="Branch">
                <TextInput value={form.branch} onChange={(v) => set("branch", v)} />
              </Field>
              <Field label="Country">
                <SelectInput value={form.country} onChange={(v) => set("country", v)} options={COUNTRIES} />
              </Field>
              <Field label="Currency">
                <SelectInput value={form.currency} onChange={(v) => set("currency", v)} options={CURRENCIES} />
              </Field>
              <Field label="Sales Executive">
                <TextInput value={form.salesExecutive} onChange={(v) => set("salesExecutive", v)} />
              </Field>
              <Field label="Status">
                <SelectInput value={form.status} onChange={(v) => set("status", v)} options={AGENT_STATUSES} />
              </Field>
            </div>
          </FormSection>

          <FormSection title="Contact Information">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Contact Person">
                <TextInput value={form.contactPerson} onChange={(v) => set("contactPerson", v)} />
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
              <Field label="Address" className="md:col-span-2">
                <TextInput value={form.address} onChange={(v) => set("address", v)} />
              </Field>
            </div>
          </FormSection>

          <FormSection title="Remarks">
            <textarea
              value={form.remarks}
              onChange={(e) => set("remarks", e.target.value)}
              rows={3}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </FormSection>
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100 sticky bottom-0 bg-white rounded-b-3xl">
          <GhostButton onClick={onCancel} className="py-2.5 px-4">
            Cancel
          </GhostButton>
          <GradientButton onClick={() => onSave(form)} disabled={saving || !form.name.trim()}>
            <span className="flex items-center gap-1.5">
              <Save size={15} /> {saving ? "Saving…" : "Save Agent"}
            </span>
          </GradientButton>
        </div>
      </div>
    </div>
  );
}
