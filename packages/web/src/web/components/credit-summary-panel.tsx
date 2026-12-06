import { fmtMoney } from "../lib/format";
import { RefreshCw } from "lucide-react";

export function CreditSummaryPanel({
  customerId,
  customerCode,
  creditLimit,
  outstandingDebt,
  availableCredit,
  unappliedCredit = 0,
  status,
  startingBalance = 0,
  balanceType = "Debit",
}: {
  customerId: number;
  customerCode: string | null;
  creditLimit: number;
  outstandingDebt: number;
  availableCredit: number;
  unappliedCredit?: number;
  status: string;
  startingBalance?: number;
  balanceType?: string;
}) {
  return (
    <div className="rounded-2xl p-6 bg-gradient-to-br from-[#0B1220] via-[#111827] to-[#1E1B4B] text-white relative overflow-hidden">
      <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl -mr-20 -mt-20" />
      <div className="absolute bottom-0 left-0 w-48 h-48 bg-violet-500/10 rounded-full blur-3xl -ml-10 -mb-10" />
      <div className="relative flex items-center justify-between mb-5">
        <h3 className="text-sm font-semibold tracking-wide text-gray-200">OFFICIAL CREDIT SUMMARY</h3>
        <span className="flex items-center gap-1.5 text-[10px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          <RefreshCw size={11} /> REGISTRY SYNC
        </span>
      </div>
      <div className="relative grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-6">
        <SummaryItem label="Customer ID" value={customerCode || `CUST-${String(customerId).padStart(5, "0")}`} />
        <SummaryItem label="Ceiling Limit" value={fmtMoney(creditLimit)} />
        <SummaryItem label="Outstanding Debt" value={fmtMoney(outstandingDebt)} accent={outstandingDebt > 0 ? "text-red-400" : undefined} />
        <SummaryItem
          label="Unapplied Credit"
          value={fmtMoney(unappliedCredit)}
          accent={unappliedCredit > 0 ? "text-blue-400" : undefined}
        />
        <SummaryItem label="Available Credit" value={fmtMoney(availableCredit)} accent="text-emerald-400" />
        <SummaryItem
          label="Starting Balance"
          value={`${fmtMoney(startingBalance)} (${balanceType === "Credit" ? "Cr" : "Dr"})`}
          accent={balanceType === "Credit" ? "text-emerald-400" : "text-amber-400"}
        />
        <SummaryItem label="Credit Status" value={status.toUpperCase()} />
      </div>
    </div>
  );
}

function SummaryItem({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div>
      <div className="text-[10px] text-gray-400 uppercase tracking-wide mb-1">{label}</div>
      <div className={`text-sm font-semibold ${accent ?? "text-white"}`}>{value}</div>
    </div>
  );
}
