import { cloneElement } from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

type TicketItem = {
  pnr: string | null;
  alCode?: string | null;
  ticketNo: string | null;
  passengerName: string;
  sector: string | null;
  airline: string | null;
  cos: string | null;
  total: number;
};

type BaggageItem = {
  type: string;
  description: string | null;
  passengerName: string | null;
  refNumber: string | null;
  note: string | null;
  total: number;
};

type ServiceItem = {
  serviceType: string;
  description: string;
  passengerName: string | null;
  detail: string | null;
  total: number;
};

type Payment = {
  date: string;
  method: string;
  amount: number;
};

type BankAccount = {
  accountName?: string | null;
  note?: string | null;
  bankName: string;
  accountNumber: string;
  branch: string | null;
  swift: string | null;
};

export type InvoicePdfData = {
  invoice: {
    invoiceNumber: string;
    poNumber: string | null;
    pnr: string | null;
    issueDate: string;
    dueDate: string;
    customerName: string;
    customerCompany: string | null;
    customerAddress: string | null;
    customerPhone: string | null;
    customerEmail: string | null;
    ticketSubtotal: number;
    baggageTotal: number;
    otherServicesTotal: number;
    invoiceTotal: number;
    paymentsReceivedTotal: number;
    balanceDue: number;
    showBroughtForward?: boolean;
    billToFields?: string | null;
    cardSurchargeNote: string | null;
  };
  ticketItems: TicketItem[];
  baggageItems: BaggageItem[];
  serviceItems: ServiceItem[];
  payments: Payment[];
  /** Unified feed: invoice payments + PO lines + receipt set-offs + cash register. */
  linkedPayments?: {
    key: string;
    paymentNumber: string | null;
    documentNumber: string | null;
    date: string;
    method: string;
    amount: number;
    source: string;
    sourceLabel: string;
  }[];
  bankAccounts: BankAccount[];
  /** Earlier unpaid invoices of the same customer, rolled into the Total Balance Due. */
  broughtForward?: {
    rows: {
      invoiceNumber: string;
      issueDate: string;
      dueDate: string;
      invoiceTotal: number;
      paymentsReceivedTotal: number;
      balanceDue: number;
    }[];
    total: number;
    count: number;
  };
};

/** Document no. printed with its airline numeric code: 603-2903674362. */
function docNo(item: { alCode?: string | null; ticketNo?: string | null }) {
  const ticket = (item.ticketNo ?? "").trim();
  const al = (item.alCode ?? "").trim();
  if (!ticket) return al;
  if (!al || ticket.includes("-")) return ticket;
  return `${al}-${ticket}`;
}

