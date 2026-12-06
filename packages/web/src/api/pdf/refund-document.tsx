import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

export type RefundTax = { taxCode: string; amount: number };
export type RefundTimelineRow = { stage: string; staff: string; note: string | null; createdAt: Date | string };
export type RefundDocRow = { name: string; size: number; category: string | null };

export type RefundPdfData = {
  refundNo: string;
  status: string;
  requestDate: string;
  customerName: string | null;
  customerType: string | null;
  servicingAgent: string | null;
  contactNumber: string | null;
  email: string | null;
  ticketIssueDate: string | null;
  outboundDate: string | null;
  sector: string | null;
  cos: string | null;
  ticketUtilization: string | null;
  validatingAirline: string | null;
  gdsPnr: string | null;
  airlinePnr: string | null;
  passengerName: string | null;
  ticketNumber: string | null;
  couponsToRefund: string | null;
  conjunctionTickets: string | null;
  refundType: string | null;
  filingChannel: string | null;
  refundMethod: string | null;
  expectedRefund: number;
  refundReason: string | null;
  internalRemarks: string | null;
  originalBaseFare: number;
  originalTax: number;
  originalTicketValue: number;
  usedBaseFare: number;
  usedTax: number;
  usedTicketValue: number;
  airlinePenalty: number;
  serviceFee: number;
  adminCharge: number;
  bspFee: number;
  refundBaseFare: number;
  refundTax: number;
  deductions: number;
  totalRefund: number;
  actualRefund: number;
  approvalManager: string | null;
  approvalStatus: string;
  approvalDate: string | null;
  approvalComments: string | null;
  approvedBy: string | null;
  creditNoteNumber: string | null;
  refundVoucherNumber: string | null;
  journalNumber: string | null;
  bankReference: string | null;
  refundDate: string | null;
  paymentMethod: string | null;
  preparedBy: string;
  originalTaxes: RefundTax[];
  usedTaxes: RefundTax[];
  documents: RefundDocRow[];
  timeline: RefundTimelineRow[];
};

