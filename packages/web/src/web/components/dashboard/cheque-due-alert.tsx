/**
 * CHEQUE DUE DATE ALERT (Dashboard)
 * ---------------------------------------------------------------------------
 * Live watchlist of post-dated cheques whose cheque date has passed, lands
 * today, or lands tomorrow — split by money direction so the finance team can
 * see collections (inflow) and outgoing commitments (outflow) separately.
 * Buckets are derived server-side on every read, so nothing goes stale.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  AlarmClock,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CalendarClock,
  AlertTriangle,
} from "lucide-react";
import { fmtDateShort, fmtMoney } from "../../lib/format";

type AlertCheque = {
  id: number;
  chequeRef: string;
  chequeLeafNumber: string;
  issuingBank: string;
  counterpartyName: string;
  invoiceNumber: string | null;
  amount: number;
  chequeDate: string;
  daysToClearing: number;
  status: string;
};

type Bucket = { count: number; amount: number; cheques: AlertCheque[] };
type FlowBuckets = { overdue: Bucket; dueToday: Bucket; dueTomorrow: Bucket };
type AlertFeed = { today: string; tomorrow: string; Receivable: FlowBuckets; Payable: FlowBuckets };

const EMPTY: Bucket = { count: 0, amount: 0, cheques: [] };

export function ChequeDueAlert() {
  const [flow, setFlow] = useState<"Receivable" | "Payable">("Receivable");

  const query = useQuery({
    queryKey: ["cheque-alerts"],
    queryFn: async () => (await fetch("/api/cheques/alerts")).json() as Promise<AlertFeed>,
  });

  const buckets = query.data?.[flow];
  const overdue = buckets?.overdue ?? EMPTY;
  const dueToday = buckets?.dueToday ?? EMPTY;
  const dueTomorrow = buckets?.dueTomorrow ?? EMPTY;
  const loading = query.isLoading;

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center">
            <AlarmClock size={14} className="text-amber-600" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-900 leading-tight">Cheque Due Date Alert</h2>
            <p className="text-[11px] text-gray-400">
              Post-dated cheques reaching their cheque date — overdue, today and tomorrow
            </p>
          </div>
        </div>
        <Link to="/receipts?tab=cheques" className="text-xs text-blue-600 font-medium flex items-center gap-1">
          Cheques Registry <ArrowRight size={12} />
        </Link>
      </div>

      {/* Flow filter tabs */}
      <div className="flex gap-2 px-5 py-3 border-b border-gray-100">
        {(["Receivable", "Payable"] as const).map((f) => {
          const active = flow === f;
          const inflow = f === "Receivable";
          return (
            <button
              key={f}
              onClick={() => setFlow(f)}
              className={`flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg border transition-colors ${
                active
                  ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white border-transparent"
                  : "border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              {inflow ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
              {inflow ? "Receivable (Inflow)" : "Payable (Outflow)"}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-4 p-5">
        <AlertCard
          icon={AlertTriangle}
          label="Overdue Cheques"
          hint="Cheque date has passed"
          bucket={overdue}
          loading={loading}
          tone="red"
        />
        <AlertCard
          icon={CalendarCheck}
          label="Due Today"
          hint="Cheque is due today"
          bucket={dueToday}
          loading={loading}
          tone="amber"
        />
        <AlertCard
          icon={CalendarClock}
          label="Due Tomorrow"
          hint="Cheque is due tomorrow"
          bucket={dueTomorrow}
          loading={loading}
          tone="blue"
        />
      </div>
    </div>
  );
}

const TONES = {
  red: { chip: "bg-red-50 text-red-700 border-red-200", icon: "text-red-600", iconBg: "bg-red-50", value: "text-red-600" },
  amber: {
    chip: "bg-amber-50 text-amber-700 border-amber-200",
    icon: "text-amber-600",
    iconBg: "bg-amber-50",
    value: "text-amber-600",
  },
  blue: {
    chip: "bg-blue-50 text-blue-700 border-blue-200",
    icon: "text-blue-600",
    iconBg: "bg-blue-50",
    value: "text-gray-900",
  },
} as const;

function AlertCard({
  icon: Icon,
  label,
  hint,
  bucket,
  loading,
  tone,
}: {
  icon: any;
  label: string;
  hint: string;
  bucket: Bucket;
  loading: boolean;
  tone: keyof typeof TONES;
}) {
  const t = TONES[tone];
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden flex flex-col">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="flex items-center gap-2">
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${t.iconBg}`}>
            <Icon size={14} className={t.icon} />
          </div>
          <div>
            <div className="text-xs font-semibold text-gray-900 leading-tight">{label}</div>
            <div className="text-[10px] text-gray-400">{hint}</div>
          </div>
        </div>
        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${t.chip}`}>
          {loading ? "—" : `${bucket.count} cheque${bucket.count === 1 ? "" : "s"}`}
        </span>
      </div>

      <div className="px-4 pt-3 pb-4">
        <div className={`text-xl font-semibold tabular-nums ${t.value}`}>
          {loading ? "—" : fmtMoney(bucket.amount)}
        </div>
        <div className="text-[10px] text-gray-400 uppercase tracking-wide mt-0.5">Total Cheque Amount (LKR)</div>
      </div>

      <div className="border-t border-gray-100 divide-y divide-gray-50 max-h-44 overflow-y-auto">
        {loading ? (
          <div className="px-4 py-3 text-[11px] text-gray-400">Loading...</div>
        ) : bucket.cheques.length === 0 ? (
          <div className="px-4 py-3 text-[11px] text-gray-400">No cheques in this bucket.</div>
        ) : (
          bucket.cheques.map((c) => (
            <Link
              key={c.id}
              to={`/receipts?tab=cheques&cheque=${c.id}`}
              className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-gray-50"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-gray-900 truncate">{c.counterpartyName}</div>
                <div className="text-[10px] text-gray-400 truncate">
                  {c.chequeLeafNumber} · {c.issuingBank} · {fmtDateShort(c.chequeDate)}
                </div>
              </div>
              <div className="text-[11px] font-medium text-gray-900 tabular-nums shrink-0">{fmtMoney(c.amount)}</div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
