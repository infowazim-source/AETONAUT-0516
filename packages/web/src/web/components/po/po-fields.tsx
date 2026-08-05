import { isOtherOption } from "../../types/po";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/** Uppercase micro-label used across the PO builder. */
export function Field({
  label,
  children,
  hint,
  className = "",
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="flex items-center justify-between mb-1">
        <span className="text-[9px] font-semibold uppercase tracking-[0.09em] text-gray-400">{label}</span>
        {hint}
      </span>
      {children}
    </label>
  );
}

const inputBase =
  "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:bg-gray-50 disabled:text-gray-400";

export function TextInput({
  value,
  onChange,
  placeholder,
  className = "",
  disabled,
  mono,
  upper,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  mono?: boolean;
  upper?: boolean;
}) {
  return (
    <input
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => onChange(upper ? e.target.value.toUpperCase() : e.target.value)}
      className={`${inputBase} ${mono ? "font-mono tracking-wide" : ""} ${className}`}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  placeholder,
  className = "",
  align = "right",
}: {
  value: number | string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  align?: "left" | "right";
}) {
  return (
    <input
      value={value === 0 ? "0" : String(value ?? "")}
      inputMode="decimal"
      placeholder={placeholder ?? "0.00"}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9.\-]/g, ""))}
      className={`${inputBase} tabular-nums ${align === "right" ? "text-right" : ""} ${className}`}
    />
  );
}

export function SelectInput({
  value,
  onChange,
  options,
  className = "",
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  className?: string;
  placeholder?: string;
}) {
  const opts = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${inputBase} pr-8 ${className}`}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function DateInput({
  value,
  onChange,
  disabled,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <input
      type="date"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={`${inputBase} ${className}`}
    />
  );
}

/** Numbered section shell — white card, title, subtitle, optional right-hand actions. */
export function Section({
  index,
  title,
  subtitle,
  actions,
  children,
  icon,
}: {
  index: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-6">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="flex items-start gap-2.5">
          {icon && <span className="text-gray-400 mt-0.5">{icon}</span>}
          <div>
            <h2 className="text-[15px] font-semibold text-gray-900 tracking-tight">
              {index}. {title}
            </h2>
            {subtitle && <p className="text-[11px] text-gray-400 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function CheckPill({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-gray-700 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 rounded border-gray-300 accent-blue-600"
      />
      {label}
    </label>
  );
}

export function GhostButton({
  children,
  onClick,
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={`flex items-center gap-1.5 border border-gray-200 hover:border-blue-300 hover:text-blue-700 text-gray-600 text-xs font-medium px-3 py-2 rounded-lg ${className}`}
    >
      {children}
    </button>
  );
}

export function AccentButton({
  children,
  onClick,
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={`flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-xs font-medium px-3.5 py-2 rounded-lg ${className}`}
    >
      {children}
    </button>
  );
}

/** Dark strip used for section-level money roll-ups. */
export function DarkStat({
  label,
  value,
  accent = "text-white",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="text-center">
      <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-400 uppercase">{label}</p>
      <p className={`text-[13px] font-semibold font-mono mt-1 ${accent}`}>{value}</p>
    </div>
  );
}

/**
 * Hub-linked dropdown: options are pulled live from a hub (Supplier / Agent),
 * and anything unlisted is typed into an inline input inside the same field —
 * no separate column or modal is opened.
 */
export function HubCombo({
  value,
  onChange,
  options,
  placeholder,
  empty,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  empty?: string;
}) {
  // Options starting with "Other" are custom-entry triggers, not real values.
  const real = options.filter((o) => !isOtherOption(o));
  const otherLabel = options.find(isOtherOption) ?? "Other / Not Listed";
  const listed = value !== "" && real.includes(value);
  const [custom, setCustom] = useState(!listed && (value !== "" || real.length === 0));

  useEffect(() => {
    if (listed) setCustom(false);
  }, [listed]);

  // Custom mode replaces the dropdown in place — one box, no extra field.
  if (custom || (!listed && value !== "")) {
    return (
      <div className="relative">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? "Type here..."}
          autoFocus={custom && value === ""}
          className="w-full border border-blue-300 bg-blue-50/40 rounded-lg pl-3 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />
        <button
          type="button"
          title="Back to list"
          onClick={() => {
            onChange("");
            setCustom(false);
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-blue-500 hover:bg-blue-100"
        >
          <ChevronDown size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <select
        value={listed ? value : ""}
        onChange={(e) => {
          if (e.target.value === "__other__") {
            onChange("");
            setCustom(true);
          } else {
            onChange(e.target.value);
          }
        }}
        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
      >
        {real.length === 0 && <option value="">—</option>}
        {real.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        <option value="__other__">{otherLabel}</option>
      </select>
      {empty && real.length === 0 && (
        <p className="text-[10px] text-amber-600">{empty} — choose {otherLabel} to type it.</p>
      )}
    </div>
  );
}
