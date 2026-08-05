import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Layout } from "../components/layout";
import { api } from "../lib/api";
import { fmtDateShort, fmtMoney } from "../lib/format";
import { GradientButton } from "../components/ui/info-card";
import { PO_STATUSES } from "../types/po";
import {
  Plus,
  ClipboardList,
  Search,
  X,
  Pencil,
  Trash2,
  FileText,
  Wallet,
  TrendingUp,
  Building2,
  Layers,
  Printer,
} from "lucide-react";

function poStatusColor(status: string) {
  switch (status) {
    case "Issued":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Cancelled":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

function StatCard({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-start justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">{label}</p>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${accent}`}>{icon}</span>
      </div>
      <p className="text-[22px] font-semibold text-gray-900 mt-3 tabular-nums tracking-tight">{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

export default function PurchaseOrdersPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [printCopy, setPrintCopy] = useState<"supplier" | "customer" | "office">("supplier");

  const posQuery = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: async () => (await api["purchase-orders"].$get()).json(),
  });

  const deletePo = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/purchase-orders/${id}`, { method: "DELETE" });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["ledger"] });
    },
  });

  const list: any[] = (posQuery.data as any)?.purchaseOrders ?? [];
  const summary = (posQuery.data as any)?.summary ?? {
    count: 0,
    grandTotal: 0,
    supplierPayable: 0,
    profit: 0,
    outstanding: 0,
    draft: 0,
    issued: 0,
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (status && p.status !== status) return false;
      if (!q) return true;
      return [p.poNumber, p.customerName, p.bookingPnr, p.airlineSelection, p.carrierSupplier, p.invoiceNumber]
        .filter(Boolean)
        .some((v: string) => String(v).toLowerCase().includes(q));
    });
  }, [list, search, status]);

  const filteredTotals = useMemo(
    () => ({
      grand: rows.reduce((s, r) => s + (r.grandTotalCustomer ?? 0), 0),
      outstanding: rows.reduce((s, r) => s + (r.outstandingDebt ?? 0), 0),
      profit: rows.reduce((s, r) => s + (r.profitTotal ?? 0), 0),
    }),
    [rows]
  );

  const openPdf = (id: number) => window.open(`/api/purchase-orders/${id}/pdf?copy=${printCopy}`, "_blank");

  const handleDelete = (p: any) => {
    if (
      confirm(
        `Delete purchase order ${p.poNumber}?\n\nAll ticket items, tax lines, baggage, services, passengers and payment entries linked to this PO will be permanently removed. Linked invoices will be unlinked.`
      )
    ) {
      deletePo.mutate(p.id);
    }
  };

  return (
    <Layout>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
            <ClipboardList size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Purchase Order Register</h1>
            <p className="text-[11px] text-gray-400">
              Supplier procurement, GDS ticket costing and settlement control for every booking file.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5">
            <Printer size={13} className="text-gray-400" />
            <select
              value={printCopy}
              onChange={(e) => setPrintCopy(e.target.value as any)}
              className="bg-transparent text-[11px] font-medium text-gray-600 focus:outline-none"
            >
              <option value="supplier">Supplier Copy</option>
              <option value="customer">Customer Copy</option>
              <option value="office">Office Copy</option>
            </select>
          </div>
          <GradientButton onClick={() => navigate("/purchase-orders/new")} className="!py-2 !text-[13px]">
            <span className="flex items-center gap-1.5">
              <Plus size={14} /> New PO
            </span>
          </GradientButton>
        </div>
      </div>

      <div className="p-8 space-y-6">
        <div className="grid grid-cols-4 gap-4">
          <StatCard
            label="Total Purchase Orders"
            value={String(summary.count)}
            sub={`${summary.draft} draft · ${summary.issued} issued`}
            icon={<Layers size={15} className="text-blue-600" />}
            accent="bg-blue-50"
          />
          <StatCard
            label="Gross Customer Value"
            value={fmtMoney(summary.grandTotal)}
            sub="Billable to clients"
            icon={<Wallet size={15} className="text-violet-600" />}
            accent="bg-violet-50"
          />
          <StatCard
            label="Net Payable to Suppliers"
            value={fmtMoney(summary.supplierPayable)}
            sub="Airline / BSP settlement"
            icon={<Building2 size={15} className="text-amber-600" />}
            accent="bg-amber-50"
          />
          <StatCard
            label="Consolidated Profit"
            value={fmtMoney(summary.profit)}
            sub={`Outstanding ${fmtMoney(summary.outstanding)}`}
            icon={<TrendingUp size={15} className="text-emerald-600" />}
            accent="bg-emerald-50"
          />
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100">
            <div className="relative flex-1 max-w-md">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PO number, client, PNR, airline, invoice…"
                className="w-full border border-gray-200 rounded-lg pl-9 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700 focus:outline-none focus:border-blue-500"
            >
              <option value="">All Statuses</option>
              {PO_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-gray-400 ml-auto tabular-nums">
              {rows.length} of {list.length} records
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-900 text-white">
                  {[
                    "PO Number",
                    "Issue Date",
                    "Client",
                    "Airline",
                    "PNR",
                    "Invoice #",
                    "Grand Total",
                    "Outstanding",
                    "Status",
                    "Actions",
                  ].map((h, i) => (
                    <th
                      key={h}
                      className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.09em] whitespace-nowrap ${
                        ["Grand Total", "Outstanding"].includes(h) ? "text-right" : "text-left"
                      } ${i === 9 ? "sticky right-0 bg-gray-900 text-center" : ""}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-16 text-center">
                      <ClipboardList size={26} className="mx-auto text-gray-300 mb-3" />
                      <p className="text-sm text-gray-500 font-medium">No purchase orders yet</p>
                      <p className="text-[12px] text-gray-400 mt-1">
                        Create your first PO to start costing tickets and posting supplier ledgers.
                      </p>
                    </td>
                  </tr>
                )}
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-blue-50/30 group">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        onClick={() => navigate(`/purchase-orders/${p.id}/edit`)}
                        className="font-mono text-[12px] font-semibold text-blue-700 hover:underline"
                      >
                        {p.poNumber}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 whitespace-nowrap font-mono">
                      {p.issueDate ? fmtDateShort(p.issueDate) : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="text-[13px] text-gray-900 font-medium">{p.customerName || "—"}</p>
                      {p.customerCode && <p className="text-[10px] text-gray-400 font-mono">{p.customerCode}</p>}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 whitespace-nowrap">
                      {p.airlineSelection || p.carrierSupplier || "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 font-mono whitespace-nowrap">
                      {p.bookingPnr || "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-600 font-mono whitespace-nowrap">
                      {p.invoiceNumber || "—"}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-gray-900 font-semibold text-right tabular-nums whitespace-nowrap">
                      {fmtMoney(p.grandTotalCustomer ?? 0)}
                    </td>
                    <td
                      className={`px-4 py-3 text-[12px] font-semibold text-right tabular-nums whitespace-nowrap ${
                        (p.outstandingDebt ?? 0) > 0 ? "text-red-600" : "text-emerald-600"
                      }`}
                    >
                      {fmtMoney(p.outstandingDebt ?? 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-1 rounded-md border ${poStatusColor(
                          p.status
                        )}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 sticky right-0 bg-white group-hover:bg-blue-50/30 border-l border-gray-100">
                      <div className="flex items-center gap-1 justify-center">
                        <button
                          title="Edit purchase order"
                          onClick={() => navigate(`/purchase-orders/${p.id}/edit`)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          title={`Download ${printCopy} copy PDF`}
                          onClick={() => openPdf(p.id)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-violet-600 hover:bg-violet-50"
                        >
                          <FileText size={13} />
                        </button>
                        <button
                          title="Delete purchase order"
                          onClick={() => handleDelete(p)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-200">
                    <td colSpan={6} className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.09em] text-gray-500">
                      Totals — {rows.length} purchase orders · profit {fmtMoney(filteredTotals.profit)}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-semibold text-gray-900 text-right tabular-nums">
                      {fmtMoney(filteredTotals.grand)}
                    </td>
                    <td className="px-4 py-3 text-[12px] font-semibold text-red-600 text-right tabular-nums">
                      {fmtMoney(filteredTotals.outstanding)}
                    </td>
                    <td colSpan={2} className="sticky right-0 bg-gray-50 border-l border-gray-200" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    </Layout>
  );
}
