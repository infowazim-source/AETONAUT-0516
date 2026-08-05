import { Building2, User, FileStack } from "lucide-react";
import { fmtMoney } from "../lib/format";
import type { Customer } from "../types/customer";

function statusDot(status: string) {
  switch (status) {
    case "Active":
      return "bg-emerald-500";
    case "Hold":
      return "bg-amber-500";
    case "Blocked":
      return "bg-red-500";
    default:
      return "bg-gray-400";
  }
}

function statusBadge(status: string) {
  switch (status) {
    case "Active":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Hold":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Blocked":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

export function CustomerCard({
  customer,
  active,
  onClick,
  onStatement,
}: {
  customer: Customer;
  active: boolean;
  onClick: () => void;
  onStatement?: () => void;
}) {
  const Icon = customer.customerType === "Corporate" ? Building2 : User;
  const owed = customer.outstandingBalance ?? 0;

  return (
    <button
      onClick={onClick}
      className={`w-full text-left rounded-2xl p-4 border transition-all ${
        active
          ? "border-blue-500 bg-blue-50/50 ring-1 ring-blue-500/20"
          : "border-gray-200 bg-white hover:border-gray-300"
      }`}
    >
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              active ? "bg-blue-600" : "bg-gray-100"
            }`}
          >
            <Icon size={16} className={active ? "text-white" : "text-gray-500"} />
          </div>
          <div>
            <div className="text-sm font-semibold text-gray-900 leading-tight">{customer.name}</div>
            <div className="text-[11px] text-gray-400">{customer.customerCode}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {onStatement && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                onStatement();
              }}
              title="View Statement"
              className="text-gray-300 hover:text-blue-600 p-1 -m-1 rounded"
            >
              <FileStack size={13} />
            </span>
          )}
          <span className={`w-2 h-2 rounded-full mt-0.5 ${statusDot(customer.status)}`} />
        </div>
      </div>

      <div className="flex items-center gap-1.5 mb-3">
        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
          {customer.customerType} Account
        </span>
        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${statusBadge(customer.status)}`}>
          {customer.status}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div>
          <div className="text-gray-400">Owed</div>
          <div className={`font-semibold ${owed > 0 ? "text-red-600" : "text-gray-900"}`}>
            {fmtMoney(owed)}
          </div>
        </div>
        <div>
          <div className="text-gray-400">Limit</div>
          <div className="font-semibold text-gray-900">{fmtMoney(customer.creditLimit)}</div>
        </div>
      </div>
    </button>
  );
}
