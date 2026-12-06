export type DayGroup<T> = { key: string; rows: T[] };

/**
 * Splits a flat list into day-to-day buckets keyed by ISO date (YYYY-MM-DD),
 * OLDEST day first (ascending), preserving the incoming row order inside each day.
 */
export function groupByDay<T>(
  rows: T[],
  getDate: (row: T) => string | null | undefined,
  dir: "asc" | "desc" = "asc"
): DayGroup<T>[] {
  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    const key = (getDate(row) ?? "").slice(0, 10) || "—";
    const bucket = buckets.get(key);
    if (bucket) bucket.push(row);
    else buckets.set(key, [row]);
  }
  return Array.from(buckets.entries())
    .map(([key, rows]) => ({ key, rows }))
    .sort((a, b) => {
      const cmp = a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
      return dir === "desc" ? -cmp : cmp;
    });
}
