import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layout } from "../components/layout";
import { api } from "../lib/api";
import { fmtMoney } from "../lib/format";
import { CustomerCard } from "../components/customer-card";
import { RegistryTable } from "../components/registry-table";
import { CreditSummaryPanel } from "../components/credit-summary-panel";
import { OverviewTab } from "../components/customer-tabs/overview-tab";
import { InvoicesTab } from "../components/customer-tabs/invoices-tab";
import { PurchaseOrdersTab } from "../components/customer-tabs/pos-tab";
import { LedgerTab } from "../components/customer-tabs/ledger-tab";
import { TravelersTab } from "../components/customer-tabs/travelers-tab";
import { DocumentsTab } from "../components/customer-tabs/documents-tab";
import { NotesTab } from "../components/customer-tabs/notes-tab";
import { StatementTab } from "../components/customer-tabs/statement-tab";
import { InfoCard, InfoRow, GradientButton } from "../components/ui/info-card";
import { ToggleSwitch } from "../components/ui/toggle-switch";
import { ProgressBar } from "../components/ui/progress-bar";
import {
  CUSTOMER_TYPES,
  CUSTOMER_STATUSES,
  CLASSIFICATIONS,
  PRIORITY_RANKS,
  type Customer,
} from "../types/customer";
import {
  Search,
  Plus,
  Users,
  Pencil,
  ShieldPlus,
  Trash2,
  Mail,
  Phone,
  MapPin,
  Wallet,
  CircleDollarSign,
  ShieldCheck,
  X,
} from "lucide-react";

const TABS = ["Overview", "Invoices", "Purchase Orders", "Ledger", "Statement", "Travelers", "Documents", "Notes"] as const;
type Tab = (typeof TABS)[number];

const emptyForm = {
  name: "",
  company: "",
  address: "",
  phone: "",
  email: "",
  customerType: "Individual",
  status: "Active",
  creditLimit: "0",
  classification: "Standard",
  priorityRank: "Normal",
};

