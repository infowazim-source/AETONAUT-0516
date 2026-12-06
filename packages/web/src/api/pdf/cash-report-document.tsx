import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { ReportPayload } from "../routes/cashbook";
import { BrandLockup } from "./logo";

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
  return em * fontSize * 1.06;
}

/** Hard-truncates a value so every row always renders on ONE line. */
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
function fmtDate(value: string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

function fmtMoney(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const FS = 6.4;
const HFS = 5.8;

const styles = StyleSheet.create({
  page: { paddingTop: 26, paddingBottom: 34, paddingHorizontal: 22, fontFamily: "Helvetica", color: "#111111" },

  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 10,
  },
  brandName: { fontSize: 14, fontWeight: 700, letterSpacing: 1.1 },
  tagline: { fontSize: 6, color: "#6B7280", letterSpacing: 1.1, marginTop: 2, fontWeight: 700 },
  docTitle: { fontSize: 14, fontWeight: 700, textAlign: "right" },
  docSubtitle: { fontSize: 6.6, color: "#6B7280", textAlign: "right", marginTop: 2 },

  totalsBar: { flexDirection: "row", marginBottom: 10 },
  totalCard: {
    flex: 1,
    marginRight: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderWidth: 0.6,
    borderColor: "#E5E7EB",
    borderRadius: 4,
  },
  totalLabel: { fontSize: 5.6, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.5 },
  totalValue: { fontSize: 9, fontWeight: 700, marginTop: 3 },

  thead: { flexDirection: "row", backgroundColor: "#111827", paddingVertical: 5 },
  th: { fontSize: HFS, fontWeight: 700, color: "#FFFFFF", letterSpacing: 0.3, paddingHorizontal: 3 },
  tr: { flexDirection: "row", paddingVertical: 4, borderBottomWidth: 0.4, borderBottomColor: "#EEF0F3" },
  trAlt: { backgroundColor: "#FAFBFC" },
  td: { fontSize: FS, paddingHorizontal: 3 },

  empty: { fontSize: 8, color: "#6B7280", textAlign: "center", marginTop: 24 },

  footerNote: {
    position: "absolute",
    bottom: 16,
    left: 22,
    right: 22,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 6,
    borderTopWidth: 0.6,
    borderTopColor: "#E5E7EB",
  },
  footerText: { fontSize: 5.8, color: "#9CA3AF" },
});

function cellText(key: string, value: any, money?: boolean) {
  if (value === null || value === undefined || value === "") return "-";
  if (money) return fmtMoney(Number(value) || 0);
  if (key.toLowerCase().includes("date") && /^\d{4}-\d{2}-\d{2}/.test(String(value))) {
    return fmtDate(String(value));
  }
  return String(value);
}

export function CashReportDocument({ payload }: { payload: ReportPayload }) {
  const { title, subtitle, columns, rows, totals } = payload;
  const generated = new Date().toLocaleString("en-GB", { hour12: false });

  return (
    <Document title={title}>
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View style={styles.headerRow} fixed>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>IATA ACCREDITED TRAVEL AGENT</Text>
          </BrandLockup>
          <View>
            <Text style={styles.docTitle}>{title}</Text>
            <Text style={styles.docSubtitle}>{subtitle}</Text>
            <Text style={styles.docSubtitle}>Currency: LKR</Text>
          </View>
        </View>

        {totals.length > 0 && (
          <View style={styles.totalsBar}>
            {totals.map((t) => (
              <View key={t.label} style={styles.totalCard}>
                <Text style={styles.totalLabel}>{t.label.toUpperCase()}</Text>
                <Text style={styles.totalValue}>{t.value}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.thead} fixed>
          {columns.map((col) => (
            <Text
              key={col.key}
              style={[styles.th, { width: col.width, textAlign: col.align === "right" ? "right" : "left" }]}
            >
              {clip(col.label, col.width, HFS)}
            </Text>
          ))}
        </View>

        {rows.length === 0 ? (
          <Text style={styles.empty}>No records found for the selected filters.</Text>
        ) : (
          rows.map((row, i) => (
            <View key={i} style={i % 2 === 1 ? [styles.tr, styles.trAlt] : styles.tr} wrap={false}>
              {columns.map((col) => (
                <Text
                  key={col.key}
                  style={[styles.td, { width: col.width, textAlign: col.align === "right" ? "right" : "left" }]}
                >
                  {clip(cellText(col.key, row[col.key], col.money), col.width, FS)}
                </Text>
              ))}
            </View>
          ))
        )}

        <View style={styles.footerNote} fixed>
          <Text style={styles.footerText}>
            Aeronaut Travels (Pvt) Ltd · 759/1/1 Kanthi Mawatha, Hunupitiya, Wattala · +94 114 27 37 27
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Generated ${generated} · Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}
