import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { BspCheckRow, BspCheckSummary, BspStatementMeta } from "../routes/bsp-check";
import { BrandLockup } from "./logo";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-24 -> 24AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "-";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).slice(0, 10));
  if (!m) return String(value);
  return `${m[3]}${MONTHS[Number(m[2]) - 1]}${m[1].slice(2)}`;
}

/** LKR 116,537.00 — negatives keep the minus in front of the figure: LKR -8.00 */
function money(v: number) {
  const n = Number(v) || 0;
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `LKR ${n < 0 ? "-" : ""}${abs}`;
}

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

  summaryRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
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

  th: { flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: "#111827", paddingBottom: 4, marginBottom: 2, marginTop: 6 },
  thText: { fontSize: 6.2, color: "#6B7280", fontWeight: 700, letterSpacing: 0.6 },
  tr: { flexDirection: "row", paddingVertical: 4, borderBottomWidth: 0.4, borderBottomColor: "#F1F1F4" },
  cell: { fontSize: 7.2 },
  totalRow: { flexDirection: "row", borderTopWidth: 0.9, borderTopColor: "#111827", paddingTop: 5, marginTop: 2 },
  totalText: { fontSize: 8.4, fontWeight: 700 },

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
  no: 16,
  issue: 42,
  bspTicket: 80,
  ledgerTicket: 80,
  ledgerTotal: 74,
  bspAmount: 74,
  diff: 66,
  review: 58,
  po: 60,
  customer: 0, // flex
  invoice: 66,
  payStatus: 52,
};

/** Display label shown in the REVIEW STATUS column. */
function reviewLabel(row: BspCheckRow) {
  const base =
    row.status === "Matched"
      ? "Match"
      : row.status === "Amount Mismatch"
        ? "Mismatch"
        : row.status === "Missing in BSP"
          ? "Missing in BSP"
          : "Manual Review";
  // A manual decision never hides the automatic result.
  return row.manualVerified ? `${base} (Manually Verified)` : base;
}

