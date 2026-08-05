import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  Building2,
  Wallet,
  TrendingDown,
  Landmark,
  Pencil,
  Trash2,
  Plane,
  ShieldCheck,
} from "lucide-react";
import { Layout, PageHeader } from "../components/layout";
import { GradientButton } from "../components/ui/info-card";
import { KpiCard, Pill, statusTone, TabBar, CreditBar } from "../components/hub/hub-ui";
import { SupplierForm } from "../components/hub/supplier-form";
import {
  ProfileTab,
  CarrierLedgerTab,
  PurchaseHistoryTab,
  PaymentsTab,
  RefundsTab,
  CreditNotesTab,
  BspTab,
  AttachmentsTab,
  NotesTab,
} from "../components/hub/supplier-tabs";
import { fmtMoney } from "../lib/format";
import { SUPPLIER_TYPES, SUPPLIER_STATUSES, type SupplierInput } from "../types/supplier";

/* eslint-disable @typescript-eslint/no-explicit-any */

const TABS = [
  { key: "profile", label: "Profile" },
  { key: "ledger", label: "Carrier Ledger" },
  { key: "purchases", label: "Purchase History" },
  { key: "payments", label: "Payments" },
  { key: "refunds", label: "Refunds" },
  { key: "credit-notes", label: "Credit Notes" },
  { key: "bsp", label: "BSP Summary" },
  { key: "attachments", label: "Attachments" },
  { key: "notes", label: "Notes" },
];

