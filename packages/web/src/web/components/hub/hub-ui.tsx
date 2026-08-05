import type { ReactNode } from "react";

export function KpiCard({
  label,
  value,
  sub,
  icon,
  accent = "bg-blue-50 text-blue-600",
  valueClass = "text-gray-900",
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  icon?: ReactNode;
  accent?: string;
  valueClass?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-start justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-400">{label}</p>
        {icon && <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${accent}`}>{icon}</span>}
      </div>
      <p className={`text-[18px] font-semibold mt-3 tabular-nums tracking-tight whitespace-nowrap ${valueClass}`}>{value}</p>
      {sub && <div className="text-[11px] text-gray-400 mt-0.5">{sub}</div>}
    </div>
  );
}

export function Pill({ label, tone = "gray" }: { label: string; tone?: string }) {
  const tones: Record<string, string> = {
    gray: "bg-gray-100 text-gray-600 border-gray-200",
    green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
    violet: "bg-violet-50 text-violet-700 border-violet-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wide ${tones[tone] ?? tones.gray}`}
    >
      {label}
    </span>
  );
}

export function statusTone(status: string) {
  switch (status) {
    case "Active":
    case "Approved":
    case "Paid":
    case "Settled":
    case "Completed":
    case "Normal":
      return "green";
    case "Pending":
    case "Filed":
    case "Warning":
    case "Partial":
      return "amber";
    case "Suspended":
    case "Blocked":
    case "Rejected":
    case "Cancelled":
    case "Due":
      return "red";
    case "Issued":
    case "Posted":
    case "Confirmed":
      return "blue";
    default:
      return "gray";
  }
}

export function TabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: string; label: string; count?: number }[];
  active: string;
  onChange: (k: string) => void;
}) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-gray-200 px-1">
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <button
            key={t.key}
            onClick={() => onChange(t.key)}
            className={`shrink-0 px-3.5 py-2.5 text-[13px] font-medium border-b-2 -mb-px transition-colors ${
              on
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-gray-500 hover:text-gray-900"
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full ${on ? "bg-blue-50 text-blue-700" : "bg-gray-100 text-gray-500"}`}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white border border-gray-200 rounded-2xl ${className}`}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-gray-100">
          <div>
            {title && <h3 className="text-[14px] font-semibold text-gray-900 tracking-tight">{title}</h3>}
            {subtitle && <p className="text-[11px] text-gray-400 mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function DataTable({
  columns,
  children,
  empty,
  rows,
}: {
  columns: { key: string; label: string; align?: "left" | "right" | "center"; className?: string }[];
  children: ReactNode;
  empty?: string;
  rows: number;
}) {
  return (
    <div className="overflow-x-auto -mx-5 px-5">
      <table className="w-full min-w-full text-[13px]">
        <thead>
          <tr className="bg-gray-900 text-white">
            {columns.map((c, i) => (
              <th
                key={c.key}
                className={`px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] whitespace-nowrap ${
                  c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left"
                } ${i === 0 ? "rounded-l-lg" : ""} ${i === columns.length - 1 ? "rounded-r-lg" : ""} ${c.className ?? ""}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-10 text-center text-[13px] text-gray-400">
                {empty ?? "No records yet."}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export function InfoGrid({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
      {items.map((it) => (
        <div key={it.label}>
          <p className="text-[9px] font-semibold uppercase tracking-[0.09em] text-gray-400">{it.label}</p>
          <p className="text-[13px] text-gray-900 mt-1 break-words">{it.value || "—"}</p>
        </div>
      ))}
    </div>
  );
}

export function CreditBar({ percent, status }: { percent: number; status: string }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const color =
    status === "Blocked"
      ? "from-red-500 to-red-600"
      : status === "Warning"
        ? "from-amber-400 to-orange-500"
        : "from-blue-600 to-violet-600";
  return (
    <div className="w-full h-2.5 rounded-full bg-white/15 overflow-hidden">
      <div className={`h-full rounded-full bg-gradient-to-r ${color} transition-all`} style={{ width: `${clamped}%` }} />
    </div>
  );
}
