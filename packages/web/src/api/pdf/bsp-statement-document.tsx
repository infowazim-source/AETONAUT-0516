import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { LedgerRow } from "../routes/ledger";
import { BrandLockup } from "./logo";
import { BSP_COLS, groupBspByDay, bspTotals, poBookingLines, type BspTotals } from "../bsp-statement-shared";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function fmtDate(value: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}
function fmtLong(value: string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
}
function fmt(n: number) {
  return (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function plColor(n: number) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v > 0 ? "#059669" : v < 0 ? "#DC2626" : "#9CA3AF";
}

/** Approximate Helvetica width so every cell stays on one line. */
function measure(text: string, fs: number) {
  let em = 0;
  for (const ch of text) {
    em += ch === " " ? 0.278 : ".,:'".includes(ch) ? 0.28 : "/-()".includes(ch) ? 0.34 : ch >= "0" && ch <= "9" ? 0.556 : ch >= "A" && ch <= "Z" ? 0.7 : 0.53;
  }
  return em * fs * 1.06;
}
function clip(value: string, width: number, fs: number) {
  const limit = width - 5;
  if (measure(value, fs) <= limit) return value;
  let out = "";
  let used = 0;
  const ell = measure("…", fs);
  for (const ch of value) {
    const w = measure(ch, fs);
    if (used + w + ell > limit) break;
    out += ch;
    used += w;
  }
  return (out.trimEnd() || value.slice(0, 1)) + "…";
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 14, paddingVertical: 16, fontSize: 6.5, fontFamily: "Helvetica" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  brand: { fontSize: 11, fontWeight: 700 },
  brandSub: { fontSize: 6, color: "#6B7280", marginTop: 1 },
  title: { fontSize: 13, fontWeight: 700, textAlign: "right" },
  titleSub: { fontSize: 6.5, color: "#6B7280", textAlign: "right", marginTop: 1 },
  summaryRow: { flexDirection: "row", marginBottom: 8 },
  summaryBox: { flex: 1, borderWidth: 0.5, borderColor: "#E5E7EB", borderRadius: 3, padding: 5, marginRight: 6 },
  summaryLabel: { fontSize: 5.5, color: "#6B7280", marginBottom: 2 },
  summaryValue: { fontSize: 9, fontWeight: 700 },
  tableHeader: { flexDirection: "row", backgroundColor: "#111827" },
  th: { color: "#FFFFFF", fontWeight: 700, paddingVertical: 3.5, paddingHorizontal: 2 },
  dayBar: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#EEF2FF", borderBottomWidth: 0.5, borderBottomColor: "#C7D2FE", paddingVertical: 3, paddingHorizontal: 4, marginTop: 7 },
  dayTitle: { fontSize: 7.5, fontWeight: 700, color: "#1E3A8A" },
  dayMeta: { fontSize: 6.5, color: "#4B5563" },
  tRow: { flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: "#E5E7EB", alignItems: "center" },
  td: { paddingVertical: 2.4, paddingHorizontal: 2, color: "#111827" },
  subRow: { flexDirection: "row", backgroundColor: "#F3F4F6", borderTopWidth: 0.6, borderTopColor: "#111827", alignItems: "center" },
  grandRow: { flexDirection: "row", backgroundColor: "#111827", alignItems: "center", marginTop: 8 },
  note: { fontSize: 6, color: "#9CA3AF", marginTop: 6 },
});

const PAGE_WIDTH = 1190.5; // A3 landscape
const USABLE = PAGE_WIDTH - 28;
const TOTAL_W = BSP_COLS.reduce((s, c) => s + c.width, 0);
const SCALE = USABLE / TOTAL_W;
const FS = 6.6;

function TotalsRow({ label, t, dark }: { label: string; t: BspTotals; dark?: boolean }) {
  const color = dark ? "#FFFFFF" : "#111827";
  // The label spans the text columns up to the first money column.
  const firstMoney = BSP_COLS.findIndex((c) => c.money);
  const labelWidth = BSP_COLS.slice(0, firstMoney).reduce((s, c) => s + c.width * SCALE, 0);
  return (
    <View style={dark ? styles.grandRow : styles.subRow} wrap={false}>
      <Text style={[styles.td, { width: labelWidth, fontSize: FS, fontWeight: 700, color }]}>{label}</Text>
      {BSP_COLS.slice(firstMoney).map((col) => {
        const v = (t as any)[col.key] as number | undefined;
        const text = v === undefined ? "" : fmt(col.key === "markup" ? Math.abs(v) : v);
        const c = col.key === "markup" && !dark ? plColor(v ?? 0) : color;
        return (
          <Text key={col.key} style={[styles.td, { width: col.width * SCALE, fontSize: FS, fontWeight: 700, textAlign: col.money ? "right" : "left", color: c }]}>
            {col.money ? clip(text, col.width * SCALE, FS) : ""}
          </Text>
        );
      })}
    </View>
  );
}

