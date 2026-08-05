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

export const AIRLINES = [
  "Sri Lankan Airline (UL)",
  "Emirates (EK)",
  "Qatar Airways (QR)",
  "Etihad Airways (EY)",
  "Singapore Airlines (SQ)",
  "Cathay Pacific (CX)",
  "Air India (AI)",
  "IndiGo (6E)",
  "Malaysia Airlines (MH)",
  "Thai Airways (TG)",
  "Turkish Airlines (TK)",
  "Saudia (SV)",
  "Oman Air (WY)",
  "Kuwait Airways (KU)",
  "flydubai (FZ)",
  "Air Arabia (G9)",
  "Other Carrier",
];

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
