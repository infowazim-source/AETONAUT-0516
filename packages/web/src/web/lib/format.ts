export function fmtMoney(n: number) {
  return `LKR ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtNumber(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtDateShort(dateStr: string) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = String(d.getDate()).padStart(2, "0");
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const mon = months[d.getMonth()];
  const yr = String(d.getFullYear()).slice(2);
  return `${day}${mon}${yr}`;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(dateStr: string, days: number) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function statusColor(status: string) {
  switch (status) {
    case "Paid":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Partial":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Overdue":
      return "bg-red-50 text-red-700 border-red-200";
    case "Sent":
      return "bg-blue-50 text-blue-700 border-blue-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

/**
 * PROFIT / LOSS presentation for a signed Markup total.
 * The minus sign only exists internally to identify a loss — on Purchase
 * Orders and the Full Master Sales Ledger it is shown as LOSS, never as a
 * negative profit.
 *   5,000.00  -> PROFIT LKR 5,000.00
 *  -5,000.00  -> LOSS LKR 5,000.00
 *   0         -> NO PROFIT / NO LOSS
 */
export type ProfitLoss = {
  kind: "PROFIT" | "LOSS" | "NEUTRAL";
  /** Always unsigned. */
  amount: number;
  /** "PROFIT LKR 5,000.00" | "LOSS LKR 5,000.00" | "NO PROFIT / NO LOSS" */
  text: string;
  /** "PROFIT" | "LOSS" | "NO PROFIT / NO LOSS" */
  label: string;
};

export function profitLoss(markupTotal: number | null | undefined): ProfitLoss {
  const v = Math.round((Number(markupTotal) || 0) * 100) / 100;
  if (v > 0) return { kind: "PROFIT", amount: v, label: "PROFIT", text: `PROFIT LKR ${fmtNumber(v)}` };
  if (v < 0) return { kind: "LOSS", amount: -v, label: "LOSS", text: `LOSS LKR ${fmtNumber(-v)}` };
  return { kind: "NEUTRAL", amount: 0, label: "NO PROFIT / NO LOSS", text: "NO PROFIT / NO LOSS" };
}
