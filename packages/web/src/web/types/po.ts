export type PoTaxLine = {
  taxCode: string;
  amount: number | string;
  commPercent: number | string;
};

export type PoTicketItem = {
  paxType: string;
  alCode: string;
  documentNo: string;
  sector: string;
  passengerName: string;
  airline: string;
  gds: string;
  cos: string;
  baseFare: number | string;
  commPercent: number | string;
  tax: number | string;
  voidFee: number | string;
  markup: number | string;
  ticketStatus: string;
  taxLines: PoTaxLine[];
};

export type PoBaggageItem = {
  type: string;
  description: string;
  passengerRef: string;
  refNumber: string;
  note: string;
  price: number | string;
  tax: number | string;
  serviceFee: number | string;
};

export type PoOtherService = {
  type: string;
  description: string;
  passengerName: string;
  refNumber: string;
  price: number | string;
  tax: number | string;
  otherFee: number | string;
  serviceFee: number | string;
};

export type PoPassenger = {
  travellerName: string;
  nationality: string;
  surname: string;
  givenName: string;
  passportNumber: string;
  issuingCountry: string;
  dateOfBirth: string;
  gender: string;
  passportExpiry: string;
  passportType: string;
  placeOfIssue: string;
  passportIssueDate: string;
  passportRemarks: string;
  identityDocType: string;
  nationalId: string;
  secondaryDocType: string;
  secondaryDocNumber: string;
  frequentFlyerAirline: string;
  frequentFlyerNumber: string;
  visaNumber: string;
  identityRemarks: string;
};

export type PoPaymentEntry = {
  date: string;
  paymentType: string;
  mode: string;
  bankAccount: string;
  referenceNo: string;
  amount: number | string;
  ccFeePercent: number | string;
  remark: string;
};

export const PO_STATUSES = ["Draft", "Issued", "Completed", "Cancelled"];

export const OTHER_OPTION = "Other";

/**
 * Any option label that starts with "Other" ("Other", "Other Carrier",
 * "Other Supplier", "Other / Not Listed", "Other / Custom Purpose") is treated
 * as the free-text escape hatch — the typing box appears inside the same field.
 */
export const isOtherOption = (o: string) => /^other\b/i.test(String(o ?? "").trim());


export const CUSTOM_TARGET_SERVICE = "Other / Custom Purpose";

export const TARGET_SERVICES = [
  "Ticket Issue",
  "Reissue Ticket",
  "Void Ticket",
  "Date Change",
  "Name Correction",
  "Route Change",
  "Upgrade Class",
  CUSTOM_TARGET_SERVICE,
];

/**
 * Airline master list — grouped by region. Each entry keeps the display label
 * "Name (IATA)" so existing purchase orders and reports stay readable, and the
 * 2-character designator is exposed separately for the AL / ticket-stock fields.
 */
export type AirlineEntry = { name: string; code: string; region: string };

