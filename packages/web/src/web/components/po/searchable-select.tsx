import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

export type SearchableOption = {
  value: string;
  /** Primary line, e.g. the customer name. */
  label: string;
  /** Secondary muted line, e.g. code · phone · email. */
  hint?: string;
  /** Extra text that is searched but not displayed (email, phone, type...). */
  keywords?: string;
};

/**
 * Intelligent search scoring. Higher is better, 0 means "no match".
 * Ranking order: exact > prefix > word-start > substring > initials > fuzzy subsequence.
 * Matching is case-insensitive and ignores punctuation/spacing noise, so
 * "abc holdings", "ABC-Holdings", "cust13" and "ah" all find the same account.
 */
function scoreOption(opt: SearchableOption, terms: string[]): number {
  const label = opt.label.toLowerCase();
  const hint = (opt.hint ?? "").toLowerCase();
  const keywords = (opt.keywords ?? "").toLowerCase();
  const haystack = `${label} ${hint} ${keywords}`;
  const compact = haystack.replace(/[^a-z0-9]/g, "");
  const initials = label
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("");

  let total = 0;
  for (const term of terms) {
    let best = 0;
    if (label === term) best = 1000;
    else if (label.startsWith(term)) best = 700;
    else if (new RegExp(`\\b${escapeRe(term)}`).test(label)) best = 600;
    else if (label.includes(term)) best = 500;
    else if (hint.includes(term)) best = 420;
    else if (keywords.includes(term)) best = 360;
    else if (initials.startsWith(term)) best = 320;
    else if (compact.includes(term.replace(/[^a-z0-9]/g, ""))) best = 260;
    else {
      // Fuzzy fallback: needs 3+ chars and a tight match span so short
      // queries don't drag in unrelated accounts.
      const span = term.length >= 3 ? subsequenceSpan(term, compact) : 0;
      if (span > 0) best = Math.max(20, 120 - (span - term.length) * 4);
    }

    if (best === 0) return 0; // every term must match somewhere
    total += best;
  }
  // Shorter labels win ties so exact-ish accounts float to the top.
  return total - Math.min(label.length, 60) / 100;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * "ahld" matches "abcholdings" — cheap typo/abbreviation tolerance.
 * Returns the number of haystack characters the match spans (0 = no match),
 * so tighter matches can be ranked ahead of scattered ones.
 */
function subsequenceSpan(needle: string, haystack: string) {
  const n = needle.replace(/[^a-z0-9]/g, "");
  if (!n) return 0;
  let best = 0;
  for (let start = 0; start < haystack.length; start += 1) {
    if (haystack[start] !== n[0]) continue;
    let i = 0;
    for (let j = start; j < haystack.length; j += 1) {
      if (haystack[j] === n[i]) i += 1;
      if (i === n.length) {
        const span = j - start + 1;
        if (best === 0 || span < best) best = span;
        break;
      }
    }
  }
  return best;
}

/**
 * Drop-in replacement for SelectInput with type-ahead search.
 * Closed state renders exactly like the existing select (same border, radius,
 * padding, focus ring and chevron), so the form design is unchanged.
 */
export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = "-- Choose --",
  searchPlaceholder = "Search...",
  emptyText = "No matches found",
  className = "",
  allowCustom = false,
  isCustomTrigger = (v: string) => /^other\b/i.test(String(v ?? "").trim()),
  customPlaceholder = "Type here...",
}: {
  value: string;
  onChange: (v: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  /** Picking an "Other ..." option turns this same box into a typing box. */
  allowCustom?: boolean;
  isCustomTrigger?: (v: string) => boolean;
  customPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value) ?? null;

  /**
   * Inline custom entry: when an "Other ..." option is chosen (or the saved
   * value is not on the list), the closed control itself becomes a text input.
   * No second field is ever opened — one box, either a picker or a typing box.
   */
  const listed = allowCustom ? !!selected && !isCustomTrigger(value) : true;
  const [custom, setCustom] = useState(allowCustom && !listed && value !== "");
  useEffect(() => {
    if (!allowCustom) return;
    if (listed) setCustom(false);
    else if (value !== "" && !isCustomTrigger(value)) setCustom(true);
  }, [allowCustom, listed, value]);
  const customMode = allowCustom && (custom || (!listed && value !== "" && !isCustomTrigger(value)));

  const results = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return options;
    const scored = options
      .map((o) => ({ o, s: scoreOption(o, terms) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    // Fuzzy hits are only shown when nothing matches directly, so a real
    // match never gets buried under loose look-alikes.
    const strongCut = terms.length * 200;
    const strong = scored.filter((x) => x.s >= strongCut);
    return (strong.length > 0 ? strong : scored).map((x) => x.o);
  }, [options, query]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      // Focus the search box as soon as the panel mounts.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);

  // Keep the highlighted row inside the scroll viewport.
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const commit = (v: string) => {
    // An "Other ..." pick clears the value and swaps this box into typing mode.
    if (allowCustom && isCustomTrigger(v)) {
      onChange("");
      setCustom(true);
      setOpen(false);
      return;
    }
    onChange(v);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = results[active];
      if (pick) commit(pick.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  if (customMode) {
    return (
      <div className={`relative ${className}`}>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={customPlaceholder}
          autoFocus={custom && value === ""}
          className="w-full border border-blue-300 bg-blue-50/40 rounded-lg pl-3 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />
        <button
          type="button"
          title="Back to the list"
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
    <div ref={wrapRef} className={`relative ${className}`}>
      {/* Closed control — visually identical to the existing select field. */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 border border-gray-200 rounded-lg pl-3 pr-2.5 py-2 text-sm text-left bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
      >
        <span className={`truncate ${selected ? "text-gray-900" : "text-gray-400"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={15} className={`shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-100">
            <Search size={13} className="text-gray-400 shrink-0" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={searchPlaceholder}
              className="w-full text-sm bg-transparent focus:outline-none placeholder:text-gray-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="p-0.5 rounded text-gray-400 hover:text-gray-600"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <ul ref={listRef} className="max-h-64 overflow-y-auto py-1">
            {results.length === 0 ? (
              <li className="px-3 py-4 text-center text-[12px] text-gray-400">{emptyText}</li>
            ) : (
              results.map((o, i) => (
                <li key={o.value}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => commit(o.value)}
                    className={`w-full text-left px-3 py-1.5 ${
                      i === active ? "bg-blue-50" : ""
                    } ${o.value === value ? "text-blue-700" : "text-gray-900"}`}
                  >
                    <span className="block text-[13px] truncate">{o.label}</span>
                    {o.hint && <span className="block text-[10px] text-gray-400 truncate">{o.hint}</span>}
                  </button>
                </li>
              ))
            )}
          </ul>

          <div className="px-3 py-1.5 border-t border-gray-100 text-[10px] text-gray-400">
            {results.length} of {options.length}
          </div>
        </div>
      )}
    </div>
  );
}
