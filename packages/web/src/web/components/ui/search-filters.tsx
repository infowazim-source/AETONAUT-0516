import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { GradientButton } from "./info-card";

/**
 * Collapsible "Search Filters" panel — minimized by default. Clicking the
 * header expands the filter options. Every consumer supplies its own fields
 * plus the Search / Apply Filters and Reset handlers.
 */
export function SearchFiltersPanel({
  activeCount = 0,
  onSearch,
  onReset,
  searchLabel = "Apply Filters",
  summary,
  children,
  defaultOpen = false,
}: {
  activeCount?: number;
  onSearch: () => void;
  onReset: () => void;
  searchLabel?: string;
  /** Optional right-aligned caption, e.g. "12 of 34 records". */
  summary?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <button
        onClick={() => setOpen((s) => !s)}
        className={`w-full flex items-center justify-between px-5 py-3.5 hover:bg-gray-50/70 transition-colors ${
          open ? "border-b border-gray-100" : ""
        }`}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <SlidersHorizontal size={14} className="text-gray-400" /> SEARCH FILTERS
          {activeCount > 0 && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              {activeCount} ACTIVE
            </span>
          )}
        </span>
        <span className="flex items-center gap-3">
          {summary && <span className="text-[11px] text-gray-400 tabular-nums">{summary}</span>}
          <span className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
            {open ? "Hide Filters" : "Show Filters"}
            {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </span>
      </button>

      {open && (
        <div className="p-5 space-y-4">
          {children}
          <div className="flex items-center gap-2 pt-1 border-t border-gray-100 mt-1 pt-4">
            <GradientButton onClick={onSearch} className="flex items-center gap-1.5">
              <Search size={14} /> {searchLabel}
            </GradientButton>
            <button
              onClick={onReset}
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-4 py-2.5 rounded-xl"
            >
              <RotateCcw size={14} /> Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1 block">{label}</span>
      {children}
    </label>
  );
}

const CONTROL =
  "w-full border border-gray-200 rounded-lg px-2.5 py-2 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500";

export function FilterInput({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <FilterField label={label}>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={CONTROL}
      />
    </FilterField>
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allLabel: string;
}) {
  return (
    <FilterField label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={CONTROL}>
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </FilterField>
  );
}
