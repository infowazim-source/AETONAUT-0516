import type { LedgerRow } from "./routes/ledger";

/** Columns of the BSP Statement Report, in print order. */
export type BspColKey = keyof LedgerRow | "poBooking";

export const BSP_COLS: { key: BspColKey; label: string; width: number; money?: boolean }[] = [
  { key: "type", label: "TYPE", width: 36 },
  { key: "poBooking", label: "PO NUMBER / BOOKING REF", width: 104 },
  { key: "gds", label: "GDS", width: 38 },
  { key: "ticketNo", label: "TICKET NO", width: 70 },
  { key: "passenger", label: "PASSENGER", width: 112 },
  { key: "ticketTotal", label: "TICKET TOTAL", width: 56, money: true },
  { key: "bAddons", label: "B & ADD-ONS", width: 50, money: true },
  { key: "otherServices", label: "OTHER/S", width: 50, money: true },
  { key: "voidFee", label: "VOID FEE", width: 46, money: true },
  { key: "markup", label: "MARKUP (P/L)", width: 56, money: true },
  { key: "invAmount", label: "INV AMOUNT", width: 58, money: true },
  { key: "customer", label: "CUSTOMER", width: 106 },
  { key: "invoiceNumber", label: "INVOICE #", width: 84 },
  { key: "carrierSupplier", label: "CARRIER SUP.", width: 92 },
  { key: "airline", label: "AL", width: 24 },
  { key: "sector", label: "SECTOR", width: 100 },
];

/** PO number and booking reference share one two-line column. */
export function poBookingLines(row: LedgerRow): [string, string] {
  return [row.poNumber || "-", row.bookingRef || "-"];
}

export type BspTotals = {
  ticketTotal: number;
  bAddons: number;
  otherServices: number;
  voidFee: number;
  markup: number;
  invAmount: number;
};

export function bspTotals(rows: LedgerRow[]): BspTotals {
  const sum = (k: keyof BspTotals) => Math.round(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0) * 100) / 100;
  return {
    ticketTotal: sum("ticketTotal"),
    bAddons: sum("bAddons"),
    otherServices: sum("otherServices"),
    voidFee: sum("voidFee"),
    markup: sum("markup"),
    invAmount: sum("invAmount"),
  };
}

/** Rows grouped by issue date, oldest day first, each with its own totals. */
export function groupBspByDay(rows: LedgerRow[]) {
  const map = new Map<string, LedgerRow[]>();
  for (const r of rows) {
    const k = r.issueDate || "";
    const l = map.get(k) ?? [];
    l.push(r);
    map.set(k, l);
  }
  return Array.from(map.keys())
    .sort()
    .map((date) => ({ date, rows: map.get(date)!, totals: bspTotals(map.get(date)!) }));
}
