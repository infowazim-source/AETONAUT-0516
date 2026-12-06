import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { DuePaymentRow, DuePaymentsSummary } from "../routes/due-payments";
import { BrandLockup } from "./logo";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-08 -> 08AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type DuePaymentsMeta = {
  customer?: string | null;
  bucket?: string | null;
  dueStatus?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  asOf?: string | null;
};

const styles = StyleSheet.create({
  page: { paddingHorizontal: 26, paddingVertical: 26, fontSize: 7.5, fontFamily: "Helvetica" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brand: { fontSize: 13, fontWeight: 700, letterSpacing: 0.4 },
  brandSub: { fontSize: 6.6, color: "#6B7280", marginTop: 2 },
  title: { fontSize: 12.5, fontWeight: 700, textAlign: "right" },
  titleSub: { fontSize: 6.6, color: "#6B7280", textAlign: "right", marginTop: 3 },
  rule: { borderBottomWidth: 1, borderBottomColor: "#111827", marginTop: 9, marginBottom: 10 },

  metaRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  metaBox: { flex: 1 },
  metaLabel: { fontSize: 5.6, color: "#9CA3AF", letterSpacing: 0.6, marginBottom: 2 },
  metaValue: { fontSize: 7.6, fontWeight: 700 },

  summaryRow: { flexDirection: "row", gap: 6, marginBottom: 10 },
  summaryBox: {
    flex: 1,
    borderWidth: 0.6,
    borderColor: "#E5E7EB",
    borderRadius: 4,
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  summaryLabel: { fontSize: 5.4, color: "#6B7280", letterSpacing: 0.5, marginBottom: 3 },
  summaryValue: { fontSize: 9, fontWeight: 700 },

  th: {
    flexDirection: "row",
    backgroundColor: "#111827",
    paddingVertical: 4,
    paddingHorizontal: 3,
  },
  thText: { fontSize: 5.8, color: "#FFFFFF", fontWeight: 700, letterSpacing: 0.5 },

  dayBand: {
    flexDirection: "row",
    backgroundColor: "#F3F4F6",
    borderTopWidth: 0.5,
    borderTopColor: "#D1D5DB",
    borderBottomWidth: 0.5,
    borderBottomColor: "#D1D5DB",
    paddingVertical: 3,
    paddingHorizontal: 3,
  },
  dayLabel: { fontSize: 7, fontWeight: 700 },
  daySub: { fontSize: 5.8, color: "#6B7280" },

  tr: {
    flexDirection: "row",
    paddingVertical: 3.2,
    paddingHorizontal: 3,
    borderBottomWidth: 0.4,
    borderBottomColor: "#F1F1F4",
  },
  cell: { fontSize: 6.8 },
  daySubtotal: {
    flexDirection: "row",
    paddingVertical: 3,
    paddingHorizontal: 3,
    borderBottomWidth: 0.6,
    borderBottomColor: "#9CA3AF",
  },
  daySubtotalText: { fontSize: 6.6, fontWeight: 700 },

  grandRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#111827",
    paddingTop: 5,
    paddingHorizontal: 3,
    marginTop: 2,
  },
  grandText: { fontSize: 8, fontWeight: 700 },

  sectionTitle: { fontSize: 7.6, fontWeight: 700, marginTop: 16, marginBottom: 5, letterSpacing: 0.4 },
  bkRow: {
    flexDirection: "row",
    paddingVertical: 3.2,
    borderBottomWidth: 0.4,
    borderBottomColor: "#F1F1F4",
  },
  bkText: { fontSize: 6.9 },
  bkHead: {
    flexDirection: "row",
    borderBottomWidth: 0.7,
    borderBottomColor: "#111827",
    paddingBottom: 3,
  },
  bkHeadText: { fontSize: 5.8, color: "#6B7280", fontWeight: 700, letterSpacing: 0.6 },

  signBlock: { marginTop: 26, flexDirection: "row", justifyContent: "space-between" },
  signLine: { width: 170, borderTopWidth: 0.7, borderTopColor: "#111827", paddingTop: 4 },
  signLabel: { fontSize: 6.2, color: "#6B7280", letterSpacing: 0.5 },

  footer: {
    position: "absolute",
    bottom: 14,
    left: 26,
    right: 26,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#E5E7EB",
    paddingTop: 4,
  },
  footerText: { fontSize: 5.8, color: "#9CA3AF" },
});

const C = {
  invoice: 74,
  po: 74,
  issue: 40,
  customer: 0, // flex
  pax: 88,
  total: 58,
  paid: 54,
  due: 58,
  days: 30,
  bucket: 48,
  status: 40,
};

/** Groups rows by due date, earliest day first. */
function groupByDay(rows: DuePaymentRow[]) {
  const map = new Map<string, DuePaymentRow[]>();
  for (const r of rows) {
    const key = r.dueDate || "—";
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export function DuePaymentsDocument({
  rows,
  summary,
  meta,
}: {
  rows: DuePaymentRow[];
  summary: DuePaymentsSummary;
  meta: DuePaymentsMeta;
}) {
  const days = groupByDay(rows);
  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} — ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All outstanding";

  return (
    <Document title="Due Payments Report" author="Aeronaut Travels (Pvt) Ltd">
      <Page size="A4" orientation="landscape" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brand}>AERONAUT TRAVELS (PVT) LTD</Text>
            <Text style={styles.brandSub}>IATA Accredited Travel Agent · Wattala, Sri Lanka</Text>
          </BrandLockup>
          <View>
            <Text style={styles.title}>DUE PAYMENTS REPORT</Text>
            <Text style={styles.titleSub}>Receivables aging · Currency LKR</Text>
            <Text style={styles.titleSub}>As at {fmtDate(meta.asOf ?? new Date().toISOString().slice(0, 10))}</Text>
          </View>
        </View>

        <View style={styles.rule} />

        <View style={styles.metaRow}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>CUSTOMER</Text>
            <Text style={styles.metaValue}>{meta.customer || "All customers"}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>DUE DATE PERIOD</Text>
            <Text style={styles.metaValue}>{period}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>AGING BUCKET</Text>
            <Text style={styles.metaValue}>{meta.bucket || "All buckets"}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>DUE STATUS</Text>
            <Text style={styles.metaValue}>{meta.dueStatus || "All"}</Text>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>INVOICES / CUSTOMERS</Text>
            <Text style={styles.metaValue}>
              {summary.invoices} / {summary.customers}
            </Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL OUTSTANDING</Text>
            <Text style={[styles.summaryValue, { color: "#DC2626" }]}>{money(summary.totalDue)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>OVERDUE ({summary.overdueCount})</Text>
            <Text style={[styles.summaryValue, { color: "#B91C1C" }]}>{money(summary.overdueAmount)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>DUE TODAY</Text>
            <Text style={[styles.summaryValue, { color: "#B45309" }]}>{money(summary.dueTodayAmount)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>NOT YET DUE</Text>
            <Text style={[styles.summaryValue, { color: "#1D4ED8" }]}>{money(summary.upcomingAmount)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>AVG DAYS OVERDUE</Text>
            <Text style={styles.summaryValue}>{summary.averageDaysOverdue}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>OLDEST DUE DATE</Text>
            <Text style={styles.summaryValue}>{fmtDate(summary.oldestDueDate)}</Text>
          </View>
        </View>

        <View style={styles.th} fixed>
          <Text style={[styles.thText, { width: C.invoice }]}>INVOICE NO</Text>
          <Text style={[styles.thText, { width: C.po }]}>PO NUMBER</Text>
          <Text style={[styles.thText, { width: C.issue }]}>ISSUED</Text>
          <Text style={[styles.thText, { flex: 1 }]}>CUSTOMER</Text>
          <Text style={[styles.thText, { width: C.pax }]}>PASSENGER</Text>
          <Text style={[styles.thText, { width: C.total, textAlign: "right" }]}>INV TOTAL</Text>
          <Text style={[styles.thText, { width: C.paid, textAlign: "right" }]}>PAID</Text>
          <Text style={[styles.thText, { width: C.due, textAlign: "right" }]}>DUE</Text>
          <Text style={[styles.thText, { width: C.days, textAlign: "right" }]}>O/D</Text>
          <Text style={[styles.thText, { width: C.bucket }]}>AGING</Text>
          <Text style={[styles.thText, { width: C.status }]}>STATUS</Text>
        </View>

        {rows.length === 0 ? (
          <View style={styles.tr}>
            <Text style={[styles.cell, { color: "#9CA3AF" }]}>
              No outstanding payments for the selected filters — every invoice is settled.
            </Text>
          </View>
        ) : (
          days.map(([date, dayRows]) => {
            const dayDue = dayRows.reduce((s, r) => s + r.due, 0);
            return (
              <View key={date} wrap>
                <View style={styles.dayBand} wrap={false}>
                  <Text style={[styles.dayLabel, { flex: 1 }]}>
                    DUE {fmtDate(date)}
                    <Text style={styles.daySub}>
                      {"   "}
                      {dayRows.length} invoice{dayRows.length > 1 ? "s" : ""}
                    </Text>
                  </Text>
                  <Text style={[styles.dayLabel, { width: C.due, textAlign: "right" }]}>{money(dayDue)}</Text>
                  <Text style={[styles.daySub, { width: C.days + C.bucket + C.status, textAlign: "right" }]}>
                    day total
                  </Text>
                </View>

                {dayRows.map((r) => (
                  <View style={styles.tr} key={`${r.invoiceId}`} wrap={false}>
                    <Text style={[styles.cell, { width: C.invoice, fontWeight: 700 }]}>{r.invoiceNumber}</Text>
                    <Text style={[styles.cell, { width: C.po, color: "#374151" }]}>{r.poNumber || "-"}</Text>
                    <Text style={[styles.cell, { width: C.issue }]}>{fmtDate(r.issueDate)}</Text>
                    <Text style={[styles.cell, { flex: 1, paddingRight: 4 }]}>{r.customer}</Text>
                    <Text style={[styles.cell, { width: C.pax, color: "#374151" }]}>{r.passengers}</Text>
                    <Text style={[styles.cell, { width: C.total, textAlign: "right" }]}>{money(r.invoiceTotal)}</Text>
                    <Text style={[styles.cell, { width: C.paid, textAlign: "right", color: "#047857" }]}>
                      {r.paid ? money(r.paid) : "-"}
                    </Text>
                    <Text style={[styles.cell, { width: C.due, textAlign: "right", fontWeight: 700, color: "#DC2626" }]}>
                      {money(r.due)}
                    </Text>
                    <Text
                      style={[
                        styles.cell,
                        { width: C.days, textAlign: "right", color: r.daysOverdue > 0 ? "#B91C1C" : "#6B7280" },
                      ]}
                    >
                      {r.daysOverdue > 0 ? r.daysOverdue : "-"}
                    </Text>
                    <Text style={[styles.cell, { width: C.bucket }]}>{r.agingBucket}</Text>
                    <Text
                      style={[
                        styles.cell,
                        {
                          width: C.status,
                          color:
                            r.dueStatus === "Overdue" ? "#B91C1C" : r.dueStatus === "Due Today" ? "#B45309" : "#1D4ED8",
                        },
                      ]}
                    >
                      {r.dueStatus}
                    </Text>
                  </View>
                ))}

                <View style={styles.daySubtotal} wrap={false}>
                  <Text style={[styles.daySubtotalText, { flex: 1 }]}>
                    Subtotal — {fmtDate(date)} ({dayRows.length})
                  </Text>
                  <Text style={[styles.daySubtotalText, { width: C.total, textAlign: "right" }]}>
                    {money(dayRows.reduce((s, r) => s + r.invoiceTotal, 0))}
                  </Text>
                  <Text style={[styles.daySubtotalText, { width: C.paid, textAlign: "right" }]}>
                    {money(dayRows.reduce((s, r) => s + r.paid, 0))}
                  </Text>
                  <Text style={[styles.daySubtotalText, { width: C.due, textAlign: "right", color: "#DC2626" }]}>
                    {money(dayDue)}
                  </Text>
                  <Text style={[styles.daySubtotalText, { width: C.days + C.bucket + C.status }]}> </Text>
                </View>
              </View>
            );
          })
        )}

        {rows.length > 0 && (
          <View style={styles.grandRow} wrap={false}>
            <Text style={[styles.grandText, { flex: 1 }]}>
              GRAND TOTAL — {summary.invoices} invoice(s) · {summary.customers} customer(s)
            </Text>
            <Text style={[styles.grandText, { width: C.total, textAlign: "right" }]}>{money(summary.totalInvoiced)}</Text>
            <Text style={[styles.grandText, { width: C.paid, textAlign: "right" }]}>{money(summary.totalPaid)}</Text>
            <Text style={[styles.grandText, { width: C.due, textAlign: "right", color: "#DC2626" }]}>
              {money(summary.totalDue)}
            </Text>
            <Text style={[styles.grandText, { width: C.days + C.bucket + C.status }]}> </Text>
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Aeronaut Travels (Pvt) Ltd · Wattala, Sri Lanka · +94 77 34 34 34 0 · Aging measured against the invoice due
            date. Amounts in LKR.
          </Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>

      {/* Summary page — kept clear of the register header so the analysis reads on its own. */}
      <Page size="A4" orientation="landscape" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brand}>AERONAUT TRAVELS (PVT) LTD</Text>
            <Text style={styles.brandSub}>IATA Accredited Travel Agent · Wattala, Sri Lanka</Text>
          </BrandLockup>
          <View>
            <Text style={styles.title}>RECEIVABLES SUMMARY</Text>
            <Text style={styles.titleSub}>Due Payments Report · As at {fmtDate(meta.asOf ?? null)}</Text>
          </View>
        </View>
        <View style={styles.rule} />

        {rows.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>AGING ANALYSIS</Text>
            <View style={styles.bkHead}>
              <Text style={[styles.bkHeadText, { flex: 1 }]}>BUCKET</Text>
              <Text style={[styles.bkHeadText, { width: 60, textAlign: "right" }]}>INVOICES</Text>
              <Text style={[styles.bkHeadText, { width: 90, textAlign: "right" }]}>AMOUNT DUE</Text>
              <Text style={[styles.bkHeadText, { width: 60, textAlign: "right" }]}>SHARE</Text>
            </View>
            {summary.buckets.map((b) => (
              <View style={styles.bkRow} key={b.bucket} wrap={false}>
                <Text style={[styles.bkText, { flex: 1 }]}>{b.bucket}</Text>
                <Text style={[styles.bkText, { width: 60, textAlign: "right" }]}>{b.invoices}</Text>
                <Text style={[styles.bkText, { width: 90, textAlign: "right" }]}>{money(b.amount)}</Text>
                <Text style={[styles.bkText, { width: 60, textAlign: "right" }]}>
                  {summary.totalDue > 0 ? `${Math.round((b.amount / summary.totalDue) * 100)}%` : "-"}
                </Text>
              </View>
            ))}

            <Text style={styles.sectionTitle}>OUTSTANDING BY CUSTOMER</Text>
            <View style={styles.bkHead}>
              <Text style={[styles.bkHeadText, { flex: 1 }]}>CUSTOMER</Text>
              <Text style={[styles.bkHeadText, { width: 60, textAlign: "right" }]}>INVOICES</Text>
              <Text style={[styles.bkHeadText, { width: 70, textAlign: "right" }]}>OLDEST DUE</Text>
              <Text style={[styles.bkHeadText, { width: 60, textAlign: "right" }]}>MAX O/D</Text>
              <Text style={[styles.bkHeadText, { width: 90, textAlign: "right" }]}>AMOUNT DUE</Text>
            </View>
            {summary.byCustomer.map((c) => (
              <View style={styles.bkRow} key={c.customer} wrap={false}>
                <Text style={[styles.bkText, { flex: 1 }]}>{c.customer}</Text>
                <Text style={[styles.bkText, { width: 60, textAlign: "right" }]}>{c.invoices}</Text>
                <Text style={[styles.bkText, { width: 70, textAlign: "right" }]}>{fmtDate(c.oldestDueDate)}</Text>
                <Text style={[styles.bkText, { width: 60, textAlign: "right" }]}>
                  {c.maxDaysOverdue > 0 ? c.maxDaysOverdue : "-"}
                </Text>
                <Text style={[styles.bkText, { width: 90, textAlign: "right", fontWeight: 700 }]}>{money(c.due)}</Text>
              </View>
            ))}
          </>
        )}

        <View style={styles.signBlock}>
          <View style={styles.signLine}>
            <Text style={styles.signLabel}>PREPARED BY</Text>
          </View>
          <View style={styles.signLine}>
            <Text style={styles.signLabel}>AUTHORIZED SIGNATURE</Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Aeronaut Travels (Pvt) Ltd · Wattala, Sri Lanka · +94 77 34 34 34 0 · Aging measured against the invoice due
            date. Amounts in LKR.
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
