import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { LedgerRow } from "../routes/ledger";

/** Approximate Helvetica advance width per character, in em. */
function charEm(ch: string) {
  if (ch === " ") return 0.278;
  if (ch === "." || ch === "," || ch === ":" || ch === "'") return 0.28;
  if (ch === "/" || ch === "-" || ch === "(" || ch === ")") return 0.34;
  if (ch >= "0" && ch <= "9") return 0.556;
  if (ch >= "A" && ch <= "Z") return 0.7;
  return 0.53;
}

function measure(text: string, fontSize: number) {
  let em = 0;
  for (const ch of text) em += charEm(ch);
  // 6% safety margin — the estimate must never fall short, or the cell wraps.
  return em * fontSize * 1.06;
}

/**
 * Hard-truncates a cell value so every ledger row always renders on ONE line.
 * 4pt is reserved for the cell's horizontal padding.
 */
function clip(value: string, width: number, fontSize: number) {
  const text = String(value);
  const limit = width - 5;
  if (measure(text, fontSize) <= limit) return text;
  const ellipsisWidth = measure("…", fontSize);
  let out = "";
  let used = 0;
  for (const ch of text) {
    const w = measure(ch, fontSize);
    if (used + w + ellipsisWidth > limit) break;
    out += ch;
    used += w;
  }
  return (out.trimEnd() || text.slice(0, 1)) + "…";
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-08 -> 08AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

function fmt(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Signed markup -> amount only; the colour carries profit (green) / loss (red). */
function plText(n: number) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return fmt(Math.abs(v));
}

function plColor(n: number) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  if (v > 0) return "#059669";
  if (v < 0) return "#DC2626";
  return "#9CA3AF";
}

export type LedgerCopy = "office" | "customer";

const CUSTOMER_COPY_KEYS: (keyof LedgerRow)[] = [
  "issueDate",
  "type",
  "poNumber",
  "invoiceNumber",
  "bookingRef",
  "carrierSupplier",
  "gds",
  "airline",
  "agent",
  "customer",
  "ticketNo",
  "passenger",
  "sector",
  "cos",
  "otherServices",
  "voidFee",
  "invAmount",
  "paid",
  "due",
  "dueDate",
  "bspStatus",
  "paymentStatus",
];

const ALL_COLS: { key: keyof LedgerRow; label: string; width: number; align?: "right" }[] = [
  { key: "issueDate", label: "ISSUE DATE", width: 48 },
  { key: "type", label: "TYPE", width: 34 },
  { key: "poNumber", label: "PO NUMBER", width: 58 },
  { key: "invoiceNumber", label: "INVOICE #", width: 70 },
  { key: "bookingRef", label: "BOOKING REF", width: 46 },
  { key: "carrierSupplier", label: "CARRIER SUP.", width: 62 },
  { key: "gds", label: "GDS", width: 34 },
  { key: "airline", label: "AL", width: 24 },
  { key: "agent", label: "AGENT", width: 62 },
  { key: "customer", label: "CUSTOMER", width: 82 },
  { key: "ticketNo", label: "TICKET NO", width: 58 },
  { key: "passenger", label: "PASSENGER", width: 94 },
  { key: "sector", label: "SECTOR", width: 48 },
  { key: "cos", label: "COS", width: 28 },
  { key: "baseFare", label: "BASE FARE", width: 42, align: "right" },
  { key: "commPercent", label: "COMM %", width: 34, align: "right" },
  { key: "commAmount", label: "COMM AMT", width: 40, align: "right" },
  { key: "netFare", label: "NET FARE", width: 42, align: "right" },
  { key: "tax", label: "TAX", width: 36, align: "right" },
  { key: "ticketTotal", label: "TICKET TOTAL", width: 46, align: "right" },
  { key: "bAddons", label: "B & ADD-ONS", width: 38, align: "right" },
  { key: "otherServices", label: "OTHER/S", width: 38, align: "right" },
  { key: "voidFee", label: "VOID FEE", width: 36, align: "right" },
  { key: "markup", label: "MARKUP (P/L)", width: 86, align: "right" },
  { key: "invAmount", label: "INV AMOUNT", width: 46, align: "right" },
  { key: "paid", label: "PAID", width: 42, align: "right" },
  { key: "due", label: "DUE", width: 42, align: "right" },
  { key: "dueDate", label: "DUE DATE", width: 46 },
  { key: "bspStatus", label: "BSP STATUS", width: 48 },
  { key: "paymentStatus", label: "PAYMENT STATUS", width: 58 },
];

const styles = StyleSheet.create({
  page: { paddingHorizontal: 10, paddingVertical: 14, fontSize: 5.6, fontFamily: "Helvetica" },
  title: { fontSize: 12, fontWeight: 700, marginBottom: 2 },
  subtitle: { fontSize: 6.5, color: "#6B7280", marginBottom: 8 },
  summaryRow: { flexDirection: "row", gap: 6, marginBottom: 8 },
  summaryBox: { flex: 1, borderWidth: 0.5, borderColor: "#E5E7EB", borderRadius: 3, padding: 5 },
  summaryLabel: { fontSize: 5, color: "#6B7280", marginBottom: 2 },
  summaryValue: { fontSize: 8, fontWeight: 700 },
  copyBadge: {
    alignSelf: "flex-start",
    fontSize: 6,
    fontWeight: 700,
    letterSpacing: 0.6,
    color: "#FFFFFF",
    paddingVertical: 2.5,
    paddingHorizontal: 6,
    borderRadius: 2,
    marginBottom: 5,
  },
  note: { fontSize: 5.4, color: "#9CA3AF", marginTop: 6 },
  tableHeader: { flexDirection: "row", backgroundColor: "#111827" },
  th: { color: "#FFFFFF", fontSize: 5, fontWeight: 700, paddingVertical: 3, paddingHorizontal: 2, textOverflow: "ellipsis" },
  tRow: {
    flexDirection: "row",
    borderBottomWidth: 0.4,
    borderBottomColor: "#E5E7EB",
    alignItems: "center",
  },
  td: { fontSize: 5.2, paddingVertical: 2.4, paddingHorizontal: 2, color: "#111827" },
});

