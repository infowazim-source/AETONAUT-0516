import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

function fmtNum(n: number) {
  return (Number(n) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-12 -> 12AUG26 */
function fmtDate(value: string | null | undefined) {
  const v = String(value ?? "").slice(0, 10);
  if (!v) return "";
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

/** Rough one-line clip so long text never wraps a table row. */
const charEm = 0.5;
function clip(text: string, widthPt: number, fontSize: number) {
  const t = String(text ?? "");
  const max = Math.max(1, Math.floor(widthPt / (fontSize * charEm)));
  return t.length <= max ? t : `${t.slice(0, Math.max(1, max - 1))}…`;
}

type SalesRow = {
  date: string;
  invoiceNumber: string;
  itemDescription: string;
  name: string;
  sector: string;
  total: number;
  remark: string;
};

type PaymentRow = { date: string; amount: number; account: string; ref: string };

export type CustomerReportPayload = {
  customer: { customerCode: string | null; name: string; company: string | null };
  header: {
    company: string;
    contact: string;
    phone: string;
    email: string;
    businessType: string;
    businessDetail: string;
    businessRole: string;
    bankName: string;
    bankAccountNumber: string;
    startingBalance: number;
    startingBalanceDate: string;
    periodLabel: string;
    year: number;
  };
  salesRows: SalesRow[];
  paymentRows: PaymentRow[];
  totals: {
    startingBalance: number;
    totalSales: number;
    totalPayments: number;
    netMovement: number;
    currentDue: number;
  };
};

/** Horizontal gutter between an amount column and the text column beside it. */
const GAP = 12;

const styles = StyleSheet.create({
  page: { padding: 28, fontSize: 8, fontFamily: "Helvetica", color: "#111111" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 10,
  },
  brandName: { fontSize: 15, fontWeight: 700, letterSpacing: 1.2 },
  tagline: { fontSize: 6.2, color: "#6B7280", letterSpacing: 1.2, marginTop: 3, fontWeight: 700 },
  docTitle: { fontSize: 15, fontWeight: 700, letterSpacing: 0.5 },
  docSub: { fontSize: 6.8, color: "#6B7280", textAlign: "right", marginTop: 3 },

  profileWrap: { flexDirection: "row", gap: 10, marginBottom: 12 },
  profileCol: { flex: 1 },
  profileLine: { flexDirection: "row", marginBottom: 2 },
  pLabel: { width: 74, fontSize: 6.6, fontWeight: 700, color: "#6B7280", letterSpacing: 0.3 },
  pValue: { flex: 1, fontSize: 7.4, color: "#111111" },
  startBox: {
    width: 168,
    borderWidth: 0.8,
    borderColor: "#D1D5DB",
    borderRadius: 3,
    padding: 8,
    backgroundColor: "#F9FAFB",
  },
  startLabel: { fontSize: 6.2, fontWeight: 700, color: "#6B7280", letterSpacing: 0.5 },
  startValue: { fontSize: 13, fontWeight: 700, marginTop: 3 },
  startNote: { fontSize: 6.2, color: "#6B7280", marginTop: 2 },

  sectionTitle: {
    fontSize: 7.4,
    fontWeight: 700,
    letterSpacing: 0.8,
    color: "#374151",
    marginBottom: 4,
    marginTop: 6,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#111827",
    paddingVertical: 4,
    paddingHorizontal: 3,
  },
  th: { fontSize: 5.9, fontWeight: 700, color: "#FFFFFF", letterSpacing: 0.3 },
  tRow: {
    flexDirection: "row",
    paddingVertical: 3.4,
    paddingHorizontal: 3,
    borderBottomWidth: 0.5,
    borderBottomColor: "#F3F4F6",
  },
  td: { fontSize: 6.6, color: "#374151" },
  tdRight: { fontSize: 6.6, color: "#374151", textAlign: "right" },
  /** Amount columns keep a clear gutter so a figure never touches the next column. */
  gapAfter: { paddingRight: GAP },
  gapBefore: { paddingLeft: GAP },

  totalRow: {
    flexDirection: "row",
    paddingVertical: 5,
    paddingHorizontal: 3,
    borderTopWidth: 1,
    borderTopColor: "#111827",
  },
  totalLabel: { fontSize: 7.4, fontWeight: 700 },
  totalValue: { fontSize: 7.4, fontWeight: 700, textAlign: "right" },

  closeWrap: { marginTop: 14, alignItems: "flex-end" },
  closeLine: { flexDirection: "row", width: 250, justifyContent: "space-between", paddingVertical: 3 },
  closeLabel: { fontSize: 7.6, fontWeight: 700, color: "#374151" },
  closeValue: { fontSize: 7.6, fontWeight: 700, textAlign: "right" },
  dueLine: {
    flexDirection: "row",
    width: 250,
    justifyContent: "space-between",
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: "#111827",
    marginTop: 3,
  },
  dueLabel: { fontSize: 9, fontWeight: 700 },
  dueValue: { fontSize: 9, fontWeight: 700, textAlign: "right" },

  footerNote: { textAlign: "center", fontSize: 6.8, color: "#6B7280", marginTop: 22 },
  empty: { fontSize: 7, color: "#9CA3AF", paddingVertical: 8, textAlign: "center" },
});

// Left (sales) table geometry — page content width is A4 (595) - 56 padding = 539pt.
const W = 539;
const S = {
  date: 0.085 * W,
  inv: 0.13 * W,
  item: 0.18 * W,
  name: 0.18 * W,
  sector: 0.145 * W,
  total: 0.155 * W,
  remark: 0.125 * W,
};
const P = { date: 0.18 * W, amount: 0.24 * W, acct: 0.33 * W, ref: 0.25 * W };

function ProfileLine({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <View style={styles.profileLine}>
      <Text style={styles.pLabel}>{label}</Text>
      <Text style={styles.pValue}>{value}</Text>
    </View>
  );
}

export function CustomerReportDocument({ data }: { data: CustomerReportPayload }) {
  const { customer, header, salesRows, paymentRows, totals } = data;
  return (
    <Document title={`Customer-Report-${customer.customerCode ?? customer.name}-${header.year}`}>
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>YOUR INTERNATIONAL TRAVEL PARTNER</Text>
          </BrandLockup>
          <View>
            <Text style={styles.docTitle}>SALES REPORT {header.year}</Text>
            <Text style={styles.docSub}>
              {header.periodLabel}   |   Client: {customer.customerCode ?? "—"}
            </Text>
          </View>
        </View>

        <View style={styles.profileWrap}>
          <View style={styles.profileCol}>
            <ProfileLine label="COMPANY" value={header.company || customer.name} />
            <ProfileLine label="CONTACT" value={header.contact} />
            <ProfileLine label="PHONE" value={header.phone} />
            <ProfileLine label="EMAIL" value={header.email} />
          </View>
          <View style={styles.profileCol}>
            <ProfileLine label="BUSINESS" value={header.businessDetail || header.businessType} />
            <ProfileLine label="BUSINESS TYPE" value={header.businessType} />
            <ProfileLine label="OWNER / ROLE" value={header.businessRole} />
            <ProfileLine label="BANK" value={header.bankName} />
            <ProfileLine label="ACCOUNT NO" value={header.bankAccountNumber} />
          </View>
          <View style={styles.startBox}>
            <Text style={styles.startLabel}>STARTING BALANCE</Text>
            <Text style={styles.startValue}>{fmtNum(header.startingBalance)}</Text>
            <Text style={styles.startNote}>
              LKR{header.startingBalanceDate ? ` · as at ${fmtDate(header.startingBalanceDate)}` : ""}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>SALES — INVOICED ITEMS</Text>
        <View style={styles.tableHeader} fixed>
          <Text style={[styles.th, { width: S.date }]}>DATE</Text>
          <Text style={[styles.th, { width: S.inv }]}>INVOICE NUM</Text>
          <Text style={[styles.th, { width: S.item }]}>ITEM DESCRIPTION</Text>
          <Text style={[styles.th, { width: S.name }]}>NAME</Text>
          <Text style={[styles.th, { width: S.sector }]}>SECTOR / DETAILS</Text>
          <Text style={[styles.th, styles.gapAfter, { width: S.total, textAlign: "right" }]}>
            TOTAL (LKR)
          </Text>
          <Text style={[styles.th, styles.gapBefore, { width: S.remark, textAlign: "left" }]}>
            REMARK
          </Text>
        </View>
        {salesRows.length === 0 ? (
          <Text style={styles.empty}>No invoiced items in this period.</Text>
        ) : (
          salesRows.map((r, i) => (
            <View key={i} style={styles.tRow} wrap={false}>
              <Text style={[styles.td, { width: S.date }]}>{fmtDate(r.date)}</Text>
              <Text style={[styles.td, { width: S.inv }]}>{clip(r.invoiceNumber, S.inv, 6.6)}</Text>
              <Text style={[styles.td, { width: S.item }]}>{clip(r.itemDescription, S.item, 6.6)}</Text>
              <Text style={[styles.td, { width: S.name }]}>{clip(r.name, S.name, 6.6)}</Text>
              <Text style={[styles.td, { width: S.sector }]}>{clip(r.sector, S.sector, 6.6)}</Text>
              <Text style={[styles.tdRight, styles.gapAfter, { width: S.total }]}>
                {fmtNum(r.total)}
              </Text>
              <Text style={[styles.td, styles.gapBefore, { width: S.remark, textAlign: "left" }]}>
                {clip(r.remark, S.remark - GAP, 6.6)}
              </Text>
            </View>
          ))
        )}
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { width: S.date + S.inv + S.item + S.name + S.sector }]}>
            TOTAL:
          </Text>
          <Text style={[styles.totalValue, styles.gapAfter, { width: S.total }]}>
            {fmtNum(totals.totalSales)}
          </Text>
          <Text style={[styles.td, styles.gapBefore, { width: S.remark }]} />
        </View>

        <Text style={styles.sectionTitle}>PAYMENT</Text>
        <View style={styles.tableHeader}>
          <Text style={[styles.th, { width: P.date }]}>DATE</Text>
          <Text style={[styles.th, styles.gapAfter, { width: P.amount, textAlign: "right" }]}>
            AMOUNT (LKR)
          </Text>
          <Text style={[styles.th, styles.gapBefore, { width: P.acct, textAlign: "left" }]}>A/C</Text>
          <Text style={[styles.th, { width: P.ref }]}>REF</Text>
        </View>
        {paymentRows.length === 0 ? (
          <Text style={styles.empty}>No payments received in this period.</Text>
        ) : (
          paymentRows.map((r, i) => (
            <View key={i} style={styles.tRow} wrap={false}>
              <Text style={[styles.td, { width: P.date }]}>{fmtDate(r.date)}</Text>
              <Text style={[styles.tdRight, styles.gapAfter, { width: P.amount }]}>
                {fmtNum(r.amount)}
              </Text>
              <Text style={[styles.td, styles.gapBefore, { width: P.acct, textAlign: "left" }]}>
                {clip(r.account, P.acct - GAP, 6.6)}
              </Text>
              <Text style={[styles.td, { width: P.ref }]}>{clip(r.ref, P.ref, 6.6)}</Text>
            </View>
          ))
        )}
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { width: P.date }]}>TOTAL:</Text>
          <Text style={[styles.totalValue, styles.gapAfter, { width: P.amount }]}>
            {fmtNum(totals.totalPayments)}
          </Text>
          <Text style={[styles.td, styles.gapBefore, { width: P.acct + P.ref }]} />
        </View>

        <View style={styles.closeWrap}>
          <View style={styles.closeLine}>
            <Text style={styles.closeLabel}>STARTING BALANCE</Text>
            <Text style={styles.closeValue}>{fmtNum(totals.startingBalance)}</Text>
          </View>
          <View style={styles.closeLine}>
            <Text style={styles.closeLabel}>TOTAL SALES</Text>
            <Text style={styles.closeValue}>{fmtNum(totals.totalSales)}</Text>
          </View>
          <View style={styles.closeLine}>
            <Text style={styles.closeLabel}>PAYMENT</Text>
            <Text style={styles.closeValue}>{fmtNum(totals.totalPayments)}</Text>
          </View>
          <View style={styles.dueLine}>
            <Text style={styles.dueLabel}>CURRENT DUE (LKR)</Text>
            <Text style={styles.dueValue}>{fmtNum(totals.currentDue)}</Text>
          </View>
        </View>

        <Text style={styles.footerNote}>
          QUESTIONS? Contact accounts@aeronauttravels.com — Aeronaut Travels (Pvt) Ltd, Wattala, Sri Lanka.
          All amounts in LKR.
        </Text>
      </Page>
    </Document>
  );
}
