import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { SegmentRow, SegmentSummary } from "../routes/segments";
import { BrandLockup } from "./logo";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-06-12 -> 12JUN26 */
function fmtDate(value: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

export type SegmentMeta = {
  agent?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

const styles = StyleSheet.create({
  page: { paddingHorizontal: 30, paddingVertical: 28, fontSize: 8, fontFamily: "Helvetica" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brand: { fontSize: 14, fontWeight: 700, letterSpacing: 0.4 },
  brandSub: { fontSize: 7, color: "#6B7280", marginTop: 2 },
  title: { fontSize: 13, fontWeight: 700, textAlign: "right" },
  titleSub: { fontSize: 7, color: "#6B7280", textAlign: "right", marginTop: 3 },
  rule: { borderBottomWidth: 1, borderBottomColor: "#111827", marginTop: 10, marginBottom: 12 },

  metaRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  metaBox: { flex: 1 },
  metaLabel: { fontSize: 6, color: "#9CA3AF", letterSpacing: 0.6, marginBottom: 2 },
  metaValue: { fontSize: 8, fontWeight: 700 },

  summaryRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  summaryBox: {
    flex: 1,
    borderWidth: 0.6,
    borderColor: "#E5E7EB",
    borderRadius: 4,
    paddingVertical: 6,
    paddingHorizontal: 7,
  },
  summaryLabel: { fontSize: 5.8, color: "#6B7280", letterSpacing: 0.5, marginBottom: 3 },
  summaryValue: { fontSize: 10, fontWeight: 700 },

  th: { flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: "#111827", paddingBottom: 4, marginBottom: 2 },
  thText: { fontSize: 6.2, color: "#6B7280", fontWeight: 700, letterSpacing: 0.6 },
  tr: { flexDirection: "row", paddingVertical: 4, borderBottomWidth: 0.4, borderBottomColor: "#F1F1F4" },
  cell: { fontSize: 7.2 },
  totalRow: { flexDirection: "row", borderTopWidth: 0.9, borderTopColor: "#111827", paddingTop: 5, marginTop: 2 },
  totalText: { fontSize: 8.4, fontWeight: 700 },

  breakTitle: { fontSize: 7, fontWeight: 700, letterSpacing: 0.6, color: "#374151", marginTop: 18, marginBottom: 5 },
  breakRow: { flexDirection: "row", paddingVertical: 3, borderBottomWidth: 0.4, borderBottomColor: "#F1F1F4" },

  signBlock: { marginTop: 30, flexDirection: "row", justifyContent: "flex-end" },
  signLine: { width: 170, borderTopWidth: 0.7, borderTopColor: "#111827", paddingTop: 4 },
  signLabel: { fontSize: 6.6, color: "#6B7280", letterSpacing: 0.5 },

  footer: {
    position: "absolute",
    bottom: 16,
    left: 30,
    right: 30,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#E5E7EB",
    paddingTop: 5,
  },
  footerText: { fontSize: 6, color: "#9CA3AF" },
});

const COLS = {
  no: 20,
  date: 46,
  airline: 108,
  alCode: 40,
  invoice: 96,
  document: 84,
  passenger: 0, // flex
  agent: 82,
  segments: 44,
};

export function SegmentCounterDocument({
  rows,
  summary,
  meta,
}: {
  rows: SegmentRow[];
  summary: SegmentSummary;
  meta: SegmentMeta;
}) {
  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} - ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All bookings";

  return (
    <Document title="Segment Counter" author="Aeronaut Travels (Pvt) Ltd">
      <Page size="A4" orientation="landscape" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brand}>AERONAUT TRAVELS (PVT) LTD</Text>
            <Text style={styles.brandSub}>IATA Accredited Travel Agent · Wattala, Sri Lanka</Text>
          </BrandLockup>
          <View>
            <Text style={styles.title}>SEGMENT COUNTER</Text>
            <Text style={styles.titleSub}>GDS segment reconciliation · Booking desk bookings</Text>
            <Text style={styles.titleSub}>Generated {fmtDate(new Date().toISOString().slice(0, 10))}</Text>
          </View>
        </View>

        <View style={styles.rule} />

        <View style={styles.metaRow}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>BOOKING BK AGENT</Text>
            <Text style={styles.metaValue}>{meta.agent || "All booking agents"}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>PERIOD</Text>
            <Text style={styles.metaValue}>{period}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>SEGMENT RULE</Text>
            <Text style={styles.metaValue}>Points travelled minus one (CMB-MAA = 1, CMB-MAA-CMB = 2)</Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL SEGMENTS</Text>
            <Text style={[styles.summaryValue, { color: "#2563EB" }]}>{summary.totalSegments}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TICKET LINES</Text>
            <Text style={styles.summaryValue}>{summary.tickets}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>PURCHASE ORDERS</Text>
            <Text style={styles.summaryValue}>{summary.purchaseOrders}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>BOOKING DESKS</Text>
            <Text style={styles.summaryValue}>{summary.agents}</Text>
          </View>
        </View>

        <View style={styles.th} fixed>
          <Text style={[styles.thText, { width: COLS.no }]}>#</Text>
          <Text style={[styles.thText, { width: COLS.date }]}>ISSUE DATE</Text>
          <Text style={[styles.thText, { width: COLS.airline }]}>AIRLINE SELECTION</Text>
          <Text style={[styles.thText, { width: COLS.alCode }]}>AL CODE</Text>
          <Text style={[styles.thText, { width: COLS.invoice }]}>INVOICE NUMBER</Text>
          <Text style={[styles.thText, { width: COLS.document }]}>DOCUMENT NO</Text>
          <Text style={[styles.thText, { flex: 1 }]}>SECTOR / PASSENGER</Text>
          <Text style={[styles.thText, { width: COLS.agent }]}>BK AGENT</Text>
          <Text style={[styles.thText, { width: COLS.segments, textAlign: "right" }]}>SEGMENT</Text>
        </View>

        {rows.length === 0 ? (
          <View style={styles.tr}>
            <Text style={[styles.cell, { color: "#9CA3AF" }]}>No segments recorded for the selected filters.</Text>
          </View>
        ) : (
          rows.map((r, i) => (
            <View style={styles.tr} key={`${r.poNumber}-${r.documentNo}-${i}`} wrap={false}>
              <Text style={[styles.cell, { width: COLS.no, color: "#9CA3AF" }]}>{i + 1}</Text>
              <Text style={[styles.cell, { width: COLS.date }]}>{fmtDate(r.issueDate)}</Text>
              <Text style={[styles.cell, { width: COLS.airline }]}>{r.airlineSelection || "-"}</Text>
              <Text style={[styles.cell, { width: COLS.alCode, fontWeight: 700 }]}>{r.alCode || "-"}</Text>
              <Text style={[styles.cell, { width: COLS.invoice }]}>{r.invoiceNumber || "-"}</Text>
              <Text style={[styles.cell, { width: COLS.document }]}>{r.documentNo || "-"}</Text>
              <Text style={[styles.cell, { flex: 1, paddingRight: 6 }]}>
                {r.sector || "-"}
                {r.passengerName ? `  ·  ${r.passengerName}` : ""}
              </Text>
              <Text style={[styles.cell, { width: COLS.agent, color: "#374151" }]}>{r.bookingAgent || "-"}</Text>
              <Text style={[styles.cell, { width: COLS.segments, textAlign: "right", fontWeight: 700 }]}>
                {r.segments}
              </Text>
            </View>
          ))
        )}

        <View style={styles.totalRow}>
          <Text
            style={[
              styles.totalText,
              { width: COLS.no + COLS.date + COLS.airline + COLS.alCode + COLS.invoice + COLS.document },
            ]}
          >
            TOTAL SEGMENTS
          </Text>
          <Text style={[styles.totalText, { flex: 1 }]}> </Text>
          <Text style={[styles.totalText, { width: COLS.agent }]}> </Text>
          <Text style={[styles.totalText, { width: COLS.segments, textAlign: "right" }]}>{summary.totalSegments}</Text>
        </View>

        {summary.byAgent.length > 0 && (
          <>
            <Text style={styles.breakTitle}>SEGMENTS BY BOOKING BK AGENT</Text>
            {summary.byAgent.map((a) => (
              <View style={styles.breakRow} key={a.agent} wrap={false}>
                <Text style={[styles.cell, { flex: 1 }]}>{a.agent}</Text>
                <Text style={[styles.cell, { width: 90, textAlign: "right", color: "#6B7280" }]}>
                  {a.tickets} tickets
                </Text>
                <Text style={[styles.cell, { width: 70, textAlign: "right", fontWeight: 700 }]}>{a.segments}</Text>
              </View>
            ))}
          </>
        )}

        <View style={styles.signBlock}>
          <View style={styles.signLine}>
            <Text style={styles.signLabel}>AUTHORIZED SIGNATURE</Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>Aeronaut Travels (Pvt) Ltd · Wattala, Sri Lanka · +94 77 34 34 34 0</Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}