function fmtMoney(n: number) {
  return `LKR ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtNum(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const styles = StyleSheet.create({
  page: {
    padding: 34,
    fontSize: 8.5,
    fontFamily: "Helvetica",
    color: "#111111",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 10,
  },
  brandName: {
    fontSize: 17,
    fontWeight: 700,
    letterSpacing: 1.2,
  },
  tagline: {
    fontSize: 6.5,
    color: "#6B7280",
    letterSpacing: 1.2,
    marginTop: 3,
    fontWeight: 700,
  },
  invoiceTitle: {
    fontSize: 24,
    color: "#111111",
    fontWeight: 700,
    letterSpacing: 0.5,
  },
  infoBar: {
    flexDirection: "row",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  infoCol: { flex: 1 },
  infoLabel: { fontSize: 6, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, marginBottom: 3 },
  infoValue: { fontSize: 8.5, fontWeight: 700 },
  billRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  billLabel: { fontSize: 6.5, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, marginBottom: 4 },
  billName: { fontSize: 10.5, fontWeight: 700 },
  balanceDueLabel: { fontSize: 6.5, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, textAlign: "right", marginBottom: 4 },
  balanceDueValue: { fontSize: 16, fontWeight: 700, textAlign: "right", color: "#DC2626" },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#D1D5DB",
    paddingBottom: 6,
  },
  th: { fontSize: 6.3, fontWeight: 700, color: "#6B7280", letterSpacing: 0.3 },
  tRow: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#F3F4F6",
  },
  colDesc: { width: "38%" },
  colPax: { width: "24%" },
  colSector: { width: "22%" },
  colTotal: { width: "16%", textAlign: "right" },
  itemMain: { fontSize: 8, fontWeight: 700 },
  itemSub: { fontSize: 6.8, color: "#6B7280", marginTop: 2 },
  paxText: { fontSize: 7.6, color: "#374151" },
  totalText: { fontSize: 8, fontWeight: 700 },
  sectionBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#F3F4F6",
    paddingVertical: 4,
    paddingHorizontal: 4,
    marginTop: 8,
  },
  sectionTitle: { fontSize: 6.6, fontWeight: 700, color: "#374151", letterSpacing: 0.6 },
  sectionTotal: { fontSize: 7, fontWeight: 700, color: "#111111" },
  subtotalRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingTop: 8,
    marginTop: 2,
  },
  subtotalLabel: { fontSize: 7.5, fontWeight: 700, color: "#6B7280", marginRight: 14, letterSpacing: 0.3 },
  subtotalValue: { fontSize: 9, fontWeight: 700 },
  footerSection: {
    flexDirection: "row",
    marginTop: 20,
    justifyContent: "space-between",
  },
  footerLeft: { width: "55%" },
  footerRight: { width: "38%" },
  paymentNoteTitle: { fontSize: 8, fontWeight: 700, marginBottom: 6 },
  cardBadgeRow: { flexDirection: "row", gap: 4, marginBottom: 8 },
  visaBadge: { width: 30, height: 18, backgroundColor: "#1A1F71", borderRadius: 2, alignItems: "center", justifyContent: "center" },
  visaText: { color: "#FFFFFF", fontSize: 6, fontWeight: 700 },
  mcBadge: { width: 30, height: 18, backgroundColor: "#16171C", borderRadius: 2, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  mcCircleRed: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#EB001B", marginRight: -4 },
  mcCircleOrange: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#F79E1B", opacity: 0.9 },
  amexBadge: { width: 30, height: 18, backgroundColor: "#2E77BB", borderRadius: 2, alignItems: "center", justifyContent: "center" },
  amexText: { color: "#FFFFFF", fontSize: 5.5, fontWeight: 700 },
  paymentNoteText: { fontSize: 6.5, color: "#6B7280", marginBottom: 6, lineHeight: 1.4 },
  chequeNote: { fontSize: 6.5, fontWeight: 700, color: "#374151", marginTop: 6, marginBottom: 8 },
  bankRow: { flexDirection: "row", gap: 8 },
  bankBox: { flex: 1, borderWidth: 0.6, borderColor: "#D1D5DB", padding: 6, borderRadius: 2 },
  bankName: { fontSize: 7, fontWeight: 700, marginBottom: 2 },
  bankLine: { fontSize: 6.5, color: "#4B5563", marginBottom: 1 },
  bankLineBold: { fontSize: 6.5, fontWeight: 700, color: "#374151", marginBottom: 1 },
  totalsRows: { marginBottom: 4 },
  totalsRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  totalsLabel: { fontSize: 7.3, color: "#4B5563" },
  totalsValue: { fontSize: 7.6, fontWeight: 700 },
  totalsBig: { fontSize: 8.5, fontWeight: 700 },
  greenValue: { fontSize: 7.6, fontWeight: 700, color: "#059669" },
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#D1D5DB",
  },
  balanceLabel: { fontSize: 8, fontWeight: 700 },
  balanceValue: { fontSize: 10, fontWeight: 700, color: "#DC2626" },
  paymentsReceivedTitle: { fontSize: 7.5, fontWeight: 700, color: "#059669", letterSpacing: 0.3, marginTop: 12, marginBottom: 5 },
  paymentsReceivedRow: { flexDirection: "row", fontSize: 7, marginBottom: 3, alignItems: "center" },
  paymentsMethod: { fontWeight: 700, color: "#111111", marginRight: 5 },
  paymentsAmount: { fontWeight: 700, color: "#059669", marginRight: 5 },
  paymentsDate: { color: "#9CA3AF" },
  paymentsRef: { fontWeight: 700, color: "#374151", letterSpacing: 0.2, marginRight: 5 },
  signatureBlock: { marginTop: 46, alignItems: "flex-end" },
  signatureLine: { width: 150, borderTopWidth: 0.6, borderTopColor: "#9CA3AF", marginBottom: 4 },
  signatureText: { fontSize: 7, fontWeight: 700, textAlign: "right", color: "#374151" },
  signatureSubText: { fontSize: 7, textAlign: "right", color: "#6B7280" },
  thankYou: { textAlign: "center", fontSize: 8.5, fontWeight: 700, letterSpacing: 2, marginTop: 26, marginBottom: 10 },
  footerBar: {
    flexDirection: "row",
    borderTopWidth: 0.6,
    borderTopColor: "#E5E7EB",
    paddingTop: 8,
  },
  footerCol: { flex: 1 },
  footerColLabel: { fontSize: 5.3, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, marginBottom: 2 },
  footerColValue: { fontSize: 6.6, color: "#111111" },
});

/** Renders one invoice as a single A4 page. Reused for single and bulk (multi-invoice) PDFs. */
export function InvoicePage({
  invoice,
  ticketItems,
  baggageItems = [],
  serviceItems,
  payments,
  linkedPayments,
  bankAccounts,
  broughtForward,
}: InvoicePdfData) {
  // Brought-forward block only prints when the invoice switch is explicitly on AND the
  // customer actually has earlier unpaid invoices. Hidden is the default.
  const bfRows = invoice.showBroughtForward === true ? broughtForward?.rows ?? [] : [];
  const bfTotal = bfRows.length > 0 ? broughtForward?.total ?? 0 : 0;
  const showBf = bfRows.length > 0;
  const totalBalanceDue = Math.round((invoice.balanceDue + bfTotal) * 100) / 100;
  const paymentLines =
    linkedPayments && linkedPayments.length > 0
      ? linkedPayments
      : payments.map((p, idx) => ({
          key: `P-${idx}`,
          paymentNumber: null,
          documentNumber: null,
          date: p.date,
          method: p.method,
          amount: p.amount,
          source: "Invoice",
          sourceLabel: "Recorded on invoice",
        }));
  return (
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.headerRow}>
          <BrandLockup>
            <Text style={styles.brandName}>AERONAUT TRAVELS</Text>
            <Text style={styles.tagline}>YOUR INTERNATIONAL TRAVEL PARTNER</Text>
          </BrandLockup>
          <Text style={styles.invoiceTitle}>INVOICE.</Text>
        </View>

        <View style={styles.infoBar}>
          <View style={styles.infoCol}>
            <Text style={styles.infoLabel}>INVOICE NO.</Text>
            <Text style={styles.infoValue}>{invoice.invoiceNumber}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.infoLabel}>ISSUE DATE</Text>
            <Text style={styles.infoValue}>{invoice.issueDate}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.infoLabel}>DUE DATE</Text>
            <Text style={styles.infoValue}>{invoice.dueDate}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.infoLabel}>PO NUMBER</Text>
            <Text style={styles.infoValue}>{invoice.poNumber || "-"}</Text>
          </View>
          <View style={styles.infoCol}>
            <Text style={styles.infoLabel}>PNR</Text>
            <Text style={styles.infoValue}>{invoice.pnr || "-"}</Text>
          </View>
        </View>

        <View style={styles.billRow}>
          <View>
            <Text style={styles.billLabel}>BILL TO</Text>
            {(() => {
              // Lines print in the order stored in billToFields (Option 1: name, company, address;
              // Option 2: company, name, address). The first printed line is the bold one.
              const f = (invoice.billToFields ?? "name,company").split(",");
              const text: Record<string, string | null | undefined> = {
                name: invoice.customerName,
                company: invoice.customerCompany,
                address: invoice.customerAddress,
              };
              const lines = f.filter((k) => text[k]);
              if (!lines.length) lines.push("name");
              return (
                <>
                  {lines.map((k, i) => (
                    <Text key={k} style={i === 0 ? styles.billName : [styles.itemSub, { maxWidth: 260 }]}>
                      {text[k] ?? ""}
                    </Text>
                  ))}
                </>
              );
            })()}
          </View>
          <View>
            <Text style={styles.balanceDueLabel}>BALANCE DUE</Text>
            <Text style={styles.balanceDueValue}>{fmtMoney(totalBalanceDue)}</Text>
          </View>
        </View>

        <View style={styles.tableHeader} fixed>
          <Text style={[styles.th, styles.colDesc]}>ITEM DESCRIPTION</Text>
          <Text style={[styles.th, styles.colPax]}>PASSENGER / NAME</Text>
          <Text style={[styles.th, styles.colSector]}>SECTOR / DETAILS</Text>
          <Text style={[styles.th, styles.colTotal]}>TOTAL (LKR)</Text>
        </View>

        {ticketItems.map((item, idx) => (
          <View style={styles.tRow} key={`t-${idx}`} wrap={false}>
            <View style={styles.colDesc}>
              <Text style={styles.itemMain}>
                {item.pnr} {docNo(item) ? `| ${docNo(item)}` : ""}
              </Text>
              <Text style={styles.itemSub}>
                Airline: {item.airline || "-"} | COS: {item.cos || "-"}
              </Text>
            </View>
            <Text style={[styles.colPax, styles.paxText]}>{item.passengerName}</Text>
            <Text style={[styles.colSector, styles.paxText]}>{item.sector || "-"}</Text>
            <Text style={[styles.colTotal, styles.totalText]}>
              {item.total.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </Text>
          </View>
        ))}

        {baggageItems.length > 0 && (
          <>
            <View style={styles.sectionBar} wrap={false}>
              <Text style={styles.sectionTitle}>BAGGAGE &amp; ADD-ONS</Text>
              <Text style={styles.sectionTotal}>{fmtNum(invoice.baggageTotal)}</Text>
            </View>
            {baggageItems.map((item, idx) => (
              <View style={styles.tRow} key={`b-${idx}`} wrap={false}>
                <View style={styles.colDesc}>
                  <Text style={styles.itemMain}>
                    {item.type}
                    {item.description ? ` — ${item.description}` : ""}
                  </Text>
                  {item.refNumber || item.note ? (
                    <Text style={styles.itemSub}>
                      {item.refNumber ? `Ref: ${item.refNumber}` : ""}
                      {item.refNumber && item.note ? " | " : ""}
                      {item.note ?? ""}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.colPax, styles.paxText]}>{item.passengerName || "-"}</Text>
                <Text style={[styles.colSector, styles.paxText]}>{item.type}</Text>
                <Text style={[styles.colTotal, styles.totalText]}>{fmtNum(item.total)}</Text>
              </View>
            ))}
          </>
        )}

        {serviceItems.length > 0 && (
          <View style={styles.sectionBar} wrap={false}>
            <Text style={styles.sectionTitle}>OTHER SERVICES</Text>
            <Text style={styles.sectionTotal}>{fmtNum(invoice.otherServicesTotal)}</Text>
          </View>
        )}

        {serviceItems.map((item, idx) => (
          <View style={styles.tRow} key={`s-${idx}`} wrap={false}>
            <View style={styles.colDesc}>
              <Text style={styles.itemMain}>
                {item.serviceType} — {item.description}
              </Text>
              {item.detail ? <Text style={styles.itemSub}>{item.detail}</Text> : null}
            </View>
            <Text style={[styles.colPax, styles.paxText]}>{item.passengerName || "-"}</Text>
            <Text style={[styles.colSector, styles.paxText]}>{item.serviceType}</Text>
            <Text style={[styles.colTotal, styles.totalText]}>
              {item.total.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </Text>
          </View>
        ))}

        <View style={styles.subtotalRow}>
          <Text style={styles.subtotalLabel}>SUBTOTAL</Text>
          <Text style={styles.subtotalValue}>
            {invoice.invoiceTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </Text>
        </View>

        {showBf && (
          <>
            <View style={styles.sectionBar} wrap={false}>
              <Text style={styles.sectionTitle}>BALANCE BROUGHT FORWARD</Text>
              <Text style={styles.sectionTotal}>{fmtNum(bfTotal)}</Text>
            </View>
            {bfRows.map((r, idx) => (
              <View style={styles.tRow} key={`bf-${idx}`} wrap={false}>
                <View style={styles.colDesc}>
                  <Text style={styles.itemMain}>Invoice {r.invoiceNumber}</Text>
                  <Text style={styles.itemSub}>
                    Issued: {r.issueDate} | Due: {r.dueDate}
                  </Text>
                </View>
                <Text style={[styles.colPax, styles.paxText]}>Outstanding</Text>
                <Text style={[styles.colSector, styles.paxText]}>
                  Invoiced {fmtNum(r.invoiceTotal)} | Paid {fmtNum(r.paymentsReceivedTotal)}
                </Text>
                <Text style={[styles.colTotal, styles.totalText]}>{fmtNum(r.balanceDue)}</Text>
              </View>
            ))}
          </>
        )}

        <View style={styles.footerSection} wrap={false}>
          <View style={styles.footerLeft}>
            <Text style={styles.paymentNoteTitle}>Payment Details</Text>
            <View style={styles.cardBadgeRow}>
              <View style={styles.visaBadge}>
                <Text style={styles.visaText}>VISA</Text>
              </View>
              <View style={styles.mcBadge}>
                <View style={styles.mcCircleRed} />
                <View style={styles.mcCircleOrange} />
              </View>
              <View style={styles.amexBadge}>
                <Text style={styles.amexText}>AMEX</Text>
              </View>
            </View>
            <Text style={styles.chequeNote}>
              All cheques should be drawn in favour of "Aeronaut Travels (Pvt) Ltd."
            </Text>
            <View style={styles.bankRow}>
              {bankAccounts.map((bank, idx) => (
                <View style={styles.bankBox} key={idx}>
                  <Text style={styles.bankName}>{bank.accountName || bank.bankName}</Text>
                  <Text style={styles.bankLine}>{bank.accountNumber}</Text>
                  <Text style={styles.bankLineBold}>{bank.bankName}</Text>
                  {!!bank.branch && <Text style={styles.bankLine}>Branch: {bank.branch}</Text>}
                  {!!bank.swift && <Text style={styles.bankLine}>SWIFT: {bank.swift}</Text>}
                  {!!bank.note && <Text style={styles.bankLine}>{bank.note}</Text>}
                </View>
              ))}
            </View>

            {paymentLines.length > 0 && (
              <>
                <Text style={styles.paymentsReceivedTitle}>PAYMENTS RECEIVED</Text>
                {paymentLines.map((p, idx) => (
                  <View style={styles.paymentsReceivedRow} key={p.key ?? idx}>
                    {p.paymentNumber ? (
                      <Text style={styles.paymentsRef}>PAYMENT NO. {p.paymentNumber}</Text>
                    ) : null}
                    <Text style={styles.paymentsMethod}>{p.method.toUpperCase()}</Text>
                    <Text style={styles.paymentsAmount}>{fmtMoney(p.amount)}</Text>
                    <Text style={styles.paymentsDate}>on {p.date}</Text>
                  </View>
                ))}
              </>
            )}
          </View>

          <View style={styles.footerRight}>
            <View style={styles.totalsRows}>
              <View style={styles.totalsRow}>
                <Text style={styles.totalsLabel}>Ticket Subtotal</Text>
                <Text style={styles.totalsValue}>{fmtMoney(invoice.ticketSubtotal)}</Text>
              </View>
              <View style={styles.totalsRow}>
                <Text style={styles.totalsLabel}>Baggage &amp; Add-ons</Text>
                <Text style={styles.totalsValue}>{fmtMoney(invoice.baggageTotal)}</Text>
              </View>
              <View style={styles.totalsRow}>
                <Text style={styles.totalsLabel}>Other Services</Text>
                <Text style={styles.totalsValue}>{fmtMoney(invoice.otherServicesTotal)}</Text>
              </View>
              <View style={styles.totalsRow}>
                <Text style={styles.totalsLabel}>Invoice Total</Text>
                <Text style={styles.totalsBig}>{fmtMoney(invoice.invoiceTotal)}</Text>
              </View>
              <View style={styles.totalsRow}>
                <Text style={styles.totalsLabel}>Payments Received</Text>
                <Text style={styles.greenValue}>− {fmtMoney(invoice.paymentsReceivedTotal)}</Text>
              </View>
              {showBf && (
                <>
                  <View style={styles.totalsRow}>
                    <Text style={styles.totalsLabel}>This Invoice Balance</Text>
                    <Text style={styles.totalsValue}>{fmtMoney(invoice.balanceDue)}</Text>
                  </View>
                  <View style={styles.totalsRow}>
                    <Text style={styles.totalsLabel}>Balance Brought Forward</Text>
                    <Text style={styles.totalsValue}>{fmtMoney(bfTotal)}</Text>
                  </View>
                </>
              )}
            </View>
            <View style={styles.balanceRow}>
              <Text style={styles.balanceLabel}>{showBf ? "Total Balance Due" : "Balance Due"}</Text>
              <Text style={styles.balanceValue}>{fmtMoney(totalBalanceDue)}</Text>
            </View>

            <View style={styles.signatureBlock}>
              <View style={styles.signatureLine} />
              <Text style={styles.signatureText}>Authorised Signatory</Text>
              <Text style={styles.signatureSubText}>Aeronaut Travels (Pvt) Ltd</Text>
            </View>
          </View>
        </View>

        <Text style={styles.thankYou}>THANK YOU FOR YOUR BUSINESS</Text>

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
            <Text style={styles.footerColValue}>www.aeronautravels.lk</Text>
          </View>
        </View>
      </Page>
  );
}

export function InvoiceDocument(data: InvoicePdfData) {
  return <Document title={data.invoice.invoiceNumber}>{InvoicePage(data)}</Document>;
}

/** One PDF holding every selected invoice, one A4 page per invoice, in the order given. */
export function BulkInvoiceDocument({ invoices, title }: { invoices: InvoicePdfData[]; title?: string }) {
  return (
    <Document title={title ?? `Invoices (${invoices.length})`}>
      {invoices.map((data, idx) =>
        cloneElement(InvoicePage(data), { key: `${data.invoice.invoiceNumber}-${idx}` })
      )}
    </Document>
  );
}