export function LedgerDocument({
  rows,
  summary,
  copy = "office",
}: {
  rows: LedgerRow[];
  summary: { globalSales: number; consolidatedGdsCost: number; consolidatedMarkupProfit: number; outstandingBalance: number };
  copy?: LedgerCopy;
}) {
  const isCustomer = copy === "customer";
  const COLS = isCustomer ? ALL_COLS.filter((c) => CUSTOMER_COPY_KEYS.includes(c.key)) : ALL_COLS;
  // Office copy uses A2 landscape (1683.8pt) so all 29 columns fit on one line.
  // Customer copy has 21 columns and fits A3 landscape (1190.5pt).
  const pageSize = isCustomer ? "A3" : "A2";
  const pageWidth = isCustomer ? 1190.5 : 1683.8;
  const usableWidth = pageWidth - 20;
  const totalWidth = COLS.reduce((sum, c) => sum + c.width, 0);
  const scale = usableWidth / totalWidth;
  const bodyFont = isCustomer ? 6.4 : 6.2;
  const headFont = isCustomer ? 6 : 5.8;
  const title = isCustomer ? "Master Sales Ledger — Customer Copy" : "Master Sales Ledger — Office Copy";

  return (
    <Document title={title}>
      <Page size={pageSize} orientation="landscape" style={styles.page} wrap>
        <Text style={[styles.copyBadge, { backgroundColor: isCustomer ? "#2563EB" : "#111827" }]}>
          {isCustomer ? "CUSTOMER COPY" : "OFFICE COPY — FULL DETAILS"}
        </Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>
          {isCustomer
            ? "Statement of ticketing and auxiliary service transactions issued by Aeronaut Travels (Pvt) Ltd."
            : "Global consolidated travel enterprise statement comprising all Ticketing registers and Auxiliary journals."}
        </Text>

        {isCustomer ? (
          <View style={styles.summaryRow}>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>TOTAL INVOICED</Text>
              <Text style={styles.summaryValue}>LKR {fmt(summary.globalSales)}</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>TOTAL PAID</Text>
              <Text style={styles.summaryValue}>LKR {fmt(summary.globalSales - summary.outstandingBalance)}</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>OUTSTANDING BALANCE</Text>
              <Text style={styles.summaryValue}>LKR {fmt(summary.outstandingBalance)}</Text>
            </View>
          </View>
        ) : (
        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>GLOBAL ENTERPRISE SALES</Text>
            <Text style={styles.summaryValue}>LKR {fmt(summary.globalSales)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>CONSOLIDATED GDS COST</Text>
            <Text style={styles.summaryValue}>LKR {fmt(summary.consolidatedGdsCost)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>
              {summary.consolidatedMarkupProfit < 0 ? "CONSOLIDATED MARKUP LOSS" : "CONSOLIDATED MARKUP PROFIT"}
            </Text>
            <Text style={[styles.summaryValue, { color: plColor(summary.consolidatedMarkupProfit) }]}>
              {plText(summary.consolidatedMarkupProfit).replace("PROFIT ", "PROFIT LKR ").replace("LOSS ", "LOSS LKR ")}
            </Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>OUTSTANDING ACCOUNT BALANCE</Text>
            <Text style={styles.summaryValue}>LKR {fmt(summary.outstandingBalance)}</Text>
          </View>
        </View>
        )}

        <View style={styles.tableHeader} fixed>
          {COLS.map((col) => (
            <Text
              key={col.key}
              style={[styles.th, { width: col.width * scale, fontSize: headFont, textAlign: col.align ?? "left" }]}
            >
              {clip(col.label, col.width * scale, headFont)}
            </Text>
          ))}
        </View>

        {rows.map((row, idx) => (
          <View style={styles.tRow} key={idx} wrap={false}>
            {COLS.map((col) => {
              const raw = row[col.key];
              const value =
                col.key === "issueDate" || col.key === "dueDate"
                  ? fmtDate(raw as string)
                  : col.key === "markup"
                    ? plText(Number(raw ?? 0))
                    : typeof raw === "number"
                      ? fmt(raw)
                      : raw ?? "-";
              return (
                <Text
                  key={col.key}
                  style={[
                    styles.td,
                    { width: col.width * scale, fontSize: bodyFont, textAlign: col.align ?? "left" },
                    col.key === "markup" ? { color: plColor(Number(raw ?? 0)), fontFamily: "Helvetica-Bold" } : {},
                  ]}
                >
                  {clip(value, col.width * scale, bodyFont)}
                </Text>
              );
            })}
          </View>
        ))}

        {isCustomer && (
          <Text style={styles.note}>
            Customer copy — supplier cost, commission and margin details are not disclosed on this statement.
          </Text>
        )}
      </Page>
    </Document>
  );
}
