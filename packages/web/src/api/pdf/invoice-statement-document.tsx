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

type Row = {
  issueDate: string;
  invoiceNumber: string;
  customerName: string;
  pnr: string | null;
  dueDate: string;
  invoiceTotal: number;
  paymentsReceivedTotal: number;
  balanceDue: number;
  status: string;
  runningBalance: number;
};

const styles = StyleSheet.create({
  page: { padding: 34, fontSize: 8, fontFamily: "Helvetica", color: "#111111" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  brandName: { fontSize: 16, fontWeight: 700, letterSpacing: 1.2 },
  tagline: { fontSize: 6.5, color: "#6B7280", letterSpacing: 1.2, marginTop: 3, fontWeight: 700 },
  docTitle: { fontSize: 17, fontWeight: 700, letterSpacing: 0.5 },
  label: { fontSize: 6.5, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, marginBottom: 3 },
  custName: { fontSize: 11, fontWeight: 700, marginBottom: 2 },
  custLine: { fontSize: 7.3, color: "#4B5563", marginBottom: 1 },
  summaryRow: { flexDirection: "row", gap: 6, marginTop: 12, marginBottom: 12 },
  summaryBox: { flex: 1, borderWidth: 0.6, borderColor: "#E5E7EB", borderRadius: 3, padding: 6 },
  summaryLabel: { fontSize: 5.3, color: "#9CA3AF", marginBottom: 3, fontWeight: 700, letterSpacing: 0.2 },
  summaryValue: { fontSize: 8.5, fontWeight: 700 },
  tableHeader: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#D1D5DB", paddingBottom: 6 },
  th: { fontSize: 6, fontWeight: 700, color: "#6B7280", letterSpacing: 0.2 },
  tRow: { flexDirection: "row", paddingVertical: 5, borderBottomWidth: 0.5, borderBottomColor: "#F3F4F6" },
  colDate: { width: "10%" },
  colInv: { width: "14%" },
  colPnr: { width: "9%" },
  colDue: { width: "10%" },
  colTotal: { width: "13%", textAlign: "right" },
  colPaid: { width: "13%", textAlign: "right" },
  colBalance: { width: "13%", textAlign: "right" },
  colStatus: { width: "18%", paddingLeft: 12 },
  td: { fontSize: 6.8, color: "#374151" },
  tdBold: { fontSize: 6.8, fontWeight: 700 },
  footerNote: { textAlign: "center", fontSize: 7, color: "#6B7280", marginTop: 24 },
  signatureBlock: { marginTop: 34, alignItems: "flex-end" },
  signatureLine: { width: 150, borderTopWidth: 0.6, borderTopColor: "#9CA3AF", marginBottom: 4 },
  signatureText: { fontSize: 7, fontWeight: 700, textAlign: "right", color: "#374151" },
});

export function InvoiceStatementDocument({
  customer,
  rows,
  summary,
  periodLabel,
}: {
  customer: Customer;
  rows: Row[];
  summary: {
    totalInvoices: number;
    totalSales: number;
    totalPayments: number;
    outstandingBalance: number;
    overdueAmount: number;
    creditBalance: number;
  };
  periodLabel: string;
}) {
  const generatedDate = new Date().toISOString().slice(0, 10);
  return (
    <Document title={`Customer-Statement-${customer.customerCode}`}>
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>YOUR INTERNATIONAL TRAVEL PARTNER</Text>
          </BrandLockup>
          <Text style={styles.docTitle}>CUSTOMER STATEMENT</Text>
        </View>

        <Text style={styles.label}>CUSTOMER</Text>
        <Text style={styles.custName}>{customer.name}</Text>
        {customer.company ? <Text style={styles.custLine}>{customer.company}</Text> : null}
        <Text style={styles.custLine}>
          Customer ID: {customer.customerCode}   |   Statement Period: {periodLabel}   |   Generated: {generatedDate}
        </Text>

        <View style={styles.summaryRow}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL INVOICES</Text>
            <Text style={styles.summaryValue}>{summary.totalInvoices}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL SALES</Text>
            <Text style={styles.summaryValue}>{fmtMoney(summary.totalSales)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>TOTAL PAYMENTS</Text>
            <Text style={styles.summaryValue}>{fmtMoney(summary.totalPayments)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>OUTSTANDING</Text>
            <Text style={styles.summaryValue}>{fmtMoney(summary.outstandingBalance)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>OVERDUE</Text>
            <Text style={styles.summaryValue}>{fmtMoney(summary.overdueAmount)}</Text>
          </View>
        </View>

        <View style={styles.tableHeader} fixed>
          <Text style={[styles.th, styles.colDate]}>DATE</Text>
          <Text style={[styles.th, styles.colInv]}>INVOICE NO</Text>
          <Text style={[styles.th, styles.colPnr]}>PNR</Text>
          <Text style={[styles.th, styles.colDue]}>DUE DATE</Text>
          <Text style={[styles.th, styles.colTotal]}>TOTAL</Text>
          <Text style={[styles.th, styles.colPaid]}>PAYMENT</Text>
          <Text style={[styles.th, styles.colBalance]}>BALANCE DUE</Text>
          <Text style={[styles.th, styles.colStatus]}>STATUS</Text>
        </View>

        {rows.map((r, idx) => (
          <View style={styles.tRow} key={idx} wrap={false}>
            <Text style={[styles.colDate, styles.td]}>{r.issueDate}</Text>
            <Text style={[styles.colInv, styles.tdBold]}>{r.invoiceNumber}</Text>
            <Text style={[styles.colPnr, styles.td]}>{r.pnr || "-"}</Text>
            <Text style={[styles.colDue, styles.td]}>{r.dueDate}</Text>
            <Text style={[styles.colTotal, styles.td]}>{fmtNum(r.invoiceTotal)}</Text>
            <Text style={[styles.colPaid, styles.td]}>{fmtNum(r.paymentsReceivedTotal)}</Text>
            <Text style={[styles.colBalance, styles.tdBold]}>{fmtNum(r.balanceDue)}</Text>
            <Text style={[styles.colStatus, styles.td]}>{r.status}</Text>
          </View>
        ))}

        <View style={styles.signatureBlock}>
          <View style={styles.signatureLine} />
          <Text style={styles.signatureText}>Authorised Signatory</Text>
        </View>

        <Text style={styles.footerNote}>
          This is a system-generated statement from Aeronaut Travels (Pvt) Ltd. For queries, contact
          aeronauttravels@gmail.com
        </Text>
      </Page>
    </Document>
  );
}
