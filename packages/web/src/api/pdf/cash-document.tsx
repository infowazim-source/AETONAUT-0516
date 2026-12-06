import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

export type CashDocumentData = {
  documentNumber: string;
  direction: string;
  date: string;
  referenceCode: string | null;
  linkedModule: string | null;
  linkedRecordNumber: string | null;
  counterpartyType: string | null;
  counterpartyName: string | null;
  amount: number;
  paymentMethod: string;
  account: string | null;
  category: string | null;
  remarks: string | null;
  attachmentName: string | null;
  status: string;
  createdBy: string | null;
  updatedBy: string | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDate(value: string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function fmtMoney(n: number) {
  return `LKR ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function under1000(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${under1000(n % 100)}` : ""}`;
}

/** 12345.5 -> "Twelve Thousand Three Hundred Forty Five and 50/100" */
function amountInWords(value: number) {
  const whole = Math.floor(Math.abs(value));
  const cents = Math.round((Math.abs(value) - whole) * 100);
  if (whole === 0) return `Zero and ${String(cents).padStart(2, "0")}/100`;
  const units: [number, string][] = [
    [10000000, "Crore"],
    [100000, "Lakh"],
    [1000, "Thousand"],
  ];
  let rest = whole;
  const parts: string[] = [];
  for (const [factor, name] of units) {
    const q = Math.floor(rest / factor);
    if (q > 0) {
      parts.push(`${under1000(q)} ${name}`);
      rest -= q * factor;
    }
  }
  if (rest > 0) parts.push(under1000(rest));
  return `${parts.join(" ")} and ${String(cents).padStart(2, "0")}/100`;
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
  infoCol: { flex: 1 },
  label: { fontSize: 6, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.5, marginBottom: 3 },
  value: { fontSize: 8.5, fontWeight: 700 },

  partyRow: {
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  partyName: { fontSize: 10.5, fontWeight: 700 },
  partyMeta: { fontSize: 7.5, color: "#6B7280", marginTop: 2 },

  gridRow: {
    flexDirection: "row",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  gridCol: { width: "25%", paddingRight: 8 },

  amountRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  amountValueIn: { fontSize: 19, fontWeight: 700, color: "#16A34A", marginTop: 4 },
  amountValueOut: { fontSize: 19, fontWeight: 700, color: "#DC2626", marginTop: 4 },
  words: { fontSize: 7.5, color: "#6B7280", marginTop: 6, maxWidth: 330 },
  statusBadge: { fontSize: 8.5, fontWeight: 700, textAlign: "right" },

  remarkBlock: {
    marginTop: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
  },
  remarkText: { fontSize: 8, marginTop: 4 },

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

  footerBar: {
    position: "absolute",
    left: 34,
    right: 34,
    bottom: 26,
    flexDirection: "row",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
  },
  footerCol: { flex: 1, paddingRight: 8 },
  footerColLabel: { fontSize: 5.5, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.6 },
  footerColValue: { fontSize: 6.8, marginTop: 2 },
});

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.gridCol}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

export function CashDocument({ data }: { data: CashDocumentData }) {
  const isOut = data.direction === "out";
  const title = isOut ? "PAYMENT VOUCHER" : "RECEIPT";
  const partyLabel = isOut ? "PAID TO" : "RECEIVED FROM";

  return (
    <Document title={`${data.documentNumber} — ${title}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>IATA ACCREDITED TRAVEL AGENT</Text>
          </BrandLockup>
          <View>
            <Text style={styles.docTitle}>{title}</Text>
            <Text style={styles.docSubtitle}>{isOut ? "CASH OUTFLOW" : "CASH INFLOW"}</Text>
          </View>
        </View>

        <View style={styles.infoBar}>
          <View style={styles.infoCol}>
            <Text style={styles.label}>{isOut ? "VOUCHER NO." : "RECEIPT NO."}</Text>
            <Text style={styles.value}>{data.documentNumber}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>DATE</Text>
            <Text style={styles.value}>{fmtDate(data.date)}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>CATEGORY</Text>
            <Text style={styles.value}>{data.category || "-"}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.label}>ISSUED BY</Text>
            <Text style={styles.value}>{data.createdBy || "Admin User"}</Text>
          </View>
        </View>

        <View style={styles.partyRow}>
          <Text style={styles.label}>{partyLabel}</Text>
          <Text style={styles.partyName}>{data.counterpartyName || "-"}</Text>
          <Text style={styles.partyMeta}>{data.counterpartyType || "Counterparty"}</Text>
        </View>

        <View style={styles.gridRow}>
          <Field label="PAYMENT METHOD" value={data.paymentMethod || "-"} />
          <Field label="BANK / CASH ACCOUNT" value={data.account || "-"} />
          <Field label="REFERENCE CODE" value={data.referenceCode || "-"} />
          <Field
            label="LINKED RECORD"
            value={
              data.linkedRecordNumber
                ? `${data.linkedModule || "Linked"} · ${data.linkedRecordNumber}`
                : data.linkedModule || "Manual Entry"
            }
          />
        </View>

        <View style={styles.amountRow}>
          <View>
            <Text style={styles.label}>{isOut ? "AMOUNT PAID" : "AMOUNT RECEIVED"}</Text>
            <Text style={isOut ? styles.amountValueOut : styles.amountValueIn}>
              {fmtMoney(data.amount)}
            </Text>
            <Text style={styles.words}>Sri Lankan Rupees {amountInWords(data.amount)} only.</Text>
          </View>
          <View>
            <Text style={styles.label}>STATUS</Text>
            <Text style={styles.statusBadge}>{(data.status || "Posted").toUpperCase()}</Text>
          </View>
        </View>

        {(data.remarks || data.attachmentName) && (
          <View style={styles.remarkBlock}>
            <Text style={styles.label}>REMARKS / PURPOSE</Text>
            <Text style={styles.remarkText}>{data.remarks || "-"}</Text>
            {data.attachmentName ? (
              <Text style={styles.partyMeta}>Attachment on file: {data.attachmentName}</Text>
            ) : null}
          </View>
        )}

        <View style={styles.signBlock}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Authorised Signatory</Text>
          <Text style={styles.signCompany}>Aeronaut Travels (Pvt) Ltd</Text>
        </View>

        <Text style={styles.thankYou}>
          {isOut ? "PAYMENT VOUCHER — OFFICE COPY" : "THANK YOU FOR YOUR PAYMENT"}
        </Text>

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