export type RefundPdfKind = "form" | "credit-note" | "acknowledgment" | "acknowledgment-customer";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** DDMMMYY — e.g. 12AUG26 */
function shortDate(d: Date) {
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(-2)}`;
}

function fmtDate(value?: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return shortDate(d);
}

function fmtDateTime(value: Date | string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return `${shortDate(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const n2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lkr = (n: number) => `LKR ${n2(n)}`;

const styles = StyleSheet.create({
  page: { padding: 34, paddingBottom: 70, fontSize: 8.5, fontFamily: "Helvetica", color: "#111111" },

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
  docTitle: { fontSize: 20, fontWeight: 700, letterSpacing: 0.5, textAlign: "right" },
  docSubtitle: { fontSize: 7, color: "#6B7280", letterSpacing: 0.6, textAlign: "right", marginTop: 2 },

  infoBar: {
    flexDirection: "row",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  infoCol: { flex: 1, paddingRight: 8 },
  label: { fontSize: 6, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.5, marginBottom: 3 },
  value: { fontSize: 8.5, fontWeight: 700 },

  sectionTitle: {
    fontSize: 7,
    fontWeight: 700,
    letterSpacing: 1.1,
    color: "#374151",
    marginBottom: 6,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  block: { marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell25: { width: "25%", paddingRight: 8, marginBottom: 8 },
  cell33: { width: "33.33%", paddingRight: 8, marginBottom: 8 },
  cell50: { width: "50%", paddingRight: 8, marginBottom: 8 },

  twoCol: { flexDirection: "row", marginBottom: 12 },
  card: { flex: 1, borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 4, padding: 10 },
  cardGap: { width: 10 },
  cardTitle: { fontSize: 7.5, fontWeight: 700, letterSpacing: 0.8, marginBottom: 6 },

  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  rowLabel: { fontSize: 7.5, color: "#6B7280" },
  rowValue: { fontSize: 8, fontWeight: 700 },
  rowDivider: { borderTopWidth: 0.7, borderTopColor: "#E5E7EB", marginTop: 5, paddingTop: 5 },

  tableHead: {
    flexDirection: "row",
    borderBottomWidth: 0.8,
    borderBottomColor: "#9CA3AF",
    paddingBottom: 3,
    marginBottom: 3,
  },
  th: { fontSize: 6, fontWeight: 700, color: "#6B7280", letterSpacing: 0.6 },
  tr: { flexDirection: "row", paddingVertical: 2, borderBottomWidth: 0.4, borderBottomColor: "#F3F4F6" },
  td: { fontSize: 7.5 },

  summaryPanel: { borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 4, padding: 10, marginBottom: 12 },
  grand: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#111111",
    marginTop: 6,
    paddingTop: 6,
  },
  grandLabel: { fontSize: 9, fontWeight: 700, letterSpacing: 0.6 },
  grandValue: { fontSize: 14, fontWeight: 700, color: "#16A34A" },

  note: { fontSize: 7.5, color: "#6B7280", marginTop: 3 },
  bodyText: { fontSize: 8.5, lineHeight: 1.5 },

  signRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 34 },
  signBox: { width: "45%" },
  signLine: { borderTopWidth: 0.8, borderTopColor: "#9CA3AF", marginBottom: 4 },
  signLabel: { fontSize: 7.5, fontWeight: 700 },
  signCompany: { fontSize: 7, color: "#6B7280", marginTop: 1 },

  banner: {
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: 2.4,
    textAlign: "center",
    marginTop: 22,
    paddingTop: 12,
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

function Cell({ label, value, width = "cell25" }: { label: string; value: string; width?: "cell25" | "cell33" | "cell50" }) {
  return (
    <View style={styles[width]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value || "-"}</Text>
    </View>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, bold ? { fontSize: 9 } : {}]}>{value}</Text>
    </View>
  );
}

function TaxTable({ rows, total, title }: { rows: RefundTax[]; total: number; title: string }) {
  return (
    <View>
      <View style={styles.tableHead}>
        <Text style={[styles.th, { width: "55%" }]}>TAX CODE</Text>
        <Text style={[styles.th, { width: "45%", textAlign: "right" }]}>AMOUNT</Text>
      </View>
      {rows.length === 0 ? (
        <Text style={styles.note}>No tax lines recorded.</Text>
      ) : (
        rows.map((t, i) => (
          <View style={styles.tr} key={i}>
            <Text style={[styles.td, { width: "55%" }]}>{t.taxCode || "-"}</Text>
            <Text style={[styles.td, { width: "45%", textAlign: "right" }]}>{n2(t.amount)}</Text>
          </View>
        ))
      )}
      <View style={styles.rowDivider}>
        <Line label={title} value={n2(total)} />
      </View>
    </View>
  );
}

function Footer() {
  return (
    <View style={styles.footerBar} fixed>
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
  );
}

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.headerRow}>
      <BrandLockup>
        <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
        <Text style={styles.tagline}>IATA ACCREDITED TRAVEL AGENT</Text>
      </BrandLockup>
      <View>
        <Text style={styles.docTitle}>{title}</Text>
        <Text style={styles.docSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */

function RefundForm({ d }: { d: RefundPdfData }) {
  return (
    <Page size="A4" style={styles.page}>
      <Header title="REFUND APPLICATION" subtitle={`REFUND NO. ${d.refundNo}`} />

      <View style={styles.infoBar}>
        <View style={styles.infoCol}>
          <Text style={styles.label}>REFUND NO.</Text>
          <Text style={styles.value}>{d.refundNo}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>REQUEST DATE</Text>
          <Text style={styles.value}>{fmtDate(d.requestDate)}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>STATUS</Text>
          <Text style={styles.value}>{d.status.toUpperCase()}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>PREPARED BY</Text>
          <Text style={styles.value}>{d.preparedBy}</Text>
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>1 · CUSTOMER INFORMATION</Text>
        <View style={styles.grid}>
          <Cell label="CUSTOMER NAME" value={d.customerName ?? "-"} />
          <Cell label="CUSTOMER TYPE" value={d.customerType ?? "-"} />
          <Cell label="SERVICING AGENT" value={d.servicingAgent ?? "-"} />
          <Cell label="CONTACT NUMBER" value={d.contactNumber ?? "-"} />
          <Cell label="EMAIL ADDRESS" value={d.email ?? "-"} width="cell50" />
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>2 · TICKET &amp; GDS INFORMATION</Text>
        <View style={styles.grid}>
          <Cell label="TICKET ISSUE DATE" value={fmtDate(d.ticketIssueDate)} />
          <Cell label="OUTBOUND TRAVEL DATE" value={fmtDate(d.outboundDate)} />
          <Cell label="SECTOR" value={d.sector ?? "-"} />
          <Cell label="CLASS OF SERVICE" value={d.cos ?? "-"} />
          <Cell label="TICKET UTILIZATION" value={d.ticketUtilization ?? "-"} />
          <Cell label="VALIDATING AIRLINE" value={d.validatingAirline ?? "-"} />
          <Cell label="GDS PNR" value={d.gdsPnr ?? "-"} />
          <Cell label="AIRLINE PNR" value={d.airlinePnr ?? "-"} />
          <Cell label="PASSENGER NAME" value={d.passengerName ?? "-"} />
          <Cell label="TICKET NUMBER" value={d.ticketNumber ?? "-"} />
          <Cell label="COUPONS TO REFUND" value={d.couponsToRefund ?? "-"} />
          <Cell label="CONJUNCTION TICKETS" value={d.conjunctionTickets ?? "-"} />
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>3 · REFUND CLASSIFICATION</Text>
        <View style={styles.grid}>
          <Cell label="REFUND TYPE" value={d.refundType ?? "-"} />
          <Cell label="FILING CHANNEL / SUPPLIER" value={d.filingChannel ?? "-"} />
          <Cell label="REFUND RE-ISSUE METHOD" value={d.refundMethod ?? "-"} />
          <Cell label="EXPECTED REFUND" value={lkr(d.expectedRefund)} />
          <Cell label="REFUND REASON" value={d.refundReason ?? "-"} width="cell50" />
          <Cell label="INTERNAL REMARKS" value={d.internalRemarks ?? "-"} width="cell50" />
        </View>
      </View>

      <Text style={styles.sectionTitle}>4 · REFUND CALCULATION</Text>
      <View style={styles.twoCol}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>ORIGINAL FARE</Text>
          <Line label="Original Base Fare" value={n2(d.originalBaseFare)} />
          <View style={{ height: 4 }} />
          <TaxTable rows={d.originalTaxes} total={d.originalTax} title="Original Total Tax" />
          <View style={styles.rowDivider}>
            <Line label="Original Ticket Value" value={n2(d.originalTicketValue)} bold />
          </View>
        </View>
        <View style={styles.cardGap} />
        <View style={styles.card}>
          <Text style={styles.cardTitle}>USED FARE</Text>
          <Line label="Used Base Fare" value={n2(d.usedBaseFare)} />
          <View style={{ height: 4 }} />
          <TaxTable rows={d.usedTaxes} total={d.usedTax} title="Used Total Tax" />
          <View style={styles.rowDivider}>
            <Line label="Used Ticket Value" value={n2(d.usedTicketValue)} bold />
          </View>
        </View>
      </View>

      <View style={styles.summaryPanel}>
        <Text style={styles.cardTitle}>REFUND CALCULATION SUMMARY</Text>
        <Line label="Refund Base Fare (Original less Used)" value={n2(d.refundBaseFare)} />
        <Line label="Refund Tax (Original less Used)" value={n2(d.refundTax)} />
        <View style={styles.rowDivider}>
          <Line label="Airline Penalty" value={n2(d.airlinePenalty)} />
          <Line label="Refund Service Fee" value={n2(d.serviceFee)} />
          <Line label="Admin Charge" value={n2(d.adminCharge)} />
          <Line label="BSP Refund Fee" value={n2(d.bspFee)} />
          <Line label="Total Deductions" value={n2(d.deductions)} bold />
        </View>
        <View style={styles.grand}>
          <Text style={styles.grandLabel}>TOTAL REFUND PAYABLE</Text>
          <Text style={styles.grandValue}>{lkr(d.totalRefund)}</Text>
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>5 · SUPPORTING DOCUMENTS</Text>
        {d.documents.length === 0 ? (
          <Text style={styles.note}>No supporting documents attached.</Text>
        ) : (
          d.documents.map((doc, i) => (
            <View style={styles.tr} key={i}>
              <Text style={[styles.td, { width: "55%" }]}>{doc.name}</Text>
              <Text style={[styles.td, { width: "30%" }]}>{doc.category ?? "-"}</Text>
              <Text style={[styles.td, { width: "15%", textAlign: "right" }]}>{Math.max(1, Math.round(doc.size / 1024))} KB</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>APPROVAL &amp; FINANCE</Text>
        <View style={styles.grid}>
          <Cell label="MANAGER" value={d.approvalManager ?? "-"} />
          <Cell label="APPROVAL STATUS" value={d.approvalStatus} />
          <Cell label="APPROVAL DATE" value={fmtDate(d.approvalDate)} />
          <Cell label="APPROVED BY" value={d.approvedBy ?? "-"} />
          <Cell label="CREDIT NOTE NO." value={d.creditNoteNumber ?? "-"} />
          <Cell label="REFUND VOUCHER NO." value={d.refundVoucherNumber ?? "-"} />
          <Cell label="JOURNAL NO." value={d.journalNumber ?? "-"} />
          <Cell label="BANK REFERENCE" value={d.bankReference ?? "-"} />
          <Cell label="REFUND DATE" value={fmtDate(d.refundDate)} />
          <Cell label="PAYMENT METHOD" value={d.paymentMethod ?? d.refundMethod ?? "-"} />
          <Cell label="ACTUAL REFUND" value={lkr(d.actualRefund)} />
          <Cell label="APPROVAL COMMENTS" value={d.approvalComments ?? "-"} />
        </View>
      </View>

      <View style={styles.signRow}>
        <View style={styles.signBox}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Prepared By — {d.preparedBy}</Text>
          <Text style={styles.signCompany}>Aeronaut Travels (Pvt) Ltd</Text>
        </View>
        <View style={styles.signBox}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Authorised Signatory</Text>
          <Text style={styles.signCompany}>Aeronaut Travels (Pvt) Ltd</Text>
        </View>
      </View>

      <Text style={styles.banner}>REFUND APPLICATION — OFFICE COPY</Text>
      <Footer />
    </Page>
  );
}

function CreditNote({ d }: { d: RefundPdfData }) {
  return (
    <Page size="A4" style={styles.page}>
      <Header title="CREDIT NOTE" subtitle={d.creditNoteNumber ? `NO. ${d.creditNoteNumber}` : "PENDING ISSUE"} />

      <View style={styles.infoBar}>
        <View style={styles.infoCol}>
          <Text style={styles.label}>CREDIT NOTE NO.</Text>
          <Text style={styles.value}>{d.creditNoteNumber ?? "-"}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>DATE</Text>
          <Text style={styles.value}>{fmtDate(d.refundDate || d.approvalDate || d.requestDate)}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>AGAINST REFUND</Text>
          <Text style={styles.value}>{d.refundNo}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>JOURNAL NO.</Text>
          <Text style={styles.value}>{d.journalNumber ?? "-"}</Text>
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>CREDITED TO</Text>
        <Text style={[styles.value, { fontSize: 10.5 }]}>{d.customerName ?? "-"}</Text>
        <Text style={styles.note}>
          {[d.customerType, d.contactNumber, d.email].filter(Boolean).join("  ·  ") || "Customer"}
        </Text>
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>CREDIT DETAIL</Text>
        <View style={styles.tableHead}>
          <Text style={[styles.th, { width: "16%" }]}>TICKET NO</Text>
          <Text style={[styles.th, { width: "22%" }]}>PASSENGER</Text>
          <Text style={[styles.th, { width: "16%" }]}>SECTOR</Text>
          <Text style={[styles.th, { width: "14%" }]}>AIRLINE</Text>
          <Text style={[styles.th, { width: "16%" }]}>REFUND TYPE</Text>
          <Text style={[styles.th, { width: "16%", textAlign: "right" }]}>AMOUNT</Text>
        </View>
        <View style={styles.tr}>
          <Text style={[styles.td, { width: "16%" }]}>{d.ticketNumber ?? "-"}</Text>
          <Text style={[styles.td, { width: "22%" }]}>{d.passengerName ?? "-"}</Text>
          <Text style={[styles.td, { width: "16%" }]}>{d.sector ?? "-"}</Text>
          <Text style={[styles.td, { width: "14%" }]}>{d.validatingAirline ?? "-"}</Text>
          <Text style={[styles.td, { width: "16%" }]}>{d.refundType ?? "-"}</Text>
          <Text style={[styles.td, { width: "16%", textAlign: "right" }]}>{n2(d.refundBaseFare + d.refundTax)}</Text>
        </View>
      </View>

      <View style={styles.summaryPanel}>
        <Line label="Refund Base Fare" value={n2(d.refundBaseFare)} />
        <Line label="Refund Tax" value={n2(d.refundTax)} />
        <Line label="Less — Airline Penalty" value={`(${n2(d.airlinePenalty)})`} />
        <Line label="Less — Service Fee" value={`(${n2(d.serviceFee)})`} />
        <Line label="Less — Admin Charge" value={`(${n2(d.adminCharge)})`} />
        <Line label="Less — BSP Refund Fee" value={`(${n2(d.bspFee)})`} />
        <View style={styles.grand}>
          <Text style={styles.grandLabel}>CREDIT VALUE</Text>
          <Text style={styles.grandValue}>{lkr(d.actualRefund || d.totalRefund)}</Text>
        </View>
      </View>

      <Text style={styles.bodyText}>
        This credit note has been raised against refund {d.refundNo} and applied to the customer account. Settlement
        method: {d.refundMethod ?? "-"}
        {d.bankReference ? `, bank reference ${d.bankReference}` : ""}.
      </Text>
      {d.refundReason ? <Text style={styles.note}>Reason: {d.refundReason}</Text> : null}

      <View style={styles.signRow}>
        <View style={styles.signBox}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Prepared By — {d.preparedBy}</Text>
        </View>
        <View style={styles.signBox}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Authorised Signatory</Text>
          <Text style={styles.signCompany}>Aeronaut Travels (Pvt) Ltd</Text>
        </View>
      </View>

      <Text style={styles.banner}>THANK YOU FOR YOUR BUSINESS</Text>
      <Footer />
    </Page>
  );
}

/**
 * Refund acknowledgment. The customer copy deliberately carries no money
 * figures — no EXPECTED REFUND, no TOTAL DEDUCTIONS, no NET REFUND — because
 * the settled amount is only confirmed once the carrier / BSP releases it.
 */
function Acknowledgment({ d, customerCopy = false }: { d: RefundPdfData; customerCopy?: boolean }) {
  return (
    <Page size="A4" style={styles.page}>
      <Header
        title="REFUND ACKNOWLEDGMENT"
        subtitle={`REFUND NO. ${d.refundNo}${customerCopy ? "  ·  CUSTOMER COPY" : ""}`}
      />

      <View style={styles.infoBar}>
        <View style={styles.infoCol}>
          <Text style={styles.label}>REFUND NO.</Text>
          <Text style={styles.value}>{d.refundNo}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>REQUEST DATE</Text>
          <Text style={styles.value}>{fmtDate(d.requestDate)}</Text>
        </View>
        <View style={styles.infoCol}>
          <Text style={styles.label}>CURRENT STATUS</Text>
          <Text style={styles.value}>{d.status.toUpperCase()}</Text>
        </View>
        <View style={styles.infoCol}>
          {customerCopy ? (
            <>
              <Text style={styles.label}>DOCUMENT</Text>
              <Text style={styles.value}>CUSTOMER COPY</Text>
            </>
          ) : (
            <>
              <Text style={styles.label}>EXPECTED REFUND</Text>
              <Text style={styles.value}>{lkr(d.totalRefund)}</Text>
            </>
          )}
        </View>
      </View>

      <Text style={styles.bodyText}>
        Dear {d.customerName ?? "Customer"}, we acknowledge receipt of your refund request for ticket{" "}
        {d.ticketNumber ?? "-"} ({d.passengerName ?? "-"}, {d.sector ?? "-"}) issued on {fmtDate(d.ticketIssueDate)}.
        The request has been logged under reference {d.refundNo} and is currently at the "{d.status}" stage. Airline
        refunds are subject to carrier rules and BSP settlement timelines.
      </Text>
      {customerCopy ? (
        <Text style={styles.note}>
          This is a customer copy confirming that your refund request has been received and registered. Refund values
          are not stated here — the final settled amount, along with any airline or service deductions, will be
          confirmed in writing once the carrier releases the refund through BSP.
        </Text>
      ) : null}

      <View style={{ height: 12 }} />
      <View style={styles.block}>
        <Text style={styles.sectionTitle}>REQUEST SUMMARY</Text>
        <View style={styles.grid}>
          <Cell label="PASSENGER" value={d.passengerName ?? "-"} />
          <Cell label="TICKET NUMBER" value={d.ticketNumber ?? "-"} />
          <Cell label="AIRLINE" value={d.validatingAirline ?? "-"} />
          <Cell label="SECTOR" value={d.sector ?? "-"} />
          <Cell label="REFUND TYPE" value={d.refundType ?? "-"} />
          <Cell label="REFUND METHOD" value={d.refundMethod ?? "-"} />
          {customerCopy ? (
            <>
              <Cell label="BOOKING REFERENCE" value={d.airlinePnr ?? d.gdsPnr ?? "-"} />
              <Cell label="TICKET ISSUE DATE" value={fmtDate(d.ticketIssueDate)} />
            </>
          ) : (
            <>
              <Cell label="TOTAL DEDUCTIONS" value={lkr(d.deductions)} />
              <Cell label="NET REFUND" value={lkr(d.totalRefund)} />
            </>
          )}
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.sectionTitle}>PROCESSING HISTORY</Text>
        <View style={styles.tableHead}>
          <Text style={[styles.th, { width: "30%" }]}>STAGE</Text>
          <Text style={[styles.th, { width: "26%" }]}>DATE &amp; TIME</Text>
          <Text style={[styles.th, { width: "20%" }]}>STAFF</Text>
          <Text style={[styles.th, { width: "24%" }]}>NOTE</Text>
        </View>
        {d.timeline.length === 0 ? (
          <Text style={styles.note}>No stage history recorded.</Text>
        ) : (
          d.timeline.map((t, i) => (
            <View style={styles.tr} key={i}>
              <Text style={[styles.td, { width: "30%" }]}>{t.stage}</Text>
              <Text style={[styles.td, { width: "26%" }]}>{fmtDateTime(t.createdAt)}</Text>
              <Text style={[styles.td, { width: "20%" }]}>{t.staff}</Text>
              <Text style={[styles.td, { width: "24%" }]}>{t.note ?? "-"}</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.signRow}>
        <View style={styles.signBox}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Customer Acknowledgment</Text>
        </View>
        <View style={styles.signBox}>
          <View style={styles.signLine} />
          <Text style={styles.signLabel}>Authorised Signatory</Text>
          <Text style={styles.signCompany}>Aeronaut Travels (Pvt) Ltd</Text>
        </View>
      </View>

      <Text style={styles.banner}>THANK YOU FOR TRAVELLING WITH AERONAUT</Text>
      <Footer />
    </Page>
  );
}

export function RefundDocument({ data, kind }: { data: RefundPdfData; kind: RefundPdfKind }) {
  const title =
    kind === "credit-note"
      ? `Credit Note — ${data.creditNoteNumber ?? data.refundNo}`
      : kind === "acknowledgment"
        ? `Refund Acknowledgment — ${data.refundNo}`
        : kind === "acknowledgment-customer"
          ? `Refund Acknowledgment (Customer Copy) — ${data.refundNo}`
          : `Refund Application — ${data.refundNo}`;
  return (
    <Document title={title}>
      {kind === "credit-note" ? (
        <CreditNote d={data} />
      ) : kind === "acknowledgment" ? (
        <Acknowledgment d={data} />
      ) : kind === "acknowledgment-customer" ? (
        <Acknowledgment d={data} customerCopy />
      ) : (
        <RefundForm d={data} />
      )}
    </Document>
  );
}