export const AIRLINE_LIST: AirlineEntry[] = [
  // Sri Lanka & Middle East
  { name: "SriLankan Airlines", code: "UL", region: "Sri Lanka / Middle East" },
  { name: "Emirates", code: "EK", region: "Sri Lanka / Middle East" },
  { name: "Qatar Airways", code: "QR", region: "Sri Lanka / Middle East" },
  { name: "Etihad Airways", code: "EY", region: "Sri Lanka / Middle East" },
  { name: "Saudia", code: "SV", region: "Sri Lanka / Middle East" },
  { name: "Oman Air", code: "WY", region: "Sri Lanka / Middle East" },
  { name: "Gulf Air", code: "GF", region: "Sri Lanka / Middle East" },
  { name: "Kuwait Airways", code: "KU", region: "Sri Lanka / Middle East" },
  { name: "flydubai", code: "FZ", region: "Sri Lanka / Middle East" },
  { name: "Air Arabia", code: "G9", region: "Sri Lanka / Middle East" },
  { name: "Jazeera Airways", code: "J9", region: "Sri Lanka / Middle East" },
  { name: "SalamAir", code: "OV", region: "Sri Lanka / Middle East" },
  { name: "Air Arabia Abu Dhabi", code: "3L", region: "Sri Lanka / Middle East" },
  { name: "Royal Jordanian", code: "RJ", region: "Sri Lanka / Middle East" },
  { name: "Middle East Airlines", code: "ME", region: "Sri Lanka / Middle East" },
  { name: "FitsAir", code: "8D", region: "Sri Lanka / Middle East" },
  // South Asia
  { name: "Air India", code: "AI", region: "South Asia" },
  { name: "IndiGo", code: "6E", region: "South Asia" },
  { name: "Air India Express", code: "IX", region: "South Asia" },
  { name: "Akasa Air", code: "QP", region: "South Asia" },
  { name: "SpiceJet", code: "SG", region: "South Asia" },
  { name: "Alliance Air", code: "9I", region: "South Asia" },
  // South East Asia
  { name: "Malaysia Airlines", code: "MH", region: "South East Asia" },
  { name: "AirAsia", code: "AK", region: "South East Asia" },
  { name: "Batik Air Malaysia", code: "OD", region: "South East Asia" },
  { name: "Singapore Airlines", code: "SQ", region: "South East Asia" },
  { name: "Scoot", code: "TR", region: "South East Asia" },
  { name: "Thai Airways", code: "TG", region: "South East Asia" },
  { name: "Bangkok Airways", code: "PG", region: "South East Asia" },
  { name: "Thai AirAsia", code: "FD", region: "South East Asia" },
  { name: "Vietnam Airlines", code: "VN", region: "South East Asia" },
  { name: "VietJet Air", code: "VJ", region: "South East Asia" },
  { name: "Cambodia Angkor Air", code: "K6", region: "South East Asia" },
  { name: "Philippine Airlines", code: "PR", region: "South East Asia" },
  { name: "Cebu Pacific", code: "5J", region: "South East Asia" },
  { name: "Garuda Indonesia", code: "GA", region: "South East Asia" },
  { name: "Indonesia AirAsia", code: "QZ", region: "South East Asia" },
  // East Asia
  { name: "Cathay Pacific", code: "CX", region: "East Asia" },
  { name: "Hong Kong Airlines", code: "HX", region: "East Asia" },
  { name: "China Airlines", code: "CI", region: "East Asia" },
  { name: "EVA Air", code: "BR", region: "East Asia" },
  { name: "China Southern", code: "CZ", region: "East Asia" },
  { name: "China Eastern", code: "MU", region: "East Asia" },
  { name: "Air China", code: "CA", region: "East Asia" },
  { name: "Hainan Airlines", code: "HU", region: "East Asia" },
  { name: "Korean Air", code: "KE", region: "East Asia" },
  { name: "Asiana Airlines", code: "OZ", region: "East Asia" },
  { name: "Japan Airlines", code: "JL", region: "East Asia" },
  { name: "ANA / All Nippon Airways", code: "NH", region: "East Asia" },
  // Europe & Turkey
  { name: "Turkish Airlines", code: "TK", region: "Europe / Turkey" },
  { name: "British Airways", code: "BA", region: "Europe / Turkey" },
  { name: "Lufthansa", code: "LH", region: "Europe / Turkey" },
  { name: "Air France", code: "AF", region: "Europe / Turkey" },
  { name: "KLM Royal Dutch Airlines", code: "KL", region: "Europe / Turkey" },
  { name: "Swiss International Air Lines", code: "LX", region: "Europe / Turkey" },
  { name: "Austrian Airlines", code: "OS", region: "Europe / Turkey" },
  { name: "Brussels Airlines", code: "SN", region: "Europe / Turkey" },
  { name: "Finnair", code: "AY", region: "Europe / Turkey" },
  { name: "ITA Airways", code: "AZ", region: "Europe / Turkey" },
  { name: "Iberia", code: "IB", region: "Europe / Turkey" },
  { name: "TAP Air Portugal", code: "TP", region: "Europe / Turkey" },
  { name: "LOT Polish Airlines", code: "LO", region: "Europe / Turkey" },
  { name: "SAS Scandinavian Airlines", code: "SK", region: "Europe / Turkey" },
  { name: "Aegean Airlines", code: "A3", region: "Europe / Turkey" },
  { name: "Aer Lingus", code: "EI", region: "Europe / Turkey" },
  { name: "Virgin Atlantic", code: "VS", region: "Europe / Turkey" },
  { name: "Wizz Air", code: "W6", region: "Europe / Turkey" },
  { name: "Ryanair", code: "FR", region: "Europe / Turkey" },
  { name: "easyJet", code: "U2", region: "Europe / Turkey" },
  // Oceania
  { name: "Qantas", code: "QF", region: "Australia / Pacific" },
  { name: "Virgin Australia", code: "VA", region: "Australia / Pacific" },
  { name: "Jetstar", code: "JQ", region: "Australia / Pacific" },
  { name: "Air New Zealand", code: "NZ", region: "Australia / Pacific" },
  { name: "Fiji Airways", code: "FJ", region: "Australia / Pacific" },
  // Africa
  { name: "Ethiopian Airlines", code: "ET", region: "Africa" },
  { name: "Kenya Airways", code: "KQ", region: "Africa" },
  { name: "EgyptAir", code: "MS", region: "Africa" },
  { name: "South African Airways", code: "SA", region: "Africa" },
  { name: "Air Mauritius", code: "MK", region: "Africa" },
  { name: "RwandAir", code: "WB", region: "Africa" },
  { name: "Air Seychelles", code: "HM", region: "Africa" },
  { name: "Royal Air Maroc", code: "AT", region: "Africa" },
  // Americas
  { name: "American Airlines", code: "AA", region: "Americas" },
  { name: "Delta Air Lines", code: "DL", region: "Americas" },
  { name: "United Airlines", code: "UA", region: "Americas" },
  { name: "Air Canada", code: "AC", region: "Americas" },
  { name: "Alaska Airlines", code: "AS", region: "Americas" },
  { name: "JetBlue", code: "B6", region: "Americas" },
  { name: "Southwest Airlines", code: "WN", region: "Americas" },
  { name: "Hawaiian Airlines", code: "HA", region: "Americas" },
  { name: "Air Transat", code: "TS", region: "Americas" },
  // Ticketing partner
  { name: "Hahn Air", code: "HR", region: "Other" },
];

