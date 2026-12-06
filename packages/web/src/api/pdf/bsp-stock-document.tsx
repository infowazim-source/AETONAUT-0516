import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { BspStockRow, BspStockSummary } from "../routes/bsp-stock";
import { BrandLockup } from "./logo";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-12 -> 12AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

function money(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export type BspStockMeta = {
  carrier?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

const styles = StyleSheet.create({
  page: { paddingHorizontal: 26, paddingVertical: 26, fontSize: 8, fontFamily: "Helvetica" },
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
  thText: { fontSize: 5.8, color: "#6B7280", fontWeight: 700, letterSpacing: 0.4 },
  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#F3F4F6",
    paddingVertical: 3,
    paddingHorizontal: 4,
    marginTop: 6,
  },
  dayText: { fontSize: 7.4, fontWeight: 700, letterSpacing: 0.5 },
  daySub: { fontSize: 6.6, color: "#6B7280" },
  tr: { flexDirection: "row", paddingVertical: 3.2, borderBottomWidth: 0.4, borderBottomColor: "#F1F1F4" },
  cell: { fontSize: 6.8 },
  daySubtotal: {
    flexDirection: "row",
    justifyContent: "flex-end",
    borderTopWidth: 0.5,
    borderTopColor: "#D1D5DB",
    paddingTop: 3,
    paddingBottom: 2,
  },
  daySubtotalText: { fontSize: 7, fontWeight: 700 },
  totalRow: { flexDirection: "row", borderTopWidth: 0.9, borderTopColor: "#111827", paddingTop: 5, marginTop: 4 },
  totalText: { fontSize: 8.4, fontWeight: 700 },

  breakTitle: { fontSize: 7, fontWeight: 700, letterSpacing: 0.6, color: "#374151", marginTop: 16, marginBottom: 5 },
  breakRow: { flexDirection: "row", paddingVertical: 3, borderBottomWidth: 0.4, borderBottomColor: "#F1F1F4" },

  signBlock: { marginTop: 26, flexDirection: "row", justifyContent: "flex-end" },
  signLine: { width: 170, borderTopWidth: 0.7, borderTopColor: "#111827", paddingTop: 4 },
  signLabel: { fontSize: 6.6, color: "#6B7280", letterSpacing: 0.5 },

  footer: {
    position: "absolute",
    bottom: 14,
    left: 26,
    right: 26,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#E5E7EB",
    paddingTop: 5,
  },
  footerText: { fontSize: 6, color: "#9CA3AF" },
});

const COLS = {
  date: 42,
  po: 66,
  invoice: 66,
  carrier: 74,
  customer: 82,
  sType: 44,
  gds: 36,
  al: 24,
  document: 66,
  sector: 62,
  passenger: 0, // flex
  cos: 34,
  total: 70,
  status: 44,
};

function groupByDay(rows: BspStockRow[]) {
  const map = new Map<string, BspStockRow[]>();
  for (const r of rows) {
    const key = r.issueDate || "—";
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export function BspStockDocument({
  rows,
  summary,
  meta,
}: {
  rows: BspStockRow[];
  summary: BspStockSummary;
  meta: BspStockMeta;
}) {
  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} - ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All stock movements";

  const days = groupByDay(rows);

  return (
    <Document title="IATA BSP Stock Register" author="Aeronaut Travels (Pvt) Ltd">
      <Page size="A4" orientation="landscape" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brand}>AERONAUT TRAVELS (PVT) LTD</Text>
            <Text style={styles.brandSub}>IATA Accredited Travel Agent · Wattala, Sri Lanka</Text>
          </BrandLockup>
          <View>
            <Text style={styles.title}>IATA BSP STOCK REGISTER</Text>
            <Text style={styles.titleSub}>Ticket document stock · day-to-day movement</Text>
            <Text style={styles.titleSub}>Generated {fmtDate(new Date().toISOString().slice(0, 10))}</Text>
          </View>
        </View>

        <View style={styles.rule} />

        <View style={styles.metaRow}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>CARRIER / SUPPLIER</Text>
            <Text style={styles.metaValue}>{meta.carrier || "All carriers"}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>PERIOD</Text>
            <Text style={styles.metaValue}>{period}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>SOURCE</Text>
            <Text style={styles.metaValue}>Purchase Information &amp; Bookings (auto-posted)</Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>DOCUMENTS ISSUED</Text>
            <Text style={[styles.summaryValue, { color: "#2563EB" }]}>{summary.documents}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TRADING DAYS</Text>
            <Text style={styles.summaryValue}>{summary.days}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>PURCHASE ORDERS</Text>
            <Text style={styles.summaryValue}>{summary.purchaseOrders}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>STOCK VALUE (LKR)</Text>
            <Text style={styles.summaryValue}>{money(summary.totalValue)}</Text>
          </View>
        </View>

        <View style={styles.th} fixed>
          <Text style={[styles.thText, { width: COLS.date }]}>ISSUE DATE</Text>
          <Text style={[styles.thText, { width: COLS.po }]}>PO NUMBER</Text>
          <Text style={[styles.thText, { width: COLS.invoice }]}>INVOICE NO</Text>
          <Text style={[styles.thText, { width: COLS.carrier }]}>CARRIER / SUPPLIER</Text>
          <Text style={[styles.thText, { width: COLS.customer }]}>CUSTOMER</Text>
          <Text style={[styles.thText, { width: COLS.sType }]}>S-TYPE</Text>
          <Text style={[styles.thText, { width: COLS.gds }]}>GDS</Text>
          <Text style={[styles.thText, { width: COLS.al }]}>AL</Text>
          <Text style={[styles.thText, { width: COLS.document }]}>DOCUMENT NO</Text>
          <Text style={[styles.thText, { width: COLS.sector }]}>SECTOR</Text>
          <Text style={[styles.thText, { flex: 1 }]}>PASSENGER NAME</Text>
          <Text style={[styles.thText, { width: COLS.cos }]}>COS</Text>
          <Text style={[styles.thText, { width: COLS.total, textAlign: "right", paddingRight: 8 }]}>TOTAL (LKR)</Text>
          <Text style={[styles.thText, { width: COLS.status }]}>STATUS</Text>
        </View>

        {rows.length === 0 ? (
          <View style={styles.tr}>
            <Text style={[styles.cell, { color: "#9CA3AF" }]}>
              No stock documents recorded for the selected filters.
            </Text>
          </View>
        ) : (
          days.map(([date, dayRows]) => {
            const dayTotal = dayRows.reduce((s, r) => s + r.total, 0);
            return (
              <View key={date}>
                <View style={styles.dayHeader} wrap={false}>
                  <Text style={styles.dayText}>{fmtDate(date)}</Text>
                  <Text style={styles.daySub}>
                    {dayRows.length} document{dayRows.length === 1 ? "" : "s"} · LKR {money(dayTotal)}
                  </Text>
                </View>
                {dayRows.map((r, i) => (
                  <View style={styles.tr} key={`${r.poNumber}-${r.documentNo}-${i}`} wrap={false}>
                    <Text style={[styles.cell, { width: COLS.date }]}>{fmtDate(r.issueDate)}</Text>
                    <Text style={[styles.cell, { width: COLS.po }]}>{r.poNumber}</Text>
                    <Text style={[styles.cell, { width: COLS.invoice }]}>{r.invoiceNumber || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.carrier }]}>{r.carrierSupplier || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.customer }]}>{r.customer || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.sType }]}>{r.sType}</Text>
                    <Text style={[styles.cell, { width: COLS.gds }]}>{r.gdsEngine || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.al, fontWeight: 700 }]}>{r.al || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.document }]}>{r.documentNo || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.sector }]}>{r.sector || "-"}</Text>
                    <Text style={[styles.cell, { flex: 1, paddingRight: 4 }]}>{r.passengerName || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.cos }]}>{r.cos || "-"}</Text>
                    <Text style={[styles.cell, { width: COLS.total, textAlign: "right", paddingRight: 8 }]}>{money(r.total)}</Text>
                    <Text style={[styles.cell, { width: COLS.status, color: "#374151" }]}>{r.status}</Text>
                  </View>
                ))}
                <View style={styles.daySubtotal} wrap={false}>
                  <Text style={styles.daySubtotalText}>
                    {fmtDate(date)} subtotal — LKR {money(dayTotal)}
                  </Text>
                </View>
              </View>
            );
          })
        )}

        <View style={styles.totalRow}>
          <Text style={[styles.totalText, { flex: 1 }]}>
            GRAND TOTAL — {summary.documents} document{summary.documents === 1 ? "" : "s"} over {summary.days} day
            {summary.days === 1 ? "" : "s"}
          </Text>
          <Text style={[styles.totalText, { width: COLS.total, textAlign: "right", paddingRight: 8 }]}>
            {money(summary.totalValue)}
          </Text>
          <Text style={[styles.totalText, { width: COLS.status }]}> </Text>
        </View>

        {summary.byType.length > 0 && (
          <>
            <Text style={styles.breakTitle}>STOCK BY S-TYPE</Text>
            {summary.byType.map((t) => (
              <View style={styles.breakRow} key={t.sType} wrap={false}>
                <Text style={[styles.cell, { flex: 1 }]}>{t.sType}</Text>
                <Text style={[styles.cell, { width: 90, textAlign: "right", color: "#6B7280" }]}>
                  {t.documents} document{t.documents === 1 ? "" : "s"}
                </Text>
                <Text style={[styles.cell, { width: 80, textAlign: "right", fontWeight: 700 }]}>
                  {money(t.total)}
                </Text>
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
