import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

function fmtMoney(n: number) {
  return `LKR ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtNum(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

type Customer = {
  customerCode: string | null;
  name: string;
  company: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
};

type LedgerEntry = {
  date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
};

const styles = StyleSheet.create({
  page: { padding: 34, fontSize: 8.5, fontFamily: "Helvetica", color: "#111111" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  brandName: { fontSize: 17, fontWeight: 700, letterSpacing: 1.2 },
  tagline: { fontSize: 6.5, color: "#6B7280", letterSpacing: 1.2, marginTop: 3, fontWeight: 700 },
  docTitle: { fontSize: 20, fontWeight: 700, letterSpacing: 0.5 },
  customerBlock: { marginBottom: 14 },
  label: { fontSize: 6.5, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, marginBottom: 3 },
  custName: { fontSize: 11, fontWeight: 700, marginBottom: 2 },
  custLine: { fontSize: 7.3, color: "#4B5563", marginBottom: 1 },
  summaryRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  summaryBox: { flex: 1, borderWidth: 0.6, borderColor: "#E5E7EB", borderRadius: 3, padding: 7 },
  summaryLabel: { fontSize: 6, color: "#9CA3AF", marginBottom: 3, fontWeight: 700, letterSpacing: 0.3 },
  summaryValue: { fontSize: 10, fontWeight: 700 },
  tableHeader: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#D1D5DB", paddingBottom: 6 },
  th: { fontSize: 6.5, fontWeight: 700, color: "#6B7280", letterSpacing: 0.3 },
  tRow: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: "#F3F4F6" },
  colDate: { width: "14%" },
  colDesc: { width: "40%" },
  colDebit: { width: "15%", textAlign: "right" },
  colCredit: { width: "15%", textAlign: "right" },
  colBalance: { width: "16%", textAlign: "right" },
  td: { fontSize: 7.5, color: "#374151" },
  tdBold: { fontSize: 7.5, fontWeight: 700 },
  openingRow: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: "#F3F4F6", backgroundColor: "#F9FAFB" },
  closingRow: { flexDirection: "row", paddingTop: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: "#111111" },
  footerNote: { textAlign: "center", fontSize: 7, color: "#6B7280", marginTop: 24 },
});

export function StatementDocument({
  customer,
  entries,
  openingBalance,
  totalDebit,
  totalCredit,
  closingBalance,
}: {
  customer: Customer;
  entries: LedgerEntry[];
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
}) {
  const asOf = new Date().toISOString().slice(0, 10);
  return (
    <Document title={`Statement-${customer.customerCode}`}>
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>YOUR INTERNATIONAL TRAVEL PARTNER</Text>
          </BrandLockup>
          <Text style={styles.docTitle}>STATEMENT</Text>
        </View>

        <View style={styles.customerBlock}>
          <Text style={styles.label}>ACCOUNT STATEMENT FOR</Text>
          <Text style={styles.custName}>{customer.name}</Text>
          {customer.company ? <Text style={styles.custLine}>{customer.company}</Text> : null}
          {customer.address ? <Text style={styles.custLine}>{customer.address}</Text> : null}
          <Text style={styles.custLine}>
            {customer.phone ? `${customer.phone}  ` : ""}
            {customer.email ?? ""}
          </Text>
          <Text style={[styles.custLine, { marginTop: 4 }]}>
            Customer ID: {customer.customerCode}   |   Statement as of {asOf}
          </Text>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>OPENING BALANCE</Text>
            <Text style={styles.summaryValue}>{fmtMoney(openingBalance)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL DEBIT</Text>
            <Text style={styles.summaryValue}>{fmtMoney(totalDebit)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL CREDIT</Text>
            <Text style={styles.summaryValue}>{fmtMoney(totalCredit)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>CLOSING BALANCE</Text>
            <Text style={styles.summaryValue}>{fmtMoney(closingBalance)}</Text>
          </View>
        </View>

        <View style={styles.tableHeader} fixed>
          <Text style={[styles.th, styles.colDate]}>DATE</Text>
          <Text style={[styles.th, styles.colDesc]}>DESCRIPTION</Text>
          <Text style={[styles.th, styles.colDebit]}>DEBIT</Text>
          <Text style={[styles.th, styles.colCredit]}>CREDIT</Text>
          <Text style={[styles.th, styles.colBalance]}>BALANCE</Text>
        </View>

        <View style={styles.openingRow}>
          <Text style={[styles.colDate, styles.td]}>-</Text>
          <Text style={[styles.colDesc, styles.tdBold]}>Opening Balance</Text>
          <Text style={[styles.colDebit, styles.td]}>-</Text>
          <Text style={[styles.colCredit, styles.td]}>-</Text>
          <Text style={[styles.colBalance, styles.tdBold]}>{fmtNum(openingBalance)}</Text>
        </View>

        {entries.map((e, idx) => (
          <View style={styles.tRow} key={idx} wrap={false}>
            <Text style={[styles.colDate, styles.td]}>{e.date}</Text>
            <Text style={[styles.colDesc, styles.td]}>{e.description}</Text>
            <Text style={[styles.colDebit, styles.td]}>{e.debit ? fmtNum(e.debit) : "-"}</Text>
            <Text style={[styles.colCredit, styles.td]}>{e.credit ? fmtNum(e.credit) : "-"}</Text>
            <Text style={[styles.colBalance, styles.tdBold]}>{fmtNum(e.balance)}</Text>
          </View>
        ))}

        <View style={styles.closingRow}>
          <Text style={[styles.colDate]} />
          <Text style={[styles.colDesc, styles.tdBold]}>Closing Balance</Text>
          <Text style={[styles.colDebit, styles.tdBold]}>{fmtNum(totalDebit)}</Text>
          <Text style={[styles.colCredit, styles.tdBold]}>{fmtNum(totalCredit)}</Text>
          <Text style={[styles.colBalance, styles.tdBold]}>{fmtNum(closingBalance)}</Text>
        </View>

        <Text style={styles.footerNote}>
          This is a system-generated statement from Aeronaut Travels (Pvt) Ltd. For queries, contact
          aeronauttravels@gmail.com
        </Text>
      </Page>
    </Document>
  );
}