export const airlineLabel = (a: AirlineEntry) => `${a.name} (${a.code})`;

export const AIRLINES = [...AIRLINE_LIST.map(airlineLabel), "Other Carrier"];

/** Options for the searchable airline picker: name, code and region are all searchable. */
export const AIRLINE_OPTIONS = [
  ...AIRLINE_LIST.map((a) => ({
    value: airlineLabel(a),
    label: airlineLabel(a),
    hint: `${a.code} · ${a.region}`,
    keywords: `${a.name} ${a.code} ${a.region}`,
  })),
  { value: "Other Carrier", label: "Other Carrier", hint: "Not listed", keywords: "other carrier misc" },
];

/** "Emirates (EK)" -> "EK" */
export function airlineCodeFromLabel(label: string | null | undefined) {
  const m = /\(([A-Z0-9]{2,3})\)\s*$/.exec(String(label ?? "").trim());
  return m ? m[1] : null;
}

export const CARRIER_SUPPLIERS = [
  "BSP IATA - SL",
  "Direct Airline Account",
  "Consolidator - Colombo",
  "Consolidator - Dubai",
  "Online Travel Agent",
  "Other Supplier",
];

export const BOOKING_AGENTS = [
  "Aeronaut Terminal Desk",
  "Airport Counter",
  "Corporate Desk",
  "Online Portal",
  "Partner Agent",
];

