export type Customer = {
  id: number;
  customerCode: string | null;
  name: string;
  company: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  customerType: string;
  status: string;
  creditLimit: number;
  classification: string | null;
  priorityRank: string | null;
  directTicketingProgram: boolean;
  lastBookingStatus: string | null;
  businessType?: string | null;
  businessDetail?: string | null;
  businessRole?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  startingBalance?: number | null;
  balanceType?: "Debit" | "Credit" | null;
  startingBalanceDate?: string | null;
  openingBalanceRemarks?: string | null;
  createdAt: string;
  outstandingBalance?: number;
  availableCredit?: number;
  /** Receipts received but not yet set off against any invoice. */
  unappliedCredit?: number;
  totalInvoiced?: number;
  invoiceCount?: number;
};

export const CUSTOMER_TYPES = ["Individual", "Corporate"];
export const CUSTOMER_STATUSES = ["Active", "Hold", "Blocked"];
export const CLASSIFICATIONS = ["Standard", "Premium", "VIP"];
export const PRIORITY_RANKS = ["Normal", "High", "Critical"];
export const DOC_CATEGORIES = ["Passport", "Visa", "NIC", "Photo", "Supporting"];
export const NOTE_CATEGORIES = ["Staff", "Sales", "Finance", "Visa"];