export default function SuppliersPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState("profile");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  const listQuery = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await fetch("/api/suppliers")).json(),
  });

  const suppliers: any[] = listQuery.data?.suppliers ?? [];
  const summary = listQuery.data?.summary;

  const activeId = selectedId ?? suppliers[0]?.id ?? null;

  const detailQuery = useQuery({
    queryKey: ["supplier", activeId],
    enabled: !!activeId,
    queryFn: async () => (await fetch(`/api/suppliers/${activeId}`)).json(),
  });

  const saveMutation = useMutation({
    mutationFn: async (v: SupplierInput) => {
      const url = editing ? `/api/suppliers/${editing.id}` : "/api/suppliers";
      const res = await fetch(url, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (row) => {
      setFormOpen(false);
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["suppliers"] });
      qc.invalidateQueries({ queryKey: ["supplier", row.id] });
      setSelectedId(row.id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/suppliers/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ["suppliers"] });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (typeFilter && s.supplierType !== typeFilter) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (!q) return true;
      return [s.name, s.supplierCode, s.iataCode, s.contactPerson, s.email]
        .filter(Boolean)
        .some((v: string) => String(v).toLowerCase().includes(q));
    });
  }, [suppliers, search, typeFilter, statusFilter]);

  const detail = detailQuery.data;

  return (
    <Layout>
      <PageHeader
        title="Supplier Hub & Carrier Ledger"
        subtitle="Airlines, hotels, visa and service suppliers — exposure, settlements and BSP position"
        actions={
          <GradientButton
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <span className="flex items-center gap-1.5">
              <Plus size={16} /> New Supplier
            </span>
          </GradientButton>
        }
      />

      <div className="p-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <KpiCard
            label="Total Suppliers"
            value={String(summary?.count ?? 0)}
            sub={`${summary?.active ?? 0} active`}
            icon={<Building2 size={16} />}
          />
          <KpiCard
            label="Aggregate Credit Limit"
            value={fmtMoney(summary?.creditLimit ?? 0)}
            icon={<ShieldCheck size={16} />}
            accent="bg-violet-50 text-violet-600"
          />
          <KpiCard
            label="Total Purchases"
            value={fmtMoney(summary?.purchases ?? 0)}
            sub={`${fmtMoney(summary?.payments ?? 0)} paid`}
            icon={<Wallet size={16} />}
            accent="bg-emerald-50 text-emerald-600"
          />
          <KpiCard
            label="Outstanding Exposure"
            value={fmtMoney(summary?.outstanding ?? 0)}
            icon={<TrendingDown size={16} />}
            accent="bg-red-50 text-red-600"
            valueClass="text-red-600"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-10 gap-6 items-start">
          {/* Directory — 30% */}
          <div className="lg:col-span-3 bg-white border border-gray-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-100 space-y-3">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search supplier, code, IATA…"
                  className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="border border-gray-200 rounded-xl px-2.5 py-2 text-[12px] text-gray-700"
                >
                  <option value="">All Types</option>
                  {SUPPLIER_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="border border-gray-200 rounded-xl px-2.5 py-2 text-[12px] text-gray-700"
                >
                  <option value="">All Status</option>
                  {SUPPLIER_STATUSES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="max-h-[720px] overflow-y-auto divide-y divide-gray-50">
              {filtered.length === 0 && (
                <p className="text-[13px] text-gray-400 text-center py-12">No suppliers found.</p>
              )}
              {filtered.map((s) => {
                const on = s.id === activeId;
                return (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSelectedId(s.id);
                      setTab("profile");
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      on ? "bg-gradient-to-r from-blue-50 to-violet-50" : "hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-gray-900 truncate">{s.name}</p>
                        <p className="text-[11px] text-gray-400 font-mono">
                          {s.supplierCode}
                          {s.iataCode ? ` · ${s.iataCode}` : ""}
                        </p>
                      </div>
                      <Pill label={s.status} tone={statusTone(s.status)} />
                    </div>
                    <div className="flex items-center justify-between mt-2.5">
                      <span className="text-[10px] uppercase tracking-wide text-gray-400">{s.supplierType}</span>
                      <span
                        className={`text-[12px] font-semibold tabular-nums ${s.outstanding > 0 ? "text-red-600" : "text-gray-400"}`}
                      >
                        {fmtMoney(s.outstanding)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Workspace — 70% */}
          <div className="lg:col-span-7 space-y-5">
            {!detail?.supplier ? (
              <div className="bg-white border border-gray-200 rounded-2xl py-24 text-center">
                <Plane size={28} className="mx-auto text-gray-300" />
                <p className="text-[14px] font-medium text-gray-700 mt-3">No supplier selected</p>
                <p className="text-[12px] text-gray-400 mt-1">
                  Create your first supplier to start tracking the carrier ledger.
                </p>
              </div>
            ) : (
              <>
                {/* Header */}
                <div className="bg-white border border-gray-200 rounded-2xl p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-white font-semibold">
                        {detail.supplier.iataCode || detail.supplier.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h2 className="text-[18px] font-semibold text-gray-900 tracking-tight">
                          {detail.supplier.name}
                        </h2>
                        <p className="text-[12px] text-gray-400 mt-0.5">
                          <span className="font-mono">{detail.supplier.supplierCode}</span> · {detail.supplier.supplierType} ·{" "}
                          {detail.supplier.country} · {detail.supplier.currency}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <Pill label={detail.supplier.status} tone={statusTone(detail.supplier.status)} />
                          <Pill label={`${detail.supplier.paymentTerms} · ${detail.supplier.creditDays}D`} tone="blue" />
                          <Pill label={detail.exposure.creditStatus} tone={statusTone(detail.exposure.creditStatus)} />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setEditing(detail.supplier);
                          setFormOpen(true);
                        }}
                        className="flex items-center gap-1.5 border border-gray-200 hover:border-blue-300 hover:text-blue-700 text-gray-600 text-xs font-medium px-3 py-2 rounded-lg"
                      >
                        <Pencil size={14} /> Edit
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Delete ${detail.supplier.name} and all its ledger records?`))
                            deleteMutation.mutate(detail.supplier.id);
                        }}
                        className="flex items-center gap-1.5 border border-gray-200 hover:border-red-300 hover:text-red-600 text-gray-600 text-xs font-medium px-3 py-2 rounded-lg"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4 — Credit limit & exposure */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <KpiCard label="Supplier Credit Limit" value={fmtMoney(detail.exposure.creditLimit)} icon={<Landmark size={16} />} />
                  <KpiCard
                    label="Outstanding Exposure"
                    value={fmtMoney(detail.exposure.outstandingExposure)}
                    valueClass="text-red-600"
                    accent="bg-red-50 text-red-600"
                    icon={<TrendingDown size={16} />}
                  />
                  <KpiCard
                    label="Available Credit"
                    value={fmtMoney(detail.exposure.availableCredit)}
                    valueClass="text-emerald-600"
                    accent="bg-emerald-50 text-emerald-600"
                    icon={<Wallet size={16} />}
                  />
                  <KpiCard
                    label="Credit Utilization"
                    value={`${detail.exposure.creditUtilization.toFixed(1)}%`}
                    sub={<Pill label={detail.exposure.creditStatus} tone={statusTone(detail.exposure.creditStatus)} />}
                    accent="bg-violet-50 text-violet-600"
                    icon={<ShieldCheck size={16} />}
                  />
                </div>

                {/* Dark credit summary panel */}
                <div className="bg-gray-900 rounded-2xl p-6">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-gray-400 uppercase">Credit Used</p>
                    <p className="text-[13px] font-semibold text-white tabular-nums">
                      {detail.exposure.creditUtilization.toFixed(1)}%
                    </p>
                  </div>
                  <CreditBar percent={detail.exposure.creditUtilization} status={detail.exposure.creditStatus} />
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-5 mt-6">
                    {[
                      { l: "Total Purchases", v: fmtMoney(detail.financials.totalPurchases), c: "text-white" },
                      { l: "Total Payments", v: fmtMoney(detail.financials.totalPayments), c: "text-emerald-400" },
                      { l: "Refund Credits", v: fmtMoney(detail.financials.totalRefundCredits), c: "text-blue-300" },
                      { l: "Credit Notes", v: fmtMoney(detail.financials.totalCreditNotes), c: "text-violet-300" },
                      { l: "Outstanding Balance", v: fmtMoney(detail.financials.outstandingBalance), c: "text-amber-400" },
                      {
                        l: "Net Accounts Payable",
                        v: fmtMoney(detail.financials.netAccountsPayable),
                        c: "text-red-400",
                      },
                    ].map((x) => (
                      <div key={x.l}>
                        <p className="text-[9px] font-semibold tracking-[0.1em] text-gray-400 uppercase">{x.l}</p>
                        <p className={`text-[12px] font-semibold font-mono mt-1 whitespace-nowrap ${x.c}`}>{x.v}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] text-gray-500 mt-5 font-mono">
                    Net A/P = Total Purchases − Total Payments − Refund Credits − Credit Notes
                  </p>
                </div>

                {/* Tabs */}
                <div className="bg-white border border-gray-200 rounded-2xl">
                  <TabBar
                    tabs={TABS.map((t) => ({
                      ...t,
                      count:
                        t.key === "purchases"
                          ? detail.purchaseHistory.length
                          : t.key === "payments"
                            ? detail.payments.length
                            : t.key === "refunds"
                              ? detail.refunds.length
                              : t.key === "credit-notes"
                                ? detail.creditNotes.length
                                : t.key === "ledger"
                                  ? detail.carrierLedger.length
                                  : t.key === "attachments"
                                    ? detail.documents.length
                                    : undefined,
                    }))}
                    active={tab}
                    onChange={setTab}
                  />
                  <div className="p-5 bg-[#F7F8FA] rounded-b-2xl">
                    {tab === "profile" && <ProfileTab data={detail} />}
                    {tab === "ledger" && <CarrierLedgerTab data={detail} supplierId={detail.supplier.id} />}
                    {tab === "purchases" && <PurchaseHistoryTab data={detail} />}
                    {tab === "payments" && <PaymentsTab data={detail} supplierId={detail.supplier.id} />}
                    {tab === "refunds" && <RefundsTab data={detail} supplierId={detail.supplier.id} />}
                    {tab === "credit-notes" && <CreditNotesTab data={detail} supplierId={detail.supplier.id} />}
                    {tab === "bsp" && <BspTab data={detail} supplierId={detail.supplier.id} />}
                    {tab === "attachments" && <AttachmentsTab data={detail} supplierId={detail.supplier.id} />}
                    {tab === "notes" && <NotesTab data={detail} supplierId={detail.supplier.id} />}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {formOpen && (
        <SupplierForm
          initial={editing ?? undefined}
          saving={saveMutation.isPending}
          onCancel={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSave={(v) => saveMutation.mutate(v)}
        />
      )}
    </Layout>
  );
}