export default function CustomersPage() {
  const [view, setView] = useState<"registry" | "hub">("registry");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("Overview");
  const [showAddForm, setShowAddForm] = useState(false);
  const [addForm, setAddForm] = useState(emptyForm);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState(emptyForm);
  const [adjustLimitMode, setAdjustLimitMode] = useState(false);
  const [newLimit, setNewLimit] = useState("");

  const queryClient = useQueryClient();

  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: async () => (await api.customers.$get()).json(),
  });

  const list: Customer[] = (customersQuery.data?.customers as any) ?? [];
  const filtered = useMemo(
    () =>
      list.filter((c) =>
        `${c.name} ${c.company ?? ""} ${c.customerCode ?? ""}`.toLowerCase().includes(search.toLowerCase())
      ),
    [list, search]
  );

  const selected = list.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  const createCustomer = useMutation({
    mutationFn: async () => {
      const res = await api.customers.$post({
        json: { ...addForm, creditLimit: Number(addForm.creditLimit || 0) },
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      setShowAddForm(false);
      setAddForm(emptyForm);
      setSelectedId(data.customer.id);
      setActiveTab("Overview");
      setEditMode(false);
      setView("hub");
    },
  });

  const updateCustomer = useMutation({
    mutationFn: async () => {
      if (!selected) return;
      const res = await api.customers[":id"].$put({
        param: { id: String(selected.id) },
        json: { ...editForm, creditLimit: Number(editForm.creditLimit || 0) },
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      setEditMode(false);
    },
  });

  const adjustLimit = useMutation({
    mutationFn: async () => {
      if (!selected) return;
      const res = await api.customers[":id"]["credit-limit"].$patch({
        param: { id: String(selected.id) },
        json: { creditLimit: Number(newLimit || 0) },
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      setAdjustLimitMode(false);
    },
  });

  const toggleDirectTicketing = useMutation({
    mutationFn: async (value: boolean) => {
      if (!selected) return;
      const res = await api.customers[":id"].$put({
        param: { id: String(selected.id) },
        json: {
          name: selected.name,
          company: selected.company,
          address: selected.address,
          phone: selected.phone,
          email: selected.email,
          customerType: selected.customerType,
          status: selected.status,
          creditLimit: selected.creditLimit,
          classification: selected.classification,
          priorityRank: selected.priorityRank,
          directTicketingProgram: value,
        },
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customers"] }),
  });

  const deleteCustomer = useMutation({
    mutationFn: async (id: number) => {
      await api.customers[":id"].$delete({ param: { id: String(id) } });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      setSelectedId(null);
    },
  });

  const startEdit = (customer?: Customer) => {
    const c = customer ?? selected;
    if (!c) return;
    setSelectedId(c.id);
    setEditForm({
      name: c.name,
      company: c.company ?? "",
      address: c.address ?? "",
      phone: c.phone ?? "",
      email: c.email ?? "",
      customerType: c.customerType,
      status: c.status,
      creditLimit: String(c.creditLimit),
      classification: c.classification ?? "Standard",
      priorityRank: c.priorityRank ?? "Normal",
    });
    setEditMode(true);
  };

  const openInHub = (id: number, tab: Tab = "Overview", edit = false) => {
    setSelectedId(id);
    setAdjustLimitMode(false);
    setActiveTab(tab);
    setView("hub");
    if (edit) startEdit(list.find((c) => c.id === id));
    else setEditMode(false);
  };

  return (
    <Layout>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8 sticky top-0 z-10">
        <div>
          <h1 className="text-lg font-semibold text-gray-900 tracking-tight">CONTACT REGISTRY &amp; CLIENT HUB</h1>
          <p className="text-[11px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> ALL PROFILES IN SYNC
          </p>
        </div>
        <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
          {(["registry", "hub"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                view === v
                  ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {v === "registry" ? "Registry Table" : "Client Hub"}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowAddForm((s) => !s)}
          className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
        >
          {showAddForm ? <X size={16} /> : <Plus size={16} />}
          {showAddForm ? "Cancel" : "Add Client"}
        </button>
        </div>
      </div>

      {showAddForm && (
        <div className="p-8 pb-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createCustomer.mutate();
            }}
            className="bg-white border border-gray-200 rounded-2xl p-5 grid grid-cols-4 gap-4"
          >
            <TextField label="Full Name *" value={addForm.name} onChange={(v) => setAddForm({ ...addForm, name: v })} required />
            <TextField label="Company" value={addForm.company} onChange={(v) => setAddForm({ ...addForm, company: v })} />
            <SelectField label="Customer Type" value={addForm.customerType} options={CUSTOMER_TYPES} onChange={(v) => setAddForm({ ...addForm, customerType: v })} />
            <NumberField label="Credit Limit (LKR)" value={addForm.creditLimit} onChange={(v) => setAddForm({ ...addForm, creditLimit: v })} />
            <TextField label="Phone" value={addForm.phone} onChange={(v) => setAddForm({ ...addForm, phone: v })} />
            <TextField label="Email" value={addForm.email} onChange={(v) => setAddForm({ ...addForm, email: v })} />
            <SelectField label="Status" value={addForm.status} options={CUSTOMER_STATUSES} onChange={(v) => setAddForm({ ...addForm, status: v })} />
            <SelectField label="Classification" value={addForm.classification} options={CLASSIFICATIONS} onChange={(v) => setAddForm({ ...addForm, classification: v })} />
            <div className="col-span-4">
              <TextField label="Address" value={addForm.address} onChange={(v) => setAddForm({ ...addForm, address: v })} />
            </div>
            <div className="col-span-4 flex justify-end">
              <button
                type="submit"
                disabled={createCustomer.isPending}
                className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
              >
                {createCustomer.isPending ? "Saving..." : "Create Client"}
              </button>
            </div>
          </form>
        </div>
      )}

      {view === "registry" ? (
        <div className="p-8">
          <RegistryTable
            customers={list}
            loading={customersQuery.isLoading}
            onOpenProfile={(id) => openInHub(id, "Overview")}
            onOpenStatement={(id) => openInHub(id, "Statement")}
            onEdit={(id) => openInHub(id, "Overview", true)}
            onDelete={(id) => {
              const c = list.find((x) => x.id === id);
              if (confirm(`Delete ${c?.name ?? "this contact"} permanently? This cannot be undone.`))
                deleteCustomer.mutate(id);
            }}
          />
        </div>
      ) : (
      <div className="flex gap-6 p-8 items-start">
        {/* Left: Client Directory (30%) */}
        <div className="w-[30%] shrink-0 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900">CLIENT DIRECTORY</h2>
            <span className="text-[11px] text-gray-400">{filtered.length} profiles</span>
          </div>
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clients..."
              className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="space-y-3 max-h-[calc(100vh-260px)] overflow-y-auto pr-1">
            {customersQuery.isLoading ? (
              <div className="text-sm text-gray-400 p-4">Loading...</div>
            ) : filtered.length === 0 ? (
              <div className="text-sm text-gray-400 p-6 text-center bg-white border border-gray-200 rounded-2xl flex flex-col items-center gap-2">
                <Users size={22} className="text-gray-300" />
                No clients found.
              </div>
            ) : (
              filtered.map((c) => (
                <CustomerCard
                  key={c.id}
                  customer={c}
                  active={selected?.id === c.id}
                  onClick={() => {
                    setSelectedId(c.id);
                    setEditMode(false);
                    setAdjustLimitMode(false);
                    setActiveTab("Overview");
                  }}
                  onStatement={() => {
                    setSelectedId(c.id);
                    setEditMode(false);
                    setAdjustLimitMode(false);
                    setActiveTab("Statement");
                  }}
                />
              ))
            )}
          </div>
        </div>

        {/* Right: Customer Profile Workspace (70%) */}
        <div className="flex-1 min-w-0 space-y-5">
          {!selected ? (
            <div className="bg-white border border-gray-200 rounded-2xl p-16 flex flex-col items-center gap-3 text-sm text-gray-400">
              <Users size={30} className="text-gray-300" />
              Select a client from the directory to view their profile.
            </div>
          ) : (
            <>
              {/* Profile header */}
              <div className="bg-white border border-gray-200 rounded-2xl p-6">
                {editMode ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateCustomer.mutate();
                    }}
                    className="grid grid-cols-4 gap-4"
                  >
                    <TextField label="Full Name *" value={editForm.name} onChange={(v) => setEditForm({ ...editForm, name: v })} required />
                    <TextField label="Company" value={editForm.company} onChange={(v) => setEditForm({ ...editForm, company: v })} />
                    <SelectField label="Customer Type" value={editForm.customerType} options={CUSTOMER_TYPES} onChange={(v) => setEditForm({ ...editForm, customerType: v })} />
                    <SelectField label="Status" value={editForm.status} options={CUSTOMER_STATUSES} onChange={(v) => setEditForm({ ...editForm, status: v })} />
                    <TextField label="Phone" value={editForm.phone} onChange={(v) => setEditForm({ ...editForm, phone: v })} />
                    <TextField label="Email" value={editForm.email} onChange={(v) => setEditForm({ ...editForm, email: v })} />
                    <SelectField label="Classification" value={editForm.classification} options={CLASSIFICATIONS} onChange={(v) => setEditForm({ ...editForm, classification: v })} />
                    <SelectField label="Priority Rank" value={editForm.priorityRank} options={PRIORITY_RANKS} onChange={(v) => setEditForm({ ...editForm, priorityRank: v })} />
                    <div className="col-span-4">
                      <TextField label="Address" value={editForm.address} onChange={(v) => setEditForm({ ...editForm, address: v })} />
                    </div>
                    <div className="col-span-4 flex justify-end gap-2">
                      <button type="button" onClick={() => setEditMode(false)} className="text-sm font-medium text-gray-500 px-4 py-2">
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={updateCustomer.isPending}
                        className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
                      >
                        {updateCustomer.isPending ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                          {selected.customerType} Account
                        </span>
                        {selected.company && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                            Co: {selected.company}
                          </span>
                        )}
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Status: {selected.status}
                        </span>
                      </div>
                      <h2 className="text-xl font-semibold text-gray-900">{selected.name}</h2>
                      <div className="flex items-center gap-5 mt-3 text-xs text-gray-500">
                        <span className="flex items-center gap-1.5">
                          <Mail size={13} /> {selected.email || "—"}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Phone size={13} /> {selected.phone || "—"}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <MapPin size={13} /> {selected.address || "—"}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => startEdit()}
                        className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-medium px-3 py-2 rounded-lg"
                      >
                        <Pencil size={13} /> Edit Profile
                      </button>
                      <button
                        onClick={() => {
                          setNewLimit(String(selected.creditLimit));
                          setAdjustLimitMode((s) => !s);
                        }}
                        className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-medium px-3 py-2 rounded-lg"
                      >
                        <ShieldPlus size={13} /> Adjust Limit
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Delete ${selected.name}? This cannot be undone.`)) deleteCustomer.mutate(selected.id);
                        }}
                        className="flex items-center gap-1.5 border border-red-200 hover:bg-red-50 text-red-600 text-xs font-medium px-3 py-2 rounded-lg"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </div>
                )}

                {adjustLimitMode && !editMode && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      adjustLimit.mutate();
                    }}
                    className="mt-4 pt-4 border-t border-gray-100 flex items-end gap-3"
                  >
                    <NumberField label="New Credit Limit (LKR)" value={newLimit} onChange={setNewLimit} />
                    <button
                      type="submit"
                      disabled={adjustLimit.isPending}
                      className="bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 rounded-lg"
                    >
                      {adjustLimit.isPending ? "Updating..." : "Update Limit"}
                    </button>
                    <button type="button" onClick={() => setAdjustLimitMode(false)} className="text-sm font-medium text-gray-500 px-2 py-2.5">
                      Cancel
                    </button>
                  </form>
                )}
              </div>

              {/* Account Information */}
              <InfoCard title="Account Information">
                <InfoRow label="Account Type" value={`${selected.customerType} Account`} />
                <InfoRow label="Classification" value={selected.classification ?? "Standard"} />
                <InfoRow label="Priority Rank" value={selected.priorityRank ?? "Normal"} />
                <InfoRow
                  label="Status"
                  value={
                    <span className="flex items-center gap-1.5 justify-end">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          selected.status === "Active"
                            ? "bg-emerald-500"
                            : selected.status === "Hold"
                            ? "bg-amber-500"
                            : "bg-red-500"
                        }`}
                      />
                      {selected.status}
                    </span>
                  }
                />
                <div className="py-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-gray-900">Credit Limit</span>
                    <span className="text-sm text-gray-400">{fmtMoney(selected.creditLimit)}</span>
                  </div>
                  <ProgressBar
                    percent={
                      selected.creditLimit > 0
                        ? ((selected.outstandingBalance ?? 0) / selected.creditLimit) * 100
                        : 0
                    }
                  />
                  <div className="text-xs text-gray-400 mt-1.5">
                    {fmtMoney(selected.outstandingBalance ?? 0)} utilized against ceiling.
                  </div>
                </div>
                <div className="py-3">
                  <ToggleSwitch
                    label="Direct Ticketing Program"
                    checked={selected.directTicketingProgram}
                    onChange={(v) => toggleDirectTicketing.mutate(v)}
                  />
                </div>
                <div className="pt-4">
                  <GradientButton onClick={() => startEdit()} className="w-full">
                    Manage Account
                  </GradientButton>
                </div>
              </InfoCard>

              {/* Financial summary cards */}
              <div className="grid grid-cols-3 gap-4">
                <FinCard icon={CircleDollarSign} label="Credit Limit" value={fmtMoney(selected.creditLimit)} />
                <FinCard
                  icon={Wallet}
                  label="Outstanding Debt"
                  value={fmtMoney(selected.outstandingBalance ?? 0)}
                  accent={(selected.outstandingBalance ?? 0) > 0 ? "text-red-600" : undefined}
                />
                <FinCard
                  icon={ShieldCheck}
                  label="Available Booking Credit"
                  value={fmtMoney(selected.availableCredit ?? selected.creditLimit)}
                  accent="text-emerald-600"
                />
              </div>

              {/* Credit summary dark panel */}
              <CreditSummaryPanel
                customerId={selected.id}
                customerCode={selected.customerCode}
                creditLimit={selected.creditLimit}
                outstandingDebt={selected.outstandingBalance ?? 0}
                availableCredit={selected.availableCredit ?? selected.creditLimit}
                status={selected.status}
              />

              {/* Tabs */}
              <div>
                <div className="flex items-center gap-1 border-b border-gray-200 mb-5 overflow-x-auto">
                  {TABS.map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${
                        activeTab === tab
                          ? "border-blue-600 text-blue-600"
                          : "border-transparent text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>

                {activeTab === "Overview" && <OverviewTab customer={selected} />}
                {activeTab === "Invoices" && <InvoicesTab customerId={selected.id} />}
                {activeTab === "Purchase Orders" && <PurchaseOrdersTab customerId={selected.id} />}
                {activeTab === "Ledger" && <LedgerTab customerId={selected.id} />}
                {activeTab === "Travelers" && <TravelersTab customerId={selected.id} />}
                {activeTab === "Documents" && <DocumentsTab customerId={selected.id} />}
                {activeTab === "Statement" && <StatementTab customerId={selected.id} />}
                {activeTab === "Notes" && <NotesTab customerId={selected.id} />}
              </div>
            </>
          )}
        </div>
      </div>
      )}
    </Layout>
  );
}

function FinCard({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: any;
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-center gap-2 text-gray-400 mb-2.5">
        <Icon size={16} />
        <span className="text-[11px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-xl font-semibold text-gray-900 ${accent ?? ""}`}>{value}</div>
    </div>
  );
}

function TextField({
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

function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-500 mb-1 block">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[] | string[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-500 mb-1 block">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}