export const BOOKING_PURPOSES = [
  "Ticket Issue",
  "Reissue",
  "Void",
  "Refund",
  "Exchange",
  "Ancillary Only",
  OTHER_OPTION,
];

export const PAX_TYPES = ["Adult", "Child", "Infant"];

/** Section 3 — ticket line status lifecycle. */
export const TICKET_STATUSES = [
  "New Issue",
  "Reissue",
  "EMD",
  "Void",
  "No-Show",
  "Refund",
  "ADM",
  "ACM",
  OTHER_OPTION,
];

/** Section 3 — booking engine per ticket line. */
export const TICKET_GDS_OPTIONS = ["Galileo", "Amadeus", "Sabre", "NDC", "WEB", OTHER_OPTION];

/** Free-text escape hatch used by hub-linked dropdowns. */
export const OTHER_NOT_LISTED = "Other / Not Listed";

export const BAGGAGE_TYPES = [
  "Extra Baggage",
  "Seat Selection",
  "Meal",
  "Priority Boarding",
  "Lounge Access",
  "Sports Equipment",
  "Pet In Cabin",
  "Other Add-on",
];

export const PO_SERVICE_TYPES = [
  "Visa Processing",
  "Hotel Booking",
  "Airport Transfer",
  "Tour Package",
  "Travel Insurance",
  "Passport Service",
  "Document Attestation",
  "Courier",
  "Other Service",
];

export const PO_PAYMENT_TYPES = [
  "Customer Payment",
  "Supplier Payment",
  "Advance",
  "Deposit",
  "BSP Settlement",
  "Refund",
  "Cheque Collection",
];

export const PO_PAYMENT_MODES = [
  "Bank Transfer",
  "Cash",
  "Cheque",
  "Credit Card",
  "Debit Card",
  "Online Payment",
  "Credit Note",
];

export const PASSPORT_TYPES = ["Regular", "Diplomatic", "Official", "Emergency", "Travel Document"];
export const GENDERS = ["Male", "Female", "Other"];
export const IDENTITY_DOC_TYPES = ["National ID", "Driving Licence", "Residence Permit", "Birth Certificate"];

export const emptyTaxLine = (): PoTaxLine => ({ taxCode: "", amount: "", commPercent: "" });

export const emptyTicket = (): PoTicketItem => ({
  paxType: "Adult",
  alCode: "",
  documentNo: "",
  sector: "",
  passengerName: "",
  airline: "",
  gds: "",
  cos: "Economy",
  baseFare: "",
  commPercent: "",
  tax: "",
  voidFee: "",
  markup: "",
  ticketStatus: "New Issue",
  taxLines: [],
});

export const emptyBaggage = (): PoBaggageItem => ({
  type: "Extra Baggage",
  description: "",
  passengerRef: "",
  refNumber: "",
  note: "",
  price: "",
  tax: "",
  serviceFee: "",
});

export const emptyService = (): PoOtherService => ({
  type: "Visa Processing",
  description: "",
  passengerName: "",
  refNumber: "",
  price: "",
  tax: "",
  otherFee: "",
  serviceFee: "",
});

export const emptyPassenger = (): PoPassenger => ({
  travellerName: "",
  nationality: "",
  surname: "",
  givenName: "",
  passportNumber: "",
  issuingCountry: "",
  dateOfBirth: "",
  gender: "",
  passportExpiry: "",
  passportType: "Regular",
  placeOfIssue: "",
  passportIssueDate: "",
  passportRemarks: "",
  identityDocType: "National ID",
  nationalId: "",
  secondaryDocType: "",
  secondaryDocNumber: "",
  frequentFlyerAirline: "",
  frequentFlyerNumber: "",
  visaNumber: "",
  identityRemarks: "",
});

export const emptyPayment = (date: string): PoPaymentEntry => ({
  date,
  paymentType: "Customer Payment",
  mode: "Bank Transfer",
  bankAccount: "",
  referenceNo: "",
  amount: "",
  ccFeePercent: "",
  remark: "",
});
