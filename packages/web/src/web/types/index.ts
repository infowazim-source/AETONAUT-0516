export type TicketItem = {
  id?: number;
  pnr: string;
  alCode: string;
  ticketNo: string;
  passengerName: string;
  sector: string;
  airline: string;
  cos: string;
  type: string;
  baseFare: number;
  commPercent: number;
  tax: number;
  total: number;
  bAddons: number;
  otherServices: number;
  voidFee: number;
  markup: number;
  bspStatus: string;
};

export const TICKET_TYPES = ["Ticket", "Refund", "Void", "ADM", "ACM"];
export const BSP_STATUSES = ["OPEN", "REPORTED", "SETTLED"];
export const COS_OPTIONS = [
  "Economy",
  "Business",
  "First",
  "Economy/Business",
  "Business/Economy",
  "Premium Economy",
];
export const GDS_OPTIONS = ["Amadeus", "Sabre", "Galileo", "Abacus", "Other"];

export type BaggageItem = {
  id?: number;
  type: string;
  description: string | null;
  passengerName: string | null;
  refNumber: string | null;
  note: string | null;
  price?: number;
  tax?: number;
  serviceFee?: number;
  total: number;
};

export type ServiceItem = {
  id?: number;
  serviceType: string;
  description: string;
  passengerName: string;
  detail: string;
  total: number;
};

export type PaymentEntry = {
  id?: number;
  date: string;
  bank: string;
  method: string;
  reference: string;
  amount: number;
  remark: string;
};

export const SERVICE_TYPES = [
  "Visa",
  "Insurance",
  "Hotel",
  "Transfer",
  "Tour",
  "Meal",
  "Excess Baggage",
  "Passport Service",
  "Courier",
  "Other",
];

export const PAYMENT_METHODS = [
  "Cash",
  "Bank Transfer",
  "Online Bank Transfer",
  "Cash Deposit",
  "Cheque",
  "Card Payments",
  "Credit Card",
  "Debit Card",
  "Customer Available Credit",
  "Other",
];

/** Bank accounts offered on the Record Payment / Receipt form. */
export const RECEIPT_BANK_OPTIONS = [
  "AT-Commercial Bank-01409",
  "AT-NTB Bank-11036",
  "WZ-COM BANK PERSONAL",
  "WZ-NTB PERSONAL",
];
