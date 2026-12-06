import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { AccountLedgerRow, AccountLedgerSummary } from "../routes/ledger";
import { BrandLockup } from "./logo";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-08 -> 08AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

function fmt(n: number) {
  if (!n) return "-";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export type AccountLedgerMeta = {
  customer?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

const styles = StyleSheet.create({
  page: { paddingHorizontal: 32, paddingVertical: 30, fontSize: 8, fontFamily: "Helvetica" },
  brand: { fontSize: 14, fontWeight: 700, letterSpacing: 0.4 },
  brandSub: { fontSize: 7, color: "#6B7280", marginTop: 2 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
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
  summaryValue: { fontSize: 9.5, fontWeight: 700 },

  th: {
    flexDirection: "row",
    borderBottomWidth: 0.8,
    borderBottomColor: "#111827",
    paddingBottom: 4,
    marginBottom: 2,
  },
  thText: { fontSize: 6.4, color: "#6B7280", fontWeight: 700, letterSpacing: 0.7 },
  tr: {
    flexDirection: "row",
    paddingVertical: 4,
    borderBottomWidth: 0.4,
    borderBottomColor: "#F1F1F4",
  },
  cell: { fontSize: 7.4 },
  totalRow: {
    flexDirection: "row",
    borderTopWidth: 0.9,
    borderTopColor: "#111827",
    paddingTop: 5,
    marginTop: 2,
  },
  totalText: { fontSize: 8, fontWeight: 700 },

  signBlock: { marginTop: 34, flexDirection: "row", justifyContent: "flex-end" },
  signLine: { width: 170, borderTopWidth: 0.7, borderTopColor: "#111827", paddingTop: 4 },
  signLabel: { fontSize: 6.6, color: "#6B7280", letterSpacing: 0.5 },

  footer: {
    position: "absolute",
    bottom: 18,
    left: 32,
    right: 32,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#E5E7EB",
    paddingTop: 5,
  },
  footerText: { fontSize: 6, color: "#9CA3AF" },
});

const COLS = {
  date: 52,
  reference: 92,
  description: 0, // flex
  debit: 66,
  credit: 66,
  balance: 72,
};

export function AccountLedgerDocument({
  rows,
  summary,
  meta,
}: {
  rows: AccountLedgerRow[];
  summary: AccountLedgerSummary;
  meta: AccountLedgerMeta;
}) {
  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} — ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All transactions";

  return (
    <Document title="Account Ledger" author="Aeronaut Travels (Pvt) Ltd">
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brand}>AERONAUT TRAVELS (PVT) LTD</Text>
            <Text style={styles.brandSub}>IATA Accredited Travel Agent · Wattala, Sri Lanka</Text>
          </BrandLockup>
          <View>
            <Text style={styles.title}>ACCOUNT LEDGER</Text>
            <Text style={styles.titleSub}>Running account · Currency LKR</Text>
            <Text style={styles.titleSub}>Generated {fmtDate(new Date().toISOString().slice(0, 10))}</Text>
          </View>
        </View>

        <View style={styles.rule} />

        <View style={styles.metaRow}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>ACCOUNT</Text>
            <Text style={styles.metaValue}>{meta.customer || "All customers"}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>PERIOD</Text>
            <Text style={styles.metaValue}>{period}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>ENTRIES</Text>
            <Text style={styles.metaValue}>{summary.entries}</Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL DEBIT (INVOICED)</Text>
            <Text style={styles.summaryValue}>{summary.totalDebit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL CREDIT (RECEIVED)</Text>
            <Text style={styles.summaryValue}>{summary.totalCredit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>CLOSING BALANCE</Text>
            <Text style={[styles.summaryValue, { color: summary.closingBalance > 0 ? "#DC2626" : "#111827" }]}>
              {summary.closingBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
          </View>
        </View>

        <View style={styles.th} fixed>
          <Text style={[styles.thText, { width: COLS.date }]}>DATE</Text>
          <Text style={[styles.thText, { width: COLS.reference }]}>REFERENCE</Text>
          <Text style={[styles.thText, { flex: 1 }]}>DESCRIPTION</Text>
          <Text style={[styles.thText, { width: COLS.debit, textAlign: "right" }]}>DEBIT</Text>
          <Text style={[styles.thText, { width: COLS.credit, textAlign: "right" }]}>CREDIT</Text>
          <Text style={[styles.thText, { width: COLS.balance, textAlign: "right" }]}>BALANCE</Text>
        </View>

        {rows.length === 0 ? (
          <View style={styles.tr}>
            <Text style={[styles.cell, { color: "#9CA3AF" }]}>No transactions for the selected filters.</Text>
          </View>
        ) : (
          rows.map((r, i) => (
            <View style={styles.tr} key={`${r.reference}-${i}`} wrap={false}>
              <Text style={[styles.cell, { width: COLS.date }]}>{fmtDate(r.date)}</Text>
              <Text style={[styles.cell, { width: COLS.reference, fontWeight: 700 }]}>{r.reference}</Text>
              <Text style={[styles.cell, { flex: 1, paddingRight: 6, color: "#374151" }]}>{r.description}</Text>
              <Text style={[styles.cell, { width: COLS.debit, textAlign: "right" }]}>{fmt(r.debit)}</Text>
              <Text style={[styles.cell, { width: COLS.credit, textAlign: "right", color: r.credit ? "#047857" : "#111827" }]}>
                {fmt(r.credit)}
              </Text>
              <Text style={[styles.cell, { width: COLS.balance, textAlign: "right", fontWeight: 700 }]}>
                {r.balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Text>
            </View>
          ))
        )}

        <View style={styles.totalRow}>
          <Text style={[styles.totalText, { width: COLS.date + COLS.reference }]}>TOTAL</Text>
          <Text style={[styles.totalText, { flex: 1 }]}> </Text>
          <Text style={[styles.totalText, { width: COLS.debit, textAlign: "right" }]}>
            {summary.totalDebit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>
          <Text style={[styles.totalText, { width: COLS.credit, textAlign: "right" }]}>
            {summary.totalCredit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>
          <Text style={[styles.totalText, { width: COLS.balance, textAlign: "right" }]}>
            {summary.closingBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>
        </View>

        <View style={styles.signBlock}>
          <View style={styles.signLine}>
            <Text style={styles.signLabel}>AUTHORIZED SIGNATURE</Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Aeronaut Travels (Pvt) Ltd · Wattala, Sri Lanka · +94 77 34 34 34 0
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}
