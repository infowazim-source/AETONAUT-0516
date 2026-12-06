import { ArrowDown, ArrowUp } from "lucide-react";

export type DateSortDir = "desc" | "asc";

/**
 * Small pill toggle that lives inside a DATE column header.
 * "Newest" (▼ descending) ⇄ "Oldest" (▲ ascending).
 */
export function DateSortToggle({
  dir,
  onChange,
  tone = "dark",
  className = "",
}: {
  dir: DateSortDir;
  onChange: (next: DateSortDir) => void;
  /** dark = sits on the gray-900 table header, light = on a white/grey header */
  tone?: "dark" | "light";
  className?: string;
}) {
  const desc = dir === "desc";
  const tones =
    tone === "dark"
      ? "border-white/25 bg-white/10 text-white hover:bg-white/20"
      : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50";
  return (
    <button
      type="button"
      title={desc ? "Sorted newest first — click for oldest first" : "Sorted oldest first — click for newest first"}
      onClick={(e) => {
        e.stopPropagation();
        onChange(desc ? "asc" : "desc");
      }}
      className={`ml-1.5 inline-flex items-center gap-1 align-middle rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition-colors ${tones} ${className}`}
    >
      {desc ? <ArrowDown size={10} /> : <ArrowUp size={10} />}
      {desc ? "Newest" : "Oldest"}
    </button>
  );
}

/** Sort a copy of `rows` by a date accessor. Blank dates always sink to the bottom. */
export function sortByDate<T>(rows: T[], getDate: (row: T) => string | null | undefined, dir: DateSortDir): T[] {
  return [...rows].sort((a, b) => {
    const x = (getDate(a) ?? "").slice(0, 10);
    const y = (getDate(b) ?? "").slice(0, 10);
    if (!x && !y) return 0;
    if (!x) return 1;
    if (!y) return -1;
    return dir === "desc" ? y.localeCompare(x) : x.localeCompare(y);
  });
}