export function BspCheckDocument({
  statement,
  rows,
  summary,
}: {
  statement: BspStatementMeta;
  rows: BspCheckRow[];
  summary: BspCheckSummary;
}) {
  const period = statement.billingPeriod
    ? `${statement.billingPeriod}${
        statement.periodFrom || statement.periodTo
          ? ` (${statement.periodFrom ?? "?"} to ${statement.periodTo ?? "?"})`
          : ""
      }`
    : "Not detected";

  return (
    <Document title="BSP Statement Check" author="Aeronaut Travels (Pvt) Ltd">
      <Page size="A4" orientation="landscape" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brand}>AERONAUT TRAVELS (PVT) LTD</Text>
            <Text style={styles.brandSub}>IATA Accredited Travel Agent · Wattala, Sri Lanka</Text>
          </BrandLockup>
          <View>
            <Text style={styles.title}>BSP STATEMENT CHECK</Text>
            <Text style={styles.titleSub}>BSP statement vs Master Sales Ledger reconciliation</Text>
            <Text style={styles.titleSub}>Generated {fmtDate(new Date().toISOString().slice(0, 10))}</Text>
          </View>
        </View>

        <View style={styles.rule} />

        <View style={styles.metaRow}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>BILLING PERIOD</Text>
            <Text style={styles.metaValue}>{period}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>STATEMENT FILE</Text>
            <Text style={styles.metaValue}>{statement.fileName}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>BSP RECORDS</Text>
            <Text style={styles.metaValue}>{summary.totalBspRecords}</Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          {[
            ["MATCHED", String(summary.matched)],
            ["AMOUNT MISMATCH", String(summary.amountMismatch)],
            ["MISSING IN LEDGER", String(summary.missingInLedger)],
            ["MISSING IN BSP", String(summary.missingInBsp)],
            ["MANUAL REVIEW", String(summary.manualReview)],
            ["MANUALLY VERIFIED", String(summary.manuallyVerified)],
          ].map(([label, value]) => (
            <View key={label} style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>{label}</Text>
              <Text style={styles.summaryValue}>{value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.summaryRow}>
          {[
            ["BSP TOTAL BALANCE PAYABLE", money(summary.bspTotalBalancePayable)],
            ["MASTER LEDGER TOTAL", money(summary.ledgerTotal)],
            ["TOTAL DIFFERENCE", money(summary.totalDifference)],
          ].map(([label, value]) => (
            <View key={label} style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>{label}</Text>
              <Text style={styles.summaryValue}>{value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.th}>
          <Text style={[styles.thText, { width: COLS.no }]}>#</Text>
          <Text style={[styles.thText, { width: COLS.issue }]}>ISSUE DATE</Text>
          <Text style={[styles.thText, { width: COLS.bspTicket }]}>BSP TICKET NO</Text>
          <Text style={[styles.thText, { width: COLS.ledgerTicket }]}>LEDGER TICKET NO</Text>
          <Text style={[styles.thText, { width: COLS.ledgerTotal, textAlign: "right" }]}>LEDGER TOTAL</Text>
          <Text style={[styles.thText, { width: COLS.bspAmount, textAlign: "right" }]}>BSP BAL. PAYABLE</Text>
          <Text style={[styles.thText, { width: COLS.diff, textAlign: "right" }]}>DIFFERENCE</Text>
          <Text style={[styles.thText, { width: COLS.review }]}>REVIEW STATUS</Text>
          <Text style={[styles.thText, { width: COLS.po }]}>PO NUMBER</Text>
          <Text style={[styles.thText, { flex: 1 }]}>CUSTOMER</Text>
          <Text style={[styles.thText, { width: COLS.invoice }]}>INVOICE #</Text>
          <Text style={[styles.thText, { width: COLS.payStatus }]}>PAYMENT STATUS</Text>
        </View>

        {rows.map((r, i) => (
          <View key={r.id} style={styles.tr} wrap={false}>
            <Text style={[styles.cell, { width: COLS.no }]}>{i + 1}</Text>
            <Text style={[styles.cell, { width: COLS.issue }]}>{fmtDate(r.issueDate)}</Text>
            <Text style={[styles.cell, { width: COLS.bspTicket }]}>{r.bspTicketNo}</Text>
            <Text style={[styles.cell, { width: COLS.ledgerTicket }]}>{r.ledgerTicketNo}</Text>
            <Text style={[styles.cell, { width: COLS.ledgerTotal, textAlign: "right" }]}>
              {money(r.ledgerTotal)}
            </Text>
            <Text style={[styles.cell, { width: COLS.bspAmount, textAlign: "right" }]}>
              {money(r.bspBalancePayable)}
            </Text>
            <Text style={[styles.cell, { width: COLS.diff, textAlign: "right" }]}>{money(r.difference)}</Text>
            <Text style={[styles.cell, { width: COLS.review }]}>{reviewLabel(r)}</Text>
            <Text style={[styles.cell, { width: COLS.po }]}>{r.poNumber ?? "-"}</Text>
            <Text style={[styles.cell, { flex: 1 }]}>{r.customer ?? "-"}</Text>
            <Text style={[styles.cell, { width: COLS.invoice }]}>{r.invoiceNumber ?? "-"}</Text>
            <Text style={[styles.cell, { width: COLS.payStatus }]}>{r.paymentStatus ?? "-"}</Text>
          </View>
        ))}

        <View style={styles.totalRow}>
          <Text
            style={[
              styles.totalText,
              { width: COLS.no + COLS.issue + COLS.bspTicket + COLS.ledgerTicket },
            ]}
          >
            TOTALS — {rows.length} RECORDS
          </Text>
          <Text style={[styles.totalText, { width: COLS.ledgerTotal, textAlign: "right" }]}>
            {money(summary.ledgerTotal)}
          </Text>
          <Text style={[styles.totalText, { width: COLS.bspAmount, textAlign: "right" }]}>
            {money(summary.bspTotalBalancePayable)}
          </Text>
          <Text style={[styles.totalText, { width: COLS.diff, textAlign: "right" }]}>
            {money(summary.totalDifference)}
          </Text>
          <Text style={[styles.totalText, { width: COLS.review }]}> </Text>
          <Text style={[styles.totalText, { width: COLS.po }]}> </Text>
          <Text style={[styles.totalText, { flex: 1 }]}> </Text>
          <Text style={[styles.totalText, { width: COLS.invoice }]}> </Text>
          <Text style={[styles.totalText, { width: COLS.payStatus }]}> </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Reconciliation report only — the uploaded BSP statement and Master Ledger records are unchanged.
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
