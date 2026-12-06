import { Document, Page, View, Text, Image, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

export type ChequePdfData = {
  chequeRef: string;
  flowType: string; // Receivable | Payable
  counterpartyType: string;
  counterpartyName: string;
  chequeLeafNumber: string;
  issuingBank: string;
  bankBranch: string | null;
  amount: number;
  issueDate: string;
  chequeDate: string;
  alertWindowDays: number;
  invoiceNumber: string | null;
  memo: string | null;
  remark: string | null;
  status: string;
  clearedOn: string | null;
  bouncedOn: string | null;
  bounceReason: string | null;
  daysToClearing: number;
  ageLabel: string;
  qrDataUrl?: string | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 2026-07-29 -> 29 Jul 2026 */
function fmtDate(value: string | null) {
  if (!value) return "—";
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
  docTitle: { fontSize: 22, fontWeight: 700, letterSpacing: 0.5, textAlign: "right" },
  docSubtitle: { fontSize: 7, color: "#6B7280", letterSpacing: 0.6, textAlign: "right", marginTop: 2 },

  infoBar: {
    flexDirection: "row",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 14,
  },
  infoCol: { flex: 1, paddingRight: 6 },
  label: { fontSize: 6, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.5, marginBottom: 3 },
  value: { fontSize: 8.5, fontWeight: 700 },

  partyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  partyName: { fontSize: 10.5, fontWeight: 700 },
  partyCode: { fontSize: 7.5, color: "#6B7280", marginTop: 2 },
  qr: { width: 74, height: 74 },

  refRow: {
    flexDirection: "row",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  refCol: { width: "34%", paddingRight: 8 },

  amountRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  amountValue: { fontSize: 19, fontWeight: 700, color: "#16A34A", marginTop: 4 },
  amountValueOut: { fontSize: 19, fontWeight: 700, color: "#B91C1C", marginTop: 4 },
  statusValue: { fontSize: 8.5, fontWeight: 700, textAlign: "right" },

  block: {
    marginTop: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
  },
  blockTitle: { fontSize: 6.3, fontWeight: 700, color: "#6B7280", letterSpacing: 0.5, marginBottom: 5 },
  blockText: { fontSize: 8, lineHeight: 1.5 },
  alertText: { fontSize: 7.5, color: "#2563EB", marginTop: 8 },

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

export function ChequeDocument({ data }: { data: ChequePdfData }) {
  const inflow = data.flowType === "Receivable";
  const title = inflow ? "CHEQUE RECEIVED." : "CHEQUE ISSUED.";
  const subtitle = inflow ? "POST-DATED CHEQUE ACKNOWLEDGMENT" : "POST-DATED CHEQUE ADVICE";
  const partyLabel = inflow ? "RECEIVED FROM" : "ISSUED TO";
  const amountLabel = inflow ? "CHEQUE AMOUNT RECEIVED" : "CHEQUE AMOUNT ISSUED";
  const open_ = data.status === "Pending" || data.status === "Presented";

  return (
    <Document title={`Cheque ${inflow ? "Received" : "Issued"} ${data.chequeRef}`}>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>YOUR INTERNATIONAL TRAVEL PARTNER</Text>
          </BrandLockup>
          <View>
            <Text style={styles.docTitle}>{title}</Text>
            <Text style={styles.docSubtitle}>{subtitle}</Text>
          </View>
        </View>

        {/* Cheque meta */}
        <View style={styles.infoBar}>
          <View style={styles.infoCol}>
            <Text style={styles.label}>CHEQUE REF.</Text>
            <Text style={styles.value}>{data.chequeRef}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>CHEQUE LEAF NO.</Text>
            <Text style={styles.value}>{data.chequeLeafNumber}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>ISSUING BANK</Text>
            <Text style={styles.value}>{data.issuingBank}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>CHEQUE DATE</Text>
            <Text style={styles.value}>{fmtDate(data.chequeDate)}</Text>
          </View>
        </View>

        {/* Counterparty + QR */}
        <View style={styles.partyRow}>
          <View>
            <Text style={styles.label}>{partyLabel}</Text>
            <Text style={styles.partyName}>{data.counterpartyName}</Text>
            <Text style={styles.partyCode}>
              {[data.counterpartyType, data.bankBranch ? `Branch: ${data.bankBranch}` : null]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          {data.qrDataUrl ? <Image style={styles.qr} src={data.qrDataUrl} /> : null}
        </View>

        {/* Dates + invoice */}
        <View style={styles.refRow}>
          <View style={styles.refCol}>
            <Text style={styles.label}>ISSUE DATE</Text>
            <Text style={styles.value}>{fmtDate(data.issueDate)}</Text>
          </View>
          <View style={styles.refCol}>
            <Text style={styles.label}>POST-DATED DUE DATE</Text>
            <Text style={styles.value}>{fmtDate(data.chequeDate)}</Text>
          </View>
          <View style={styles.refCol}>
            <Text style={styles.label}>INVOICE NUMBER</Text>
            <Text style={styles.value}>{data.invoiceNumber || "—"}</Text>
          </View>
        </View>

        {/* Amount + status */}
        <View style={styles.amountRow}>
          <View>
            <Text style={styles.label}>{amountLabel}</Text>
            <Text style={inflow ? styles.amountValue : styles.amountValueOut}>{fmtMoney(data.amount)}</Text>
          </View>
          <View>
            <Text style={[styles.label, { textAlign: "right" }]}>CHEQUE STATUS</Text>
            <Text style={styles.statusValue}>{data.status.toUpperCase()}</Text>
            {data.ageLabel !== data.status ? (
              <Text style={[styles.partyCode, { textAlign: "right" }]}>{data.ageLabel}</Text>
            ) : null}
          </View>
        </View>

        {/* Clearing watch */}
        <View style={styles.block}>
          <Text style={styles.blockTitle}>CLEARING CONTROL</Text>
          <Text style={styles.blockText}>
            {open_
              ? `Days to clearing: ${data.daysToClearing} · `
              : ""}
            Automated alert window: {data.alertWindowDays} day
            {data.alertWindowDays === 1 ? "" : "s"} before the cheque date.
          </Text>
          {data.clearedOn ? (
            <Text style={styles.blockText}>Cleared on {fmtDate(data.clearedOn)}.</Text>
          ) : null}
          {data.bouncedOn ? (
            <Text style={styles.blockText}>
              Returned on {fmtDate(data.bouncedOn)}
              {data.bounceReason ? ` — ${data.bounceReason}` : ""}.
            </Text>
          ) : null}
          {data.invoiceNumber && inflow ? (
            <Text style={styles.alertText}>
              {data.status === "Cleared"
                ? `This cheque has been set off against invoice ${data.invoiceNumber}.`
                : `On clearing, this cheque is automatically set off against invoice ${data.invoiceNumber}.`}
            </Text>
          ) : null}
        </View>

        {/* Memo + remark */}
        {(data.memo || data.remark) && (
          <View style={styles.block}>
            {data.memo ? (
              <>
                <Text style={styles.blockTitle}>TRANSACTION MEMO / INTERNAL REFERENCE</Text>
                <Text style={styles.blockText}>{data.memo}</Text>
              </>
            ) : null}
            {data.remark ? (
              <>
                <Text style={[styles.blockTitle, { marginTop: data.memo ? 8 : 0 }]}>REMARK</Text>
                <Text style={styles.blockText}>{data.remark}</Text>
              </>
            ) : null}
          </View>
        )}

        {/* Signature */}
        <View style={styles.signBlock}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Authorised Signatory</Text>
          <Text style={styles.signCompany}>Aeronaut Travels (Pvt) Ltd</Text>
        </View>

        <Text style={styles.thankYou}>THANK YOU FOR YOUR BUSINESS</Text>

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
