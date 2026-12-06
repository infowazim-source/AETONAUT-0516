export type LedgerRow = {
  /** Drill-down targets for the clickable PO / Invoice cells. */
  invoiceId?: number | null;
  poId?: number | null;
  issueDate: string;
  type: string;
  poNumber: string | null;
  invoiceNumber: string;
  bookingRef: string | null;
  carrierSupplier: string | null;
  gds: string | null;
  airline: string | null;
  agent: string | null;
  customer: string;
  ticketNo: string | null;
  passenger: string;
  sector: string | null;
  cos: string | null;
  baseFare: number;
  commPercent: number;
  commAmount: number;
  netFare: number;
  tax: number;
  ticketTotal: number;
  bAddons: number;
  otherServices: number;
  voidFee: number;
  markup: number;
  invAmount: number;
  paid: number;
  due: number;
  dueDate: string;
  bspStatus: string;
  paymentStatus: string;
};

export const LEDGER_COLUMNS: { key: keyof LedgerRow; label: string; align?: "right" }[] = [
  { key: "issueDate", label: "Issue Date" },
  { key: "type", label: "Type" },
  { key: "poNumber", label: "PO Number" },
  { key: "invoiceNumber", label: "Invoice #" },
  { key: "bookingRef", label: "Booking Ref" },
  { key: "carrierSupplier", label: "Carrier Supplier" },
  { key: "gds", label: "GDS" },
  { key: "airline", label: "AL" },
  { key: "agent", label: "Agent" },
  { key: "customer", label: "Customer" },
  { key: "ticketNo", label: "Ticket No" },
  { key: "passenger", label: "Passenger" },
  { key: "sector", label: "Sector" },
  { key: "cos", label: "COS" },
  { key: "baseFare", label: "Base Fare", align: "right" },
  { key: "commPercent", label: "Comm %", align: "right" },
  { key: "commAmount", label: "Comm Amt", align: "right" },
  { key: "netFare", label: "Net Fare", align: "right" },
  { key: "tax", label: "Tax", align: "right" },
  { key: "ticketTotal", label: "Ticket Total", align: "right" },
  { key: "bAddons", label: "B & Add-ons", align: "right" },
  { key: "otherServices", label: "Other/S", align: "right" },
  { key: "voidFee", label: "Void Fee", align: "right" },
  { key: "markup", label: "Markup", align: "right" },
  { key: "invAmount", label: "Inv Amount", align: "right" },
  { key: "paid", label: "Paid", align: "right" },
  { key: "due", label: "Due", align: "right" },
  { key: "dueDate", label: "Due Date" },
  { key: "bspStatus", label: "BSP Status" },
  { key: "paymentStatus", label: "Payment Status" },
];

export type LedgerCopy = "office" | "customer";

/** Columns shown on the CUSTOMER COPY — all cost/margin columns are withheld. */
export const CUSTOMER_COPY_KEYS: (keyof LedgerRow)[] = [
  "issueDate",
  "type",
  "poNumber",
  "invoiceNumber",
  "bookingRef",
  "carrierSupplier",
  "gds",
  "airline",
  "agent",
  "customer",
  "ticketNo",
  "passenger",
  "sector",
  "cos",
  "otherServices",
  "voidFee",
  "invAmount",
  "paid",
  "due",
  "dueDate",
  "bspStatus",
  "paymentStatus",
];

export function ledgerColumnsFor(copy: LedgerCopy) {
  if (copy === "customer") return LEDGER_COLUMNS.filter((c) => CUSTOMER_COPY_KEYS.includes(c.key));
  return LEDGER_COLUMNS;
}
