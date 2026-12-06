import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Month navigation shared by every register / report section.
 *
 * A month is identified by its ISO prefix — "2026-08". The active month always
 * starts on the current calendar month and rolls over on its own the moment the
 * calendar turns (checked once a minute), unless the user picked a month manually.
 * Filtering is purely a view concern: no records are moved, merged or deleted.
 */

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const currentMonthKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** "2026-08" -> "Aug-26" */
export const monthLabel = (key: string) => {
  const [y, m] = key.split("-");
  return `${MONTH_LABELS[Number(m) - 1]}-${y.slice(-2)}`;
};

/** Inclusive ISO date range covering the month. */
export function monthRange(key: string) {
  const [y, m] = key.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${key}-01`, to: `${key}-${String(last).padStart(2, "0")}` };
}

/** True when an ISO date (or datetime) falls inside the month. */
export const inMonth = (value: string | null | undefined, key: string) =>
  String(value ?? "").slice(0, 7) === key;

/**
 * Intersects the selected month with the user's own From/To filter so the month
 * tab always narrows — never widens — what the API returns.
 */
export function monthParams(month: string, userFrom?: string, userTo?: string) {
  const { from, to } = monthRange(month);
  return {
    dateFrom: userFrom && userFrom > from ? userFrom : from,
    dateTo: userTo && userTo < to ? userTo : to,
  };
}

export type MonthFilter = {
  month: string;
  setMonth: (m: string) => void;
  from: string;
  to: string;
  /** Row predicate — rows with no date are kept so nothing silently disappears. */
  matches: (value: string | null | undefined) => boolean;
  label: string;
};

/**
 * Month state for one section. Independent per section — each caller keeps its
 * own instance, so filtering one register never touches another.
 */
export function useMonthFilter(): MonthFilter {
  const [month, setMonthState] = useState(currentMonthKey);
  const manual = useRef(false);

  // Roll the default month forward when the calendar month changes.
  useEffect(() => {
    const tick = () => {
      if (manual.current) return;
      const now = currentMonthKey();
      setMonthState((prev) => (prev === now ? prev : now));
    };
    const id = window.setInterval(tick, 60_000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
    };
  }, []);

  const setMonth = (m: string) => {
    manual.current = m !== currentMonthKey();
    setMonthState(m);
  };

  const { from, to } = useMemo(() => monthRange(month), [month]);

  return {
    month,
    setMonth,
    from,
    to,
    matches: (value) => {
      const v = String(value ?? "").slice(0, 7);
      return v === "" ? true : v === month;
    },
    label: monthLabel(month),
  };
}

/**
 * Horizontal Jan-26 … Dec-26 tab strip with year stepper. Scrolls sideways when
 * the twelve tabs do not fit.
 */
export function MonthTabs({ value, onChange, className = "" }: { value: string; onChange: (m: string) => void; className?: string }) {
  const year = Number(value.slice(0, 4));
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [value]);

  const setYear = (y: number) => onChange(`${y}-${value.slice(5, 7)}`);

  return (
    <div className={`flex items-stretch gap-2 ${className}`}>
      <div className="flex items-center gap-1 shrink-0 rounded-lg border border-gray-200 bg-gray-50 px-1">
        <button
          onClick={() => setYear(year - 1)}
          title={`${year - 1}`}
          className="p-1 text-gray-400 hover:text-blue-600"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="text-[11px] font-semibold tabular-nums text-gray-600">{year}</span>
        <button
          onClick={() => setYear(year + 1)}
          title={`${year + 1}`}
          className="p-1 text-gray-400 hover:text-blue-600"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      <div className="flex-1 min-w-0 overflow-x-auto rounded-lg border border-gray-200 bg-gray-50">
        <div className="flex items-stretch divide-x divide-gray-200 min-w-max p-0.5">
          {MONTH_LABELS.map((_, i) => {
            const key = `${year}-${String(i + 1).padStart(2, "0")}`;
            const active = key === value;
            return (
              <button
                key={key}
                ref={active ? activeRef : undefined}
                onClick={() => onChange(key)}
                className={`px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white rounded-md"
                    : "text-gray-500 hover:text-blue-600 hover:bg-white"
                }`}
              >
                {monthLabel(key)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
