import { Document, Page, View, Text, Image, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

export type ReceiptPdfData = {
  receiptNumber: string;
  paymentNumber: string;
  customerName: string;
  customerCode: string | null;
  paymentDate: string;
  paymentMethod: string;
  bank: string | null;
  referenceNumber: string | null;
  amount: number;
  receivedBy: string;
  remark: string | null;
  allocatedAmount: number;
  unallocatedAmount: number;
  allocations: { invoiceNumber: string; amountApplied: number }[];
  qrDataUrl?: string | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 2026-07-29 -> 29 Jul 2026 (matches the reference receipt) */
function fmtDate(value: string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function fmtMoney(n: number) {
  return `LKR ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const styles = StyleSheet.create({
  page: { padding: 34, fontSize: 8.5, fontFamily: "Helvetica", color: "#111111" },

  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 10,
  },
  brandName: { fontSize: 17, fontWeight: 700, letterSpacing: 1.2 },
  tagline: { fontSize: 6.5, color: "#6B7280", letterSpacing: 1.2, marginTop: 3, fontWeight: 700 },
  docTitle: { fontSize: 24, fontWeight: 700, letterSpacing: 0.5, textAlign: "right" },
  docSubtitle: { fontSize: 7, color: "#6B7280", letterSpacing: 0.6, textAlign: "right", marginTop: 2 },

  infoBar: {
    flexDirection: "row",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 14,
  },
  infoCol: { flex: 1 },
  label: { fontSize: 6, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.5, marginBottom: 3 },
  value: { fontSize: 8.5, fontWeight: 700 },

  receivedRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  receivedName: { fontSize: 10.5, fontWeight: 700 },
  receivedCode: { fontSize: 7.5, color: "#6B7280", marginTop: 2 },
  qr: { width: 74, height: 74 },

  refRow: {
    flexDirection: "row",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  refCol: { width: "52%" },

  amountRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  amountValue: { fontSize: 19, fontWeight: 700, color: "#16A34A", marginTop: 4 },
  receivedBy: { fontSize: 8.5, fontWeight: 700, textAlign: "right" },

  allocBlock: { marginTop: 16 },
  allocHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#D1D5DB",
    paddingBottom: 5,
  },
  allocTh: { fontSize: 6.3, fontWeight: 700, color: "#6B7280", letterSpacing: 0.3 },
  allocRow: {
    flexDirection: "row",
    paddingVertical: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: "#F3F4F6",
  },
  allocTd: { fontSize: 8 },
  allocTotalRow: { flexDirection: "row", paddingTop: 6, borderTopWidth: 1, borderTopColor: "#111111", marginTop: 2 },
  creditNote: { fontSize: 7.5, color: "#2563EB", marginTop: 8 },

  signBlock: { marginTop: 46, alignItems: "flex-end" },
  signLine: { width: 190, borderTopWidth: 0.8, borderTopColor: "#9CA3AF", marginBottom: 4 },
  signLabel: { fontSize: 7.5, fontWeight: 700, textAlign: "right" },
  signCompany: { fontSize: 7, color: "#6B7280", textAlign: "right", marginTop: 1 },

  thankYou: {
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: 2.4,
    textAlign: "center",
    marginTop: 26,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
  },

  footerBar: { flexDirection: "row", marginTop: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#E5E7EB" },
  footerCol: { width: "25%", paddingRight: 10 },
  footerColLabel: { fontSize: 5.3, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, marginBottom: 2 },
  footerColValue: { fontSize: 6.6, color: "#111111" },
});

export function ReceiptDocument({ data }: { data: ReceiptPdfData }) {
  const invoiceNumbers = data.allocations.length
    ? data.allocations.map((a) => a.invoiceNumber).join(", ")
    : "—";

  return (
    <Document title={data.receiptNumber}>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>YOUR INTERNATIONAL TRAVEL PARTNER</Text>
          </BrandLockup>
          <View>
            <Text style={styles.docTitle}>RECEIPT.</Text>
            <Text style={styles.docSubtitle}>OFFICIAL RECEIPT</Text>
          </View>
        </View>

        {/* Receipt meta */}
        <View style={styles.infoBar}>
          <View style={styles.infoCol}>
            <Text style={styles.label}>RECEIPT NO.</Text>
            <Text style={styles.value}>{data.receiptNumber}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>PAYMENT NO.</Text>
            <Text style={styles.value}>{data.paymentNumber}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>PAYMENT DATE</Text>
            <Text style={styles.value}>{fmtDate(data.paymentDate)}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>PAYMENT METHOD</Text>
            <Text style={styles.value}>{data.paymentMethod}</Text>
          </View>
        </View>

        {/* Received from + QR */}
        <View style={styles.receivedRow}>
          <View>
            <Text style={styles.label}>RECEIVED FROM</Text>
            <Text style={styles.receivedName}>{data.customerName}</Text>
            {data.customerCode ? <Text style={styles.receivedCode}>{data.customerCode}</Text> : null}
          </View>
          {data.qrDataUrl ? <Image style={styles.qr} src={data.qrDataUrl} /> : null}
        </View>

        {/* Invoice + reference */}
        <View style={styles.refRow}>
          <View style={styles.refCol}>
            <Text style={styles.label}>INVOICE NUMBER(S)</Text>
            <Text style={styles.value}>{invoiceNumbers}</Text>
          </View>
          <View style={styles.refCol}>
            <Text style={styles.label}>REFERENCE NUMBER</Text>
            <Text style={styles.value}>
              {[data.bank, data.referenceNumber].filter(Boolean).join(" ") || "—"}
            </Text>
          </View>
        </View>

        {/* Amount */}
        <View style={styles.amountRow}>
          <View>
            <Text style={styles.label}>AMOUNT PAID</Text>
            <Text style={styles.amountValue}>{fmtMoney(data.amount)}</Text>
          </View>
          <View>
            <Text style={[styles.label, { textAlign: "right" }]}>RECEIVED BY</Text>
            <Text style={styles.receivedBy}>{data.receivedBy}</Text>
          </View>
        </View>

        {/* Set-off breakdown — only when the receipt touches invoices */}
        {data.allocations.length > 0 && (
          <View style={styles.allocBlock}>
            <View style={styles.allocHeader}>
              <Text style={[styles.allocTh, { width: "70%" }]}>INVOICE SET-OFF</Text>
              <Text style={[styles.allocTh, { width: "30%", textAlign: "right" }]}>AMOUNT APPLIED</Text>
            </View>
            {data.allocations.map((a, i) => (
              <View style={styles.allocRow} key={i}>
                <Text style={[styles.allocTd, { width: "70%" }]}>{a.invoiceNumber}</Text>
                <Text style={[styles.allocTd, { width: "30%", textAlign: "right" }]}>
                  {a.amountApplied.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
              </View>
            ))}
            <View style={styles.allocTotalRow}>
              <Text style={[styles.allocTd, { width: "70%", fontWeight: 700 }]}>TOTAL SET OFF</Text>
              <Text style={[styles.allocTd, { width: "30%", textAlign: "right", fontWeight: 700 }]}>
                {data.allocatedAmount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Text>
            </View>
          </View>
        )}

        {data.unallocatedAmount > 0.009 && (
          <Text style={styles.creditNote}>
            Unapplied amount of {fmtMoney(data.unallocatedAmount)} has been carried to the customer credit
            account and is available against future invoices.
          </Text>
        )}

        {/* Signature */}
        <View style={styles.signBlock}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Authorised Signatory</Text>
          <Text style={styles.signCompany}>Aeronaut Travels (Pvt) Ltd</Text>
        </View>

        <Text style={styles.thankYou}>THANK YOU FOR YOUR PAYMENT</Text>

        {/* Footer */}
        <View style={styles.footerBar}>
          <View style={styles.footerCol}>
            <Text style={styles.footerColLabel}>ADDRESS</Text>
            <Text style={styles.footerColValue}>759/1/1 Kanthi Mawatha, Hunupitiya, Wattala</Text>
          </View>
          <View style={styles.footerCol}>
            <Text style={styles.footerColLabel}>PHONE</Text>
            <Text style={styles.footerColValue}>+94 114 27 37 27</Text>
          </View>
          <View style={styles.footerCol}>
            <Text style={styles.footerColLabel}>EMAIL</Text>
            <Text style={styles.footerColValue}>aeronauttravels@gmail.com</Text>
          </View>
          <View style={styles.footerCol}>
            <Text style={styles.footerColLabel}>WEB</Text>
            <Text style={styles.footerColValue}>www.aeronauttravels.lk</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
