import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { BrandLockup } from "./logo";

/**
 * Profit / Loss on a purchase order is the signed Markup total from the Ticket
 * Items Detailed Ledger. The minus sign only identifies a loss internally —
 * the document shows LOSS, never a negative profit.
 */
function plLabel() {
  return "Profit / Loss (Markup)";
}

function plValue(markupTotal: number) {
  const v = Math.round((Number(markupTotal) || 0) * 100) / 100;
  if (v === 0) return "NO PROFIT / NO LOSS";
  const abs = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v > 0 ? "PROFIT" : "LOSS"} LKR ${abs}`;
}

function plColor(markupTotal: number) {
  const v = Math.round((Number(markupTotal) || 0) * 100) / 100;
  if (v > 0) return "#059669";
  if (v < 0) return "#DC2626";
  return "#9CA3AF";
}

export type PoPdfData = {
  poNumber: string;
  status: string;
  customerName: string | null;
  customerCode: string | null;
  invoiceNumber: string | null;
  targetService: string | null;
  airlineSelection: string | null;
  carrierSupplier: string | null;
  gds: string | null;
  bookingAgent: string | null;
  bookingPurpose: string | null;
  pnr: string | null;
  bookingPnr: string | null;
  issueDate: string | null;
  dueDate: string | null;
  baseCurrency: string;
  notes: string | null;
  gdsItinerary: string | null;
  baseFareTotal: number;
  commissionTotal: number;
  markupTotal: number;
  taxTotal: number;
  baggageTotal: number;
  otherServicesTotal: number;
  voidFeeTotal: number;
  combinedTicketTotal: number;
  netPayableSupplier: number;
  grandTotalCustomer: number;
  profitTotal: number;
  totalReceived: number;
  totalPaid: number;
  outstandingDebt: number;
  ticketItems: any[];
  baggageItems: any[];
  otherServices: any[];
  passengers: any[];
  payments: any[];
  /** Unified received-payment feed: PO lines + receipts (PAY-000001) + cash entries. */
  linkedPayments?: {
    key?: string;
    paymentNumber?: string | null;
    documentNumber?: string | null;
    date: string;
    method: string;
    bank?: string | null;
    reference?: string | null;
    amount: number;
    direction?: "in" | "out";
    sourceLabel?: string | null;
  }[];
};

export type PoCopy = "supplier" | "customer" | "office";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-04 -> 04AUG26 */
function fmtDate(value?: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

/** AL codes column: "UL / 603" (carrier code + numeric stock code). */
function alCodes(t: { airline?: string | null; alCode?: string | null }) {
  const parts = [String(t.airline || "").trim(), String(t.alCode || "").trim()].filter(Boolean);
  return parts.length ? parts.join(" / ") : "-";
}

function money(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const s = StyleSheet.create({
  page: { padding: 30, fontSize: 8, fontFamily: "Helvetica", color: "#111111" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    marginBottom: 12,
  },
  brand: { fontSize: 16, fontWeight: 700, letterSpacing: 1.1 },
  tagline: { fontSize: 6.2, color: "#6B7280", letterSpacing: 1.1, marginTop: 3, fontWeight: 700 },
  title: { fontSize: 21, fontWeight: 700, textAlign: "right", letterSpacing: 0.5 },
  subtitle: { fontSize: 6.6, color: "#6B7280", letterSpacing: 0.7, textAlign: "right", marginTop: 2 },

  metaBar: { flexDirection: "row", marginBottom: 12 },
  metaCell: { width: "25%", paddingRight: 8 },
  metaLabel: { fontSize: 5.4, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.5, marginBottom: 2 },
  metaValue: { fontSize: 7.6, fontWeight: 700 },

  sectionTitle: {
    fontSize: 7,
    fontWeight: 700,
    letterSpacing: 0.9,
    color: "#374151",
    borderBottomWidth: 1,
    borderBottomColor: "#111111",
    paddingBottom: 3,
    marginBottom: 6,
    marginTop: 8,
  },

  th: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#111111",
    paddingBottom: 3,
    marginBottom: 2,
  },
  thText: { fontSize: 5.6, fontWeight: 700, color: "#6B7280", letterSpacing: 0.4, paddingRight: 3 },
  tr: { flexDirection: "row", paddingVertical: 3, borderBottomWidth: 0.5, borderBottomColor: "#F0F0F0" },
  td: { fontSize: 7, paddingRight: 3 },

  totalsWrap: { flexDirection: "row", justifyContent: "flex-end", marginTop: 10 },
  totalsBox: { width: "52%" },
  totRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  totLabel: { fontSize: 7, color: "#4B5563" },
  totValue: { fontSize: 7, fontWeight: 700 },
  grandRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#111111",
    marginTop: 4,
    paddingTop: 5,
  },
  grandLabel: { fontSize: 9, fontWeight: 700 },
  grandValue: { fontSize: 9, fontWeight: 700, color: "#DC2626" },

  signRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 26 },
  signBox: { width: "38%" },
  signLine: { borderTopWidth: 1, borderTopColor: "#111111", marginBottom: 3 },
  signLabel: { fontSize: 6.2, color: "#6B7280", letterSpacing: 0.5 },

  banner: {
    marginTop: 18,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  bannerText: { fontSize: 7.4, fontWeight: 700, letterSpacing: 2, textAlign: "center", color: "#374151" },

  footerBar: { flexDirection: "row", marginTop: 14, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#E5E7EB" },
  footerCol: { width: "25%", paddingRight: 10 },
  footerLabel: { fontSize: 5.2, fontWeight: 700, color: "#9CA3AF", letterSpacing: 0.4, marginBottom: 2 },
  footerValue: { fontSize: 6.4 },

  recvRow: { flexDirection: "row", alignItems: "center", paddingVertical: 2.5, borderBottomWidth: 0.5, borderBottomColor: "#F0F0F0" },
  recvRef: { fontSize: 7, fontWeight: 700, color: "#374151", letterSpacing: 0.2, marginRight: 6 },
  recvMethod: { fontSize: 7, color: "#4B5563", marginRight: 6 },
  recvAmount: { fontSize: 7.4, fontWeight: 700, color: "#047857", marginRight: 6 },
  recvDate: { fontSize: 7, color: "#6B7280" },
  recvSource: { fontSize: 6.2, color: "#9CA3AF", marginLeft: "auto" },
  recvTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#111111",
    marginTop: 4,
    paddingTop: 4,
  },
  note: { fontSize: 6.6, color: "#6B7280", marginTop: 6, lineHeight: 1.4 },
  mono: { fontFamily: "Courier", fontSize: 6.4, color: "#374151", lineHeight: 1.35 },
});

function Row({ cells }: { cells: { w: string; v: string; align?: "left" | "right" | "center"; color?: string; bold?: boolean }[] }) {
  return (
    <View style={s.tr}>
      {cells.map((c, i) => (
        <Text
          key={i}
          style={[
            s.td,
            {
              width: c.w,
              textAlign: c.align ?? "left",
              color: c.color ?? "#111111",
              fontWeight: c.bold ? 700 : 400,
            },
          ]}
        >
          {c.v}
        </Text>
      ))}
    </View>
  );
}

function Head({ cells }: { cells: { w: string; v: string; align?: "left" | "right" | "center" }[] }) {
  return (
    <View style={s.th}>
      {cells.map((c, i) => (
        <Text key={i} style={[s.thText, { width: c.w, textAlign: c.align ?? "left" }]}>
          {c.v}
        </Text>
      ))}
    </View>
  );
}

export function PoDocument({ data, copy }: { data: PoPdfData; copy: PoCopy }) {
  const showCost = copy !== "customer";
  const copyLabel =
    copy === "supplier" ? "SUPPLIER COPY" : copy === "customer" ? "CUSTOMER COPY" : "OFFICE COPY";
  // Every payment credited to this purchase order or its invoice: PO lines,
  // receipts (PAY-000001) and Daily Cash Flow entries.
  const received = (data.linkedPayments ?? []).filter((p) => (p.direction ?? "in") === "in");
  const receivedTotal = received.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  // Totals panel must agree with the PAYMENTS RECEIVED block above it.
  const totalReceived = data.linkedPayments ? receivedTotal : data.totalReceived;
  const customerDue = Math.max(0, data.grandTotalCustomer - totalReceived);

  return (
    <Document>
      <Page size="A4" orientation="portrait" style={s.page}>
        <View style={s.headerRow}>
          <BrandLockup>
            <Text style={s.brand}>AERONAUT TRAVELS</Text>
            <Text style={s.tagline}>IATA ACCREDITED TRAVEL MANAGEMENT</Text>
          </BrandLockup>
          <View>
            <Text style={s.title}>PURCHASE ORDER.</Text>
            <Text style={s.subtitle}>
              {copyLabel} · {data.status.toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={s.metaBar}>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>PO NUMBER</Text>
            <Text style={s.metaValue}>{data.poNumber}</Text>
          </View>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>ISSUE DATE</Text>
            <Text style={s.metaValue}>{fmtDate(data.issueDate)}</Text>
          </View>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>DUE DATE</Text>
            <Text style={s.metaValue}>{fmtDate(data.dueDate)}</Text>
          </View>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>CURRENCY</Text>
            <Text style={s.metaValue}>{data.baseCurrency}</Text>
          </View>
        </View>

        <Text style={s.sectionTitle}>PURCHASE INFORMATION &amp; BOOKINGS</Text>
        <View style={s.metaBar}>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>BILLED CLIENT</Text>
            <Text style={s.metaValue}>{data.customerName || "-"}</Text>
            <Text style={s.footerValue}>{data.customerCode || ""}</Text>
          </View>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>AIRLINE / SERVICE</Text>
            <Text style={s.metaValue}>{data.airlineSelection || data.targetService || "-"}</Text>
            <Text style={s.footerValue}>{data.bookingPurpose || ""}</Text>
          </View>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>CARRIER SUPPLIER / GDS</Text>
            <Text style={s.metaValue}>{data.carrierSupplier || "-"}</Text>
            <Text style={s.footerValue}>{data.gds || ""}</Text>
          </View>
          <View style={s.metaCell}>
            <Text style={s.metaLabel}>PNR / BOOKING AGENT</Text>
            <Text style={s.metaValue}>{data.pnr || data.bookingPnr || "-"}</Text>
            <Text style={s.footerValue}>{data.bookingAgent || ""}</Text>
          </View>
        </View>

        <Text style={s.sectionTitle}>TICKET ITEMS DETAILED LEDGER</Text>
        {data.ticketItems.length === 0 ? (
          <Text style={s.note}>No ticket items recorded.</Text>
        ) : showCost ? (
          <>
            <Head
              cells={[
                { w: "4%", v: "NO" },
                { w: "15%", v: "PASSENGER" },
                { w: "7%", v: "AL CODES" },
                { w: "12%", v: "DOCUMENT NO" },
                { w: "11%", v: "SECTOR" },
                { w: "6%", v: "COS" },
                { w: "10%", v: "BASE FARE", align: "right" },
                { w: "8%", v: "COM AMT", align: "right" },
                { w: "8%", v: "TAX", align: "right" },
                { w: "8%", v: "MARKUP", align: "right" },
                { w: "11%", v: "TOTAL", align: "right" },
              ]}
            />
            {data.ticketItems.map((t, i) => (
              <Row
                key={i}
                cells={[
                  { w: "4%", v: String(i + 1) },
                  { w: "15%", v: t.passengerName || "TRAVELLER TBD" },
                  { w: "7%", v: alCodes(t) },
                  { w: "12%", v: t.documentNo || "-" },
                  { w: "11%", v: t.sector || "-" },
                  { w: "6%", v: (t.cos || "").slice(0, 8) },
                  { w: "10%", v: money(t.baseFare), align: "right" },
                  { w: "8%", v: money(t.commAmount), align: "right" },
                  { w: "8%", v: money(t.tax), align: "right" },
                  { w: "8%", v: money(t.markup), align: "right" },
                  { w: "11%", v: money(t.lineTotal), align: "right", bold: true },
                ]}
              />
            ))}
          </>
        ) : (
          <>
            <Head
              cells={[
                { w: "5%", v: "NO" },
                { w: "23%", v: "PASSENGER" },
                { w: "9%", v: "AL CODES" },
                { w: "15%", v: "DOCUMENT NO" },
                { w: "15%", v: "SECTOR" },
                { w: "9%", v: "COS" },
                { w: "10%", v: "PAX TYPE" },
                { w: "14%", v: "TOTAL", align: "right" },
              ]}
            />
            {data.ticketItems.map((t, i) => (
              <Row
                key={i}
                cells={[
                  { w: "5%", v: String(i + 1) },
                  { w: "23%", v: t.passengerName || "TRAVELLER TBD" },
                  { w: "9%", v: alCodes(t) },
                  { w: "15%", v: t.documentNo || "-" },
                  { w: "15%", v: t.sector || "-" },
                  { w: "9%", v: (t.cos || "").slice(0, 8) },
                  { w: "10%", v: t.paxType || "Adult" },
                  { w: "14%", v: money(t.lineTotal), align: "right", bold: true },
                ]}
              />
            ))}
          </>
        )}

        {data.baggageItems.length > 0 && (
          <>
            <Text style={s.sectionTitle}>BAGGAGE AND ADD-ONS</Text>
            <Head
              cells={[
                { w: "18%", v: "TYPE" },
                { w: "37%", v: "DESCRIPTION" },
                { w: "15%", v: "PASSENGER REF" },
                { w: "15%", v: "PRICE", align: "right" },
                { w: "15%", v: "TOTAL", align: "right" },
              ]}
            />
            {data.baggageItems.map((b, i) => (
              <Row
                key={i}
                cells={[
                  { w: "18%", v: b.type },
                  { w: "37%", v: b.description || "-" },
                  { w: "15%", v: b.passengerRef || "-" },
                  { w: "15%", v: money(b.price), align: "right" },
                  { w: "15%", v: money(b.lineTotal), align: "right", bold: true },
                ]}
              />
            ))}
          </>
        )}

        {data.otherServices.length > 0 && (
          <>
            <Text style={s.sectionTitle}>OTHER SERVICES</Text>
            <Head
              cells={[
                { w: "18%", v: "TYPE" },
                { w: "34%", v: "DESCRIPTION" },
                { w: "15%", v: "REF #" },
                { w: "16%", v: "PRICE", align: "right" },
                { w: "17%", v: "TOTAL", align: "right" },
              ]}
            />
            {data.otherServices.map((o, i) => (
              <Row
                key={i}
                cells={[
                  { w: "18%", v: o.type },
                  { w: "34%", v: o.description || "-" },
                  { w: "15%", v: o.refNumber || "-" },
                  { w: "16%", v: money(o.price), align: "right" },
                  { w: "17%", v: money(o.lineTotal), align: "right", bold: true },
                ]}
              />
            ))}
          </>
        )}

        {data.payments.length > 0 && (
          <>
            <Text style={s.sectionTitle}>PAYMENT DETAILS</Text>
            <Head
              cells={[
                { w: "12%", v: "DATE" },
                { w: "22%", v: "PAYMENT TYPE" },
                { w: "17%", v: "MODE" },
                { w: "18%", v: "REFERENCE NO" },
                { w: "15%", v: "AMOUNT", align: "right" },
                { w: "16%", v: "NET", align: "right" },
              ]}
            />
            {data.payments.map((p, i) => (
              <Row
                key={i}
                cells={[
                  { w: "12%", v: fmtDate(p.date) },
                  { w: "22%", v: p.paymentType },
                  { w: "17%", v: p.mode },
                  { w: "18%", v: p.referenceNo || "-" },
                  { w: "15%", v: money(p.amount), align: "right" },
                  { w: "16%", v: money(p.netAmount), align: "right", bold: true },
                ]}
              />
            ))}
          </>
        )}

        {received.length > 0 && (
          <>
            <Text style={s.sectionTitle}>PAYMENTS RECEIVED</Text>
            {received.map((p, i) => (
              <View style={s.recvRow} key={p.key ?? i} wrap={false}>
                {p.paymentNumber ? (
                  <Text style={s.recvRef}>PAYMENT NO. {p.paymentNumber}</Text>
                ) : p.documentNumber ? (
                  <Text style={s.recvRef}>PAYMENT NO. {p.documentNumber}</Text>
                ) : null}
                <Text style={s.recvMethod}>{(p.method || "-").toUpperCase()}</Text>
                <Text style={s.recvAmount}>
                  {data.baseCurrency} {money(p.amount)}
                </Text>
                <Text style={s.recvDate}>on {p.date}</Text>
                {p.sourceLabel ? <Text style={s.recvSource}>{p.sourceLabel}</Text> : null}
              </View>
            ))}
            <View style={s.recvTotalRow}>
              <Text style={s.grandLabel}>Total Payments Received</Text>
              <Text style={[s.grandValue, { color: "#047857" }]}>
                {data.baseCurrency} {money(receivedTotal)}
              </Text>
            </View>
          </>
        )}

        <View style={s.totalsWrap}>
          <View style={s.totalsBox}>
            {showCost && (
              <>
                <View style={s.totRow}>
                  <Text style={s.totLabel}>Base Fare</Text>
                  <Text style={s.totValue}>{money(data.baseFareTotal)}</Text>
                </View>
                <View style={s.totRow}>
                  <Text style={s.totLabel}>Commission Taken</Text>
                  <Text style={s.totValue}>
                    {data.commissionTotal < 0 ? "- " : ""}
                    {money(Math.abs(data.commissionTotal))}
                  </Text>
                </View>
              </>
            )}
            <View style={s.totRow}>
              <Text style={s.totLabel}>Taxes &amp; Levies</Text>
              <Text style={s.totValue}>{money(data.taxTotal)}</Text>
            </View>
            {showCost && (
              <View style={s.totRow}>
                <Text style={s.totLabel}>Markup</Text>
                <Text style={s.totValue}>{money(data.markupTotal)}</Text>
              </View>
            )}
            {showCost && (
              <View style={s.totRow}>
                <Text style={s.totLabel}>Net Payable (Supplier)</Text>
                <Text style={s.totValue}>{money(data.netPayableSupplier)}</Text>
              </View>
            )}
            <View style={s.totRow}>
              <Text style={s.totLabel}>Combined Ticket Total</Text>
              <Text style={s.totValue}>{money(data.combinedTicketTotal)}</Text>
            </View>
            <View style={s.totRow}>
              <Text style={s.totLabel}>Baggage &amp; Add-ons</Text>
              <Text style={s.totValue}>{money(data.baggageTotal)}</Text>
            </View>
            <View style={s.totRow}>
              <Text style={s.totLabel}>Other Services</Text>
              <Text style={s.totValue}>{money(data.otherServicesTotal)}</Text>
            </View>
            {showCost && (
              <View style={s.totRow}>
                <Text style={s.totLabel}>{plLabel()}</Text>
                <Text style={[s.totValue, { color: plColor(data.profitTotal) }]}>{plValue(data.profitTotal)}</Text>
              </View>
            )}
            <View style={s.totRow}>
              <Text style={s.totLabel}>Total Received</Text>
              <Text style={s.totValue}>{money(totalReceived)}</Text>
            </View>
            <View style={s.grandRow}>
              <Text style={s.grandLabel}>
                {copy === "supplier" ? "Net Payable to Supplier" : "Grand Total Due"}
              </Text>
              <Text style={s.grandValue}>
                {data.baseCurrency}{" "}
                {money(copy === "supplier" ? data.netPayableSupplier : customerDue)}
              </Text>
            </View>
          </View>
        </View>

        {data.gdsItinerary ? (
          <>
            <Text style={s.sectionTitle}>FLIGHT SEGMENT DETAILS</Text>
            <Text style={s.mono}>{data.gdsItinerary}</Text>
          </>
        ) : null}

        {data.notes ? <Text style={s.note}>Internal remarks: {data.notes}</Text> : null}

        <View style={s.signRow}>
          <View style={s.signBox}>
            <View style={s.signLine} />
            <Text style={s.signLabel}>PREPARED BY</Text>
          </View>
          <View style={s.signBox}>
            <View style={s.signLine} />
            <Text style={s.signLabel}>AUTHORIZED SIGNATURE</Text>
          </View>
        </View>

        <View style={s.banner}>
          <Text style={s.bannerText}>THANK YOU FOR YOUR BUSINESS</Text>
        </View>

        <View style={s.footerBar}>
          <View style={s.footerCol}>
            <Text style={s.footerLabel}>ADDRESS</Text>
            <Text style={s.footerValue}>759/1/1 Kanthi Mawatha, Hunupitiya, Wattala</Text>
          </View>
          <View style={s.footerCol}>
            <Text style={s.footerLabel}>PHONE</Text>
            <Text style={s.footerValue}>+94 114 27 37 27</Text>
          </View>
          <View style={s.footerCol}>
            <Text style={s.footerLabel}>EMAIL</Text>
            <Text style={s.footerValue}>aeronauttravels@gmail.com</Text>
          </View>
          <View style={s.footerCol}>
            <Text style={s.footerLabel}>WEB</Text>
            <Text style={s.footerValue}>www.aeronauttravels.lk</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
