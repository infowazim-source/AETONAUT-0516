import { useEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { fmtDateShort } from "../../lib/format";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** Turn a 2-digit year into a full year (26 -> 2026, 99 -> 2099). */
function fullYear(yy: number) {
  return yy >= 100 ? yy : 2000 + yy;
}

function isRealDate(y: number, m: number, d: number) {
  const dt = new Date(y, m, d);
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d;
}

function iso(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Parse anything the user might type into an ISO date (YYYY-MM-DD).
 * Accepts 23JUN26 · 23 JUN 26 · 23JUN2026 · 23/06/26 · 23-06-2026 · 230626 · 2026-06-23.
 * Returns null when the value cannot be a real calendar date.
 */
export function parseFlexibleDate(raw: string): string | null {
  const v = raw.trim().toUpperCase();
  if (!v) return null;

  // 2026-06-23
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    return isRealDate(y, mo, d) ? iso(y, mo, d) : null;
  }

  // 23JUN26 / 23 JUN 2026 / 23-JUN-26
  m = /^(\d{1,2})[\s\-/]*([A-Z]{3})[\s\-/]*(\d{2}|\d{4})$/.exec(v);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTHS.indexOf(m[2]);
    const y = fullYear(Number(m[3]));
    if (mo < 0) return null;
    return isRealDate(y, mo, d) ? iso(y, mo, d) : null;
  }

  // 23/06/26 · 23-06-2026 · 230626 · 23062026
  m = /^(\d{1,2})[\s\-/.]*(\d{1,2})[\s\-/.]*(\d{2}|\d{4})$/.exec(v);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const y = fullYear(Number(m[3]));
    return isRealDate(y, mo, d) ? iso(y, mo, d) : null;
  }

  return null;
}

/**
 * Date field that displays DDMMMYY (e.g. 23JUN26), lets the user type freely, and
 * opens a native light-theme calendar on click of the field or the calendar icon.
 */
export function SmartDateInput({
  value,
  onChange,
  disabled,
  className = "",
  placeholder = "DDMMMYY",
}: {
  value: string; // ISO YYYY-MM-DD
  onChange: (iso: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(fmtDateShort(value));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(fmtDateShort(value));
    setInvalid(false);
  }, [value]);

  function openPicker() {
    if (disabled) return;
    const el = pickerRef.current;
    if (!el) return;
    // showPicker is the modern API; fall back to a click for older engines.
    if (typeof el.showPicker === "function") {
      try {
        el.showPicker();
        return;
      } catch {
        /* falls through */
      }
    }
    el.click();
  }

  function commit(text: string) {
    if (!text.trim()) {
      setInvalid(false);
      setDraft(fmtDateShort(value));
      return;
    }
    const parsed = parseFlexibleDate(text);
    if (parsed) {
      setInvalid(false);
      onChange(parsed);
      setDraft(fmtDateShort(parsed));
    } else {
      setInvalid(true);
    }
  }

  return (
    <div className={`relative ${className}`}>
      <input
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => {
          setDraft(e.target.value.toUpperCase().slice(0, 11));
          setInvalid(false);
        }}
        onClick={openPicker}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(draft);
          }
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            openPicker();
          }
        }}
        className={`w-full border rounded-lg pl-3 pr-9 py-2 text-sm font-mono tracking-wide text-gray-900 bg-white focus:outline-none focus:ring-2 disabled:bg-gray-50 disabled:text-gray-400 ${
          invalid
            ? "border-red-400 focus:ring-red-500/20 focus:border-red-500"
            : "border-gray-200 focus:ring-blue-500/20 focus:border-blue-500"
        }`}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={openPicker}
        disabled={disabled}
        aria-label="Open calendar"
        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-blue-600 disabled:text-gray-300 p-0.5"
      >
        <CalendarDays size={15} />
      </button>
      {/* Native calendar — invisible, anchored under the icon so the popup lines up. */}
      <input
        ref={pickerRef}
        type="date"
        value={value || ""}
        disabled={disabled}
        tabIndex={-1}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="absolute right-2 bottom-0 w-6 h-0 opacity-0 pointer-events-none"
      />
      {invalid && (
        <p className="absolute -bottom-4 left-0 text-[9px] font-medium text-red-600">Invalid date</p>
      )}
    </div>
  );
}

/** PNR rule: letters + digits only, uppercase, no spaces, max 12 characters. */
export function sanitizePnr(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}
