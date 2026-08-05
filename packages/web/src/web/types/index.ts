export type TicketItem = {
  id?: number;
  pnr: string;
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
  "Other",
];
