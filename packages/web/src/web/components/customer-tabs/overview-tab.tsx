import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtMoney } from "../../lib/format";
import { TrendingUp, Wallet, ShieldCheck, CalendarClock, FileStack } from "lucide-react";
import type { Customer } from "../../types/customer";
import { StartingBalanceCard } from "./starting-balance-card";

export function OverviewTab({ customer }: { customer: Customer }) {
  const summaryQuery = useQuery({
    queryKey: ["customer-summary", customer.id],
    queryFn: async () => (await api.customers[":id"].summary.$get({ param: { id: String(customer.id) } })).json(),
  });

  const s = (summaryQuery.data as any)?.summary;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-6 gap-3">
        <Kpi icon={TrendingUp} label="Total Sales" value={s ? fmtMoney(s.totalSales) : "—"} />
        <Kpi
          icon={Wallet}
          label="Outstanding Balance"
          value={s ? fmtMoney(s.outstandingBalance) : "—"}
          accent={s?.outstandingBalance > 0 ? "text-red-600" : undefined}
        />
        <Kpi
          icon={Wallet}
          label="Unapplied Credit"
          value={s ? fmtMoney(s.unappliedCredit ?? 0) : "—"}
          accent={s?.unappliedCredit > 0 ? "text-blue-600" : undefined}
        />
        <Kpi icon={ShieldCheck} label="Available Credit" value={s ? fmtMoney(s.availableCredit) : "—"} />
        <Kpi
          icon={CalendarClock}
          label="Last Payment"
          value={s?.lastPaymentDate ?? "No payments yet"}
        />
        <Kpi icon={FileStack} label="Open Invoices" value={s ? String(s.openInvoices) : "—"} />
      </div>

      <StartingBalanceCard customer={customer} />

      <div className="bg-white border border-gray-200 rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-gray-900 mb-4">CRM Status Logs</h3>
        <div className="grid grid-cols-2 gap-4">
          <LogRow label="Direct Ticketing Program" value={customer.directTicketingProgram ? "Enabled" : "Not Enrolled"} />
          <LogRow label="Latest Booking Status" value={customer.lastBookingStatus || "No bookings yet"} />
          <LogRow label="Account Priority Rank" value={customer.priorityRank || "Normal"} />
          <LogRow label="Customer Classification" value={customer.classification || "Standard"} />
        </div>
      </div>
    </div>
  );
}

function Kpi({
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
    <div className="bg-white border border-gray-200 rounded-2xl p-4">
      <div className="flex items-center gap-1.5 text-gray-400 mb-2">
        <Icon size={14} />
        <span className="text-[10px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-base font-semibold text-gray-900 ${accent ?? ""}`}>{value}</div>
    </div>
  );
}

function LogRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
      <span className="text-xs text-gray-500">{label}</span>
      <span className="text-xs font-medium text-gray-900">{value}</span>
    </div>
  );
}
