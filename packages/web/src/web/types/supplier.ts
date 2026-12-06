export const SUPPLIER_TYPES = [
  "BSP",
  "B2B",
  "IATA Agent",
  "Agent",
  "Airline",
  "Hotel",
  "Visa",
  "Insurance",
  "Tour Operator",
  "Transport",
  "Cruise",
  "Rail",
  "Other",
];

export const SUPPLIER_STATUSES = ["Active", "Suspended"];
export const PAYMENT_TERMS = ["Credit", "Cash", "Advance", "Prepaid", "BSP Settlement", "Weekly", "Fortnightly"];
export const SUPPLIER_PAYMENT_METHODS = ["Bank Transfer", "Cheque", "Cash", "Card", "BSP Direct Debit", "Online"];
export const CURRENCIES = ["LKR", "USD", "EUR", "GBP", "AED", "SGD", "INR"];
export const COUNTRIES = [
  "Sri Lanka",
  "India",
  "United Arab Emirates",
  "Qatar",
  "Singapore",
  "Malaysia",
  "United Kingdom",
  "United States",
  "Australia",
  "Other",
];

export const LEDGER_DOCUMENT_TYPES = [
  "Supplier Bill",
  "Debit Note",
  "Credit Note",
  "Adjustment",
  "BSP Settlement",
  "ADM",
  "ACM",
];

export const REFUND_STATUSES = ["Filed", "Pending", "Approved", "Rejected"];
export const BSP_EVENT_TYPES = ["ADM", "ACM", "Settlement"];
export const BSP_EVENT_STATUSES = ["Due", "Paid"];
export const DOCUMENT_CATEGORIES = [
  "Supplier Agreement",
  "Credit Agreement",
  "Bank Details",
  "Tax Certificate",
  "Contract",
  "IATA Approval",
];
export const NOTE_KINDS = ["Note", "Audit", "Activity"];

export type SupplierInput = {
  name: string;
  supplierType: string;
  iataCode: string;
  country: string;
  currency: string;
  paymentTerms: string;
  creditDays: number;
  status: string;
  contactPerson: string;
  department: string;
  mobile: string;
  officeNumber: string;
  email: string;
  website: string;
  emergencyContact: string;
  address: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branch: string;
  swift: string;
  iban: string;
  bankCurrency: string;
  paymentMethod: string;
  creditLimit: number;
  internalRemarks: string;
};

export function emptySupplier(): SupplierInput {
  return {
    name: "",
    supplierType: "Airline",
    iataCode: "",
    country: "Sri Lanka",
    currency: "LKR",
    paymentTerms: "Credit",
    creditDays: 30,
    status: "Active",
    contactPerson: "",
    department: "",
    mobile: "",
    officeNumber: "",
    email: "",
    website: "",
    emergencyContact: "",
    address: "",
    bankName: "",
    accountName: "",
    accountNumber: "",
    branch: "",
    swift: "",
    iban: "",
    bankCurrency: "LKR",
    paymentMethod: "Bank Transfer",
    creditLimit: 0,
    internalRemarks: "",
  };
}

/* ---------------- Agent Hub ---------------- */

export const AGENT_TYPES = [
  "Booking BK Agent",
  "Aeronaut Terminal Desk",
  "Direct Booking",
  "Sub Agent",
  "Web Booking",
  "Online Booking",
  "Branch",
  "Travel Agent",
  "Corporate Client",
  "Consolidator",
  "Online Partner",
];
export const AGENT_STATUSES = ["Active", "Suspended", "Blocked"];
export const AGENT_LEDGER_TYPES = ["Sale", "Receipt", "Commission Payout", "Adjustment", "Credit Note"];
export const AGENT_SERVICE_TYPES = ["Air Ticket", "Hotel", "Visa", "Insurance", "Tour Package", "Transport", "Other"];

export type AgentInput = {
  name: string;
  company: string;
  agentType: string;
  branch: string;
  country: string;
  currency: string;
  salesExecutive: string;
  status: string;
  contactPerson: string;
  mobile: string;
  officeNumber: string;
  email: string;
  address: string;
  commissionPercent: number;
  creditLimit: number;
  creditDays: number;
  paymentTerms: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchName: string;
  remarks: string;
};

export function emptyAgent(): AgentInput {
  return {
    name: "",
    company: "",
    agentType: "Sub Agent",
    branch: "",
    country: "Sri Lanka",
    currency: "LKR",
    salesExecutive: "",
    status: "Active",
    contactPerson: "",
    mobile: "",
    officeNumber: "",
    email: "",
    address: "",
    commissionPercent: 0,
    creditLimit: 0,
    creditDays: 30,
    paymentTerms: "Credit",
    bankName: "",
    accountName: "",
    accountNumber: "",
    branchName: "",
    remarks: "",
  };
}