export function BspStatementDocument({
  rows,
  periodLabel,
}: {
  rows: LedgerRow[];
  periodLabel: string;
}) {
  const days = groupBspByDay(rows);
  const grand = bspTotals(rows);

  return (
    <Document title="BSP Statement Report">
      <Page size="A3" orientation="landscape" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brand}>AERONAUT TRAVELS (PVT) LTD</Text>
            <Text style={styles.brandSub}>IATA Accredited Travel Agent · Wattala, Sri Lanka</Text>
          </BrandLockup>
          <View>
            <Text style={styles.title}>BSP STATEMENT REPORT</Text>
            <Text style={styles.titleSub}>Day-to-day sales · {periodLabel}</Text>
            <Text style={styles.titleSub}>Generated {fmtDate(new Date().toISOString().slice(0, 10))} · Currency LKR</Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>DAYS / ENTRIES</Text>
            <Text style={styles.summaryValue}>{days.length} days · {rows.length} entries</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TICKET TOTAL</Text>
            <Text style={styles.summaryValue}>LKR {fmt(grand.ticketTotal)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>{grand.markup < 0 ? "MARKUP LOSS" : "MARKUP PROFIT"}</Text>
            <Text style={[styles.summaryValue, { color: plColor(grand.markup) }]}>LKR {fmt(Math.abs(grand.markup))}</Text>
          </View>
          <View style={[styles.summaryBox, { marginRight: 0 }]}>
            <Text style={styles.summaryLabel}>INV AMOUNT</Text>
            <Text style={styles.summaryValue}>LKR {fmt(grand.invAmount)}</Text>
          </View>
        </View>

        <View style={styles.tableHeader} fixed>
          {BSP_COLS.map((col) => (
            <Text key={col.key} style={[styles.th, { width: col.width * SCALE, fontSize: 6, textAlign: col.money ? "right" : "left" }, col.key === "customer" ? { paddingLeft: 10 } : {}]}>
              {clip(col.label, col.width * SCALE, 6)}
            </Text>
          ))}
        </View>

        {days.map((day) => (
          <View key={day.date}>
            <View style={styles.dayBar} wrap={false} minPresenceAhead={40}>
              <Text style={styles.dayTitle}>{fmtLong(day.date)}</Text>
              <Text style={styles.dayMeta}>{day.rows.length} {day.rows.length === 1 ? "entry" : "entries"}</Text>
            </View>
            {day.rows.map((row, idx) => (
              <View style={styles.tRow} key={idx} wrap={false}>
                {BSP_COLS.map((col) => {
                  const w = col.width * SCALE;
                  if (col.key === "poBooking") {
                    const [po, bk] = poBookingLines(row);
                    return (
                      <View key={col.key} style={[styles.td, { width: w }]}>
                        <Text style={{ fontSize: FS }}>{clip(po, w, FS)}</Text>
                        <Text style={{ fontSize: FS - 0.6, color: "#6B7280", marginTop: 1 }}>{clip(bk, w, FS - 0.6)}</Text>
                      </View>
                    );
                  }
                  const raw = (row as any)[col.key];
                  const value =
                    col.key === "markup"
                      ? fmt(Math.abs(Number(raw) || 0))
                      : typeof raw === "number"
                        ? fmt(raw)
                        : raw || "-";
                  return (
                    <Text
                      key={col.key}
                      style={[
                        styles.td,
                        { width: w, fontSize: FS, textAlign: col.money ? "right" : "left" },
                        col.key === "markup" ? { color: plColor(Number(raw) || 0), fontFamily: "Helvetica-Bold" } : {},
                        col.key === "customer" ? { paddingLeft: 10 } : {},
                      ]}
                    >
                      {clip(String(value), w, FS)}
                    </Text>
                  );
                })}
              </View>
            ))}
            <TotalsRow label={`DAY TOTAL — ${fmtDate(day.date)}`} t={day.totals} />
          </View>
        ))}

        <TotalsRow label={`GRAND TOTAL — ${days.length} days · ${rows.length} entries`} t={grand} dark />
        <Text style={styles.note}>Markup (P/L): green = profit, red = loss.</Text>
      </Page>
    </Document>
  );
}
