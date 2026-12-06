import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { fmtDateShort, fmtMoney, fmtNumber, statusColor } from "../lib/format";
import { groupByDay } from "../lib/day-groups";
import { ChequeDueAlert } from "../components/dashboard/cheque-due-alert";
import {
  FileText,
  ClipboardList,
  Users,
  TrendingUp,
  Plus,
  ShieldAlert,
  AlertTriangle,
  CalendarClock,
  ArrowRight,
} from "lucide-react";

type CreditAlert = {
  id: number;
  name: string;
  customerCode: string | null;
  company: string | null;
  customerType: string;
  creditLimit: number;
  outstandingBalance: number;
  availableCredit: number;
  exceededBy: number;
  utilisation: number;
  overdueAmount: number;
  daysOverdue: number;
  openInvoices: number;
  level: "EXCEEDED" | "AT_LIMIT" | "NEAR_LIMIT" | "OK";
};

const LEVEL_STYLES: Record<string, { badge: string; bar: string; label: string }> = {
  EXCEEDED: { badge: "bg-red-50 text-red-700 border-red-200", bar: "bg-red-500", label: "Limit Exceeded" },
  AT_LIMIT: { badge: "bg-orange-50 text-orange-700 border-orange-200", bar: "bg-orange-500", label: "At Limit" },
  NEAR_LIMIT: { badge: "bg-amber-50 text-amber-700 border-amber-200", bar: "bg-amber-500", label: "Near Limit" },
  OK: { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", bar: "bg-emerald-500", label: "Within Limit" },
};

export default function DashboardPage() {
  const invoicesQuery = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => (await api.invoices.$get()).json(),
  });
  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: async () => (await api.customers.$get()).json(),
  });
  const posQuery = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: async () => (await api["purchase-orders"].$get()).json(),
  });
  const creditQuery = useQuery({
    queryKey: ["credit-alerts"],
    queryFn: async () => {
      const res = await fetch("/api/customers/credit-alerts");
      return res.json() as Promise<{ alerts: CreditAlert[]; summary: any }>;
    },
  });

  const invoiceList = invoicesQuery.data?.invoices ?? [];
  const totalOutstanding = invoiceList.reduce((sum, inv: any) => sum + (inv.balanceDue || 0), 0);
  const totalBilled = invoiceList.reduce((sum, inv: any) => sum + (inv.invoiceTotal || 0), 0);

  const alerts = creditQuery.data?.alerts ?? [];
  const exceeded = alerts.filter((a) => a.level === "EXCEEDED" || a.level === "AT_LIMIT");
  const watchlist = alerts.filter((a) => a.level === "NEAR_LIMIT");
  const credit = creditQuery.data?.summary ?? {
    exceededCount: 0,
    atLimitCount: 0,
    nearLimitCount: 0,
    totalExceededBy: 0,
    totalDue: 0,
    totalOverdue: 0,
    totalNotYetDue: 0,
  };

  // Recent transactions: latest 5 business days of invoicing activity.
  // Take the 5 most recent days for the activity feed, then render them oldest-first.
  const dayGroups = groupByDay(invoiceList as any[], (inv) => inv.issueDate).slice(-5);

  return (
    <Layout>
      <PageHeader
        title="Dashboard"
        subtitle="Credit exposure, dues and day-to-day invoicing activity"
        actions={
          <Link
            to="/invoices/new"
            className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg"
          >
            <Plus size={16} /> New Invoice
          </Link>
        }
      />
      <div className="p-8 space-y-6">
        <div className="grid grid-cols-4 gap-4">
          <StatCard
            icon={FileText}
            label="Total Invoices"
            value={invoicesQuery.isLoading ? "—" : String(invoiceList.length)}
          />
          <StatCard
            icon={TrendingUp}
            label="Total Billed"
            value={invoicesQuery.isLoading ? "—" : fmtMoney(totalBilled)}
          />
          <StatCard
            icon={ClipboardList}
            label="Total Due"
            value={invoicesQuery.isLoading ? "—" : fmtMoney(totalOutstanding)}
            accent="text-red-600"
            footer={`Overdue ${fmtMoney(credit.totalOverdue)}`}
          />
          <StatCard
            icon={ShieldAlert}
            label="Credit Limit Exceeded"
            value={creditQuery.isLoading ? "—" : String(credit.exceededCount + credit.atLimitCount)}
            accent={credit.exceededCount + credit.atLimitCount > 0 ? "text-red-600" : "text-emerald-600"}
            footer={
              credit.totalExceededBy > 0
                ? `Over limit by ${fmtMoney(credit.totalExceededBy)}`
                : `${credit.nearLimitCount} near limit`
            }
          />
        </div>

        {/* Due amount breakdown */}
        <div className="grid grid-cols-3 gap-4">
          <DueTile
            label="Outstanding Due"
            value={fmtMoney(credit.totalDue)}
            tone="text-gray-900"
            barTone="bg-gray-900"
            pct={100}
          />
          <DueTile
            label="Overdue (Past Due Date)"
            value={fmtMoney(credit.totalOverdue)}
            tone="text-red-600"
            barTone="bg-red-500"
            pct={credit.totalDue > 0 ? (credit.totalOverdue / credit.totalDue) * 100 : 0}
          />
          <DueTile
            label="Not Yet Due"
            value={fmtMoney(credit.totalNotYetDue)}
            tone="text-emerald-600"
            barTone="bg-emerald-500"
            pct={credit.totalDue > 0 ? (credit.totalNotYetDue / credit.totalDue) * 100 : 0}
          />
        </div>

        {/* Cheque due date alert */}
        <ChequeDueAlert />

        {/* Credit limit exceeded customers */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center">
                <AlertTriangle size={14} className="text-red-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-gray-900 leading-tight">
                  Credit Limit Exceeded Customers
                </h2>
                <p className="text-[11px] text-gray-400">
                  Accounts over their approved limit, with outstanding due exposure
                </p>
              </div>
            </div>
            <Link to="/customers" className="text-xs text-blue-600 font-medium flex items-center gap-1">
              Client Directory <ArrowRight size={12} />
            </Link>
          </div>

          {creditQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-gray-400">Loading...</div>
          ) : exceeded.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-400 flex flex-col items-center gap-2">
              <ShieldAlert size={24} className="text-emerald-300" />
              No customer has exceeded their credit limit.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50/60">
                  <th className="font-medium px-5 py-2.5">Customer</th>
                  <th className="font-medium px-5 py-2.5">Type</th>
                  <th className="font-medium px-5 py-2.5 text-right">Credit Limit</th>
                  <th className="font-medium px-5 py-2.5 text-right">Outstanding Due</th>
                  <th className="font-medium px-5 py-2.5 text-right">Exceeded By</th>
                  <th className="font-medium px-5 py-2.5 w-[150px]">Utilisation</th>
                  <th className="font-medium px-5 py-2.5 text-right">Overdue</th>
                  <th className="font-medium px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {exceeded.map((a) => {
                  const st = LEVEL_STYLES[a.level];
                  return (
                    <tr key={a.id} className="border-b border-gray-50 hover:bg-red-50/30">
                      <td className="px-5 py-3">
                        <Link to="/customers" className="font-medium text-gray-900">
                          {a.name}
                        </Link>
                        <div className="text-[10px] text-gray-400">
                          {a.customerCode ?? "—"}
                          {a.company ? ` · ${a.company}` : ""}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-gray-500 text-xs">{a.customerType}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-600">
                        {fmtNumber(a.creditLimit)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums font-medium text-gray-900">
                        {fmtNumber(a.outstandingBalance)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold text-red-600">
                        {a.exceededBy > 0 ? fmtNumber(a.exceededBy) : "—"}
                      </td>
                      <td className="px-5 py-3">
                        <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${st.bar}`}
                            style={{ width: `${Math.min(100, a.utilisation)}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-gray-400">{a.utilisation.toFixed(1)}% used</span>
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-700">
                        {a.overdueAmount > 0 ? (
                          <>
                            {fmtNumber(a.overdueAmount)}
                            <div className="text-[10px] text-red-500">{a.daysOverdue}d overdue</div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${st.badge}`}>
                          {st.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {watchlist.length > 0 && (
            <div className="px-5 py-3 border-t border-gray-100 bg-amber-50/40">
              <div className="text-[10px] font-semibold text-amber-700 uppercase tracking-wide mb-2">
                Watchlist — 80%+ of limit used
              </div>
              <div className="flex flex-wrap gap-2">
                {watchlist.map((a) => (
                  <span
                    key={a.id}
                    className="text-[11px] bg-white border border-amber-200 rounded-lg px-2.5 py-1 text-gray-700"
                  >
                    {a.name} · <span className="tabular-nums">{a.utilisation.toFixed(0)}%</span> ·{" "}
                    <span className="tabular-nums text-gray-500">{fmtNumber(a.outstandingBalance)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Recent transactions */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center">
                <CalendarClock size={14} className="text-blue-600" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-gray-900 leading-tight">Recent Transactions</h2>
                <p className="text-[11px] text-gray-400">Invoices grouped by issue date with daily totals</p>
              </div>
            </div>
            <Link to="/invoices" className="text-xs text-blue-600 font-medium flex items-center gap-1">
              View all <ArrowRight size={12} />
            </Link>
          </div>

          {invoicesQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-gray-400">Loading...</div>
          ) : dayGroups.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-400">
              No invoices yet. Create your first invoice to get started.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50/60">
                  <th className="font-medium px-5 py-2.5">Invoice</th>
                  <th className="font-medium px-5 py-2.5">Customer</th>
                  <th className="font-medium px-5 py-2.5">Due Date</th>
                  <th className="font-medium px-5 py-2.5 text-right">Total</th>
                  <th className="font-medium px-5 py-2.5 text-right">Balance Due</th>
                  <th className="font-medium px-5 py-2.5">Status</th>
                </tr>
              </thead>
              {dayGroups.map((group) => {
                const dayTotal = group.rows.reduce((s, r: any) => s + (r.invoiceTotal || 0), 0);
                const dayDue = group.rows.reduce((s, r: any) => s + (r.balanceDue || 0), 0);
                return (
                  <tbody key={group.key}>
                    <tr className="bg-gray-900/[0.04] border-y border-gray-200">
                      <td colSpan={3} className="px-5 py-2">
                        <span className="text-[11px] font-semibold text-gray-900 tracking-wide">
                          {fmtDateShort(group.key)}
                        </span>
                        <span className="text-[10px] text-gray-400 ml-2">
                          {group.rows.length} invoice{group.rows.length > 1 ? "s" : ""}
                        </span>
                      </td>
                      <td className="px-5 py-2 text-right text-[11px] font-semibold text-gray-900 tabular-nums">
                        {fmtNumber(dayTotal)}
                      </td>
                      <td className="px-5 py-2 text-right text-[11px] font-semibold text-red-600 tabular-nums">
                        {fmtNumber(dayDue)}
                      </td>
                      <td className="px-5 py-2 text-[10px] text-gray-400">Day total</td>
                    </tr>
                    {group.rows.map((inv: any) => (
                      <tr key={inv.id} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="px-5 py-2.5">
                          <Link to={`/invoices/${inv.id}`} className="font-medium text-gray-900">
                            {inv.invoiceNumber}
                          </Link>
                        </td>
                        <td className="px-5 py-2.5 text-gray-600">{inv.customerName}</td>
                        <td className="px-5 py-2.5 text-gray-600">{fmtDateShort(inv.dueDate)}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums text-gray-900">
                          {fmtNumber(inv.invoiceTotal)}
                        </td>
                        <td className="px-5 py-2.5 text-right tabular-nums text-gray-900">
                          {fmtNumber(inv.balanceDue)}
                        </td>
                        <td className="px-5 py-2.5">
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusColor(
                              inv.status
                            )}`}
                          >
                            {inv.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
            </table>
          )}
        </div>

        <div className="text-xs text-gray-400">
          Purchase Orders: {posQuery.data?.purchaseOrders.length ?? 0} total
        </div>
      </div>
    </Layout>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  accent,
  footer,
}: {
  icon: any;
  label: string;
  value: string;
  accent?: string;
  footer?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <div className="flex items-center gap-2 text-gray-400 mb-3">
        <Icon size={16} />
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-2xl font-semibold text-gray-900 ${accent ?? ""}`}>{value}</div>
      {footer && <div className="text-[11px] text-gray-400 mt-1.5">{footer}</div>}
    </div>
  );
}

function DueTile({
  label,
  value,
  tone,
  barTone,
  pct,
}: {
  label: string;
  value: string;
  tone: string;
  barTone: string;
  pct: number;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-2">{label}</div>
      <div className={`text-lg font-semibold ${tone}`}>{value}</div>
      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mt-3">
        <div className={`h-full rounded-full ${barTone}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="text-[10px] text-gray-400 mt-1.5">{pct.toFixed(1)}% of total due</div>
    </div>
  );
}
