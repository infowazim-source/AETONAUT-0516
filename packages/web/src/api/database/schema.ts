import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const customers = sqliteTable("customers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerCode: text("customer_code").unique(),
  name: text("name").notNull(),
  company: text("company"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  customerType: text("customer_type").notNull().default("Individual"), // Individual, Corporate
  status: text("status").notNull().default("Active"), // Active, Hold, Blocked
  creditLimit: real("credit_limit").notNull().default(0),
  classification: text("classification").default("Standard"), // Standard, Premium, VIP
  priorityRank: text("priority_rank").default("Normal"), // Normal, High, Critical
  directTicketingProgram: integer("direct_ticketing_program", { mode: "boolean" }).notNull().default(false),
  lastBookingStatus: text("last_booking_status"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const customerLedger = sqliteTable("customer_ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerId: integer("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  description: text("description").notNull(),
  debit: real("debit").notNull().default(0),
  credit: real("credit").notNull().default(0),
  balance: real("balance").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const travelers = sqliteTable("travelers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerId: integer("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  surname: text("surname").notNull(),
  otherNames: text("other_names"),
  passportNumber: text("passport_number"),
  nationality: text("nationality"),
  dob: text("dob"),
  expiryDate: text("expiry_date"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const customerDocuments = sqliteTable("customer_documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerId: integer("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  category: text("category").notNull(), // Passport, Visa, NIC, Photo, Supporting
  fileName: text("file_name").notNull(),
  fileKey: text("file_key").notNull(),
  contentType: text("content_type"),
  expiryDate: text("expiry_date"),
  uploadedAt: integer("uploaded_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const customerNotes = sqliteTable("customer_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerId: integer("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  category: text("category").notNull().default("Staff"), // Staff, Sales, Finance, Visa
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const purchaseOrders = sqliteTable("purchase_orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poNumber: text("po_number").notNull().unique(),
  customerId: integer("customer_id").references(() => customers.id),
  customerName: text("customer_name"),
  customerCode: text("customer_code"),
  pnr: text("pnr"), // airline PNR
  bookingPnr: text("booking_pnr"),
  status: text("status").notNull().default("Draft"), // Draft, Issued, Completed, Cancelled, Invoiced
  notes: text("notes"), // internal remarks
  // Section 1 — purchase information & bookings
  targetService: text("target_service").default("Air Ticket"),
  airlineSelection: text("airline_selection"),
  carrierSupplier: text("carrier_supplier"),
  gds: text("gds"),
  bookingAgent: text("booking_agent"),
  bookingPurpose: text("booking_purpose").default("Ticket Issue"),
  issueDate: text("issue_date"), // YYYY-MM-DD
  dueDate: text("due_date"), // YYYY-MM-DD
  useCustomDueDate: integer("use_custom_due_date", { mode: "boolean" }).notNull().default(false),
  invoiceNumber: text("invoice_number"),
  postBspStockRegister: integer("post_bsp_stock", { mode: "boolean" }).notNull().default(true),
  postSegmentCenter: integer("post_segment_center", { mode: "boolean" }).notNull().default(true),
  postTicketSalesLedger: integer("post_ticket_ledger", { mode: "boolean" }).notNull().default(true),
  postBspSettlementLedger: integer("post_bsp_settlement", { mode: "boolean" }).notNull().default(true),
  baseCurrency: text("base_currency").notNull().default("LKR"),
  gdsItinerary: text("gds_itinerary"),
  // Rolled-up financial audit summary
  baseFareTotal: real("base_fare_total").notNull().default(0),
  commissionTotal: real("commission_total").notNull().default(0),
  markupTotal: real("markup_total").notNull().default(0),
  taxTotal: real("tax_total").notNull().default(0),
  baggageTotal: real("baggage_total").notNull().default(0),
  otherServicesTotal: real("other_services_total").notNull().default(0),
  voidFeeTotal: real("void_fee_total").notNull().default(0),
  combinedTicketTotal: real("combined_ticket_total").notNull().default(0),
  netPayableSupplier: real("net_payable_supplier").notNull().default(0),
  grandTotalCustomer: real("grand_total_customer").notNull().default(0),
  profitTotal: real("profit_total").notNull().default(0),
  totalReceived: real("total_received").notNull().default(0),
  totalPaid: real("total_paid").notNull().default(0),
  outstandingDebt: real("outstanding_debt").notNull().default(0),
  segmentCount: integer("segment_count").notNull().default(0),
  issuedAt: integer("issued_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Section 3 — Ticket Items Detailed Ledger (one row per passenger ticket). */
export const poTicketItems = sqliteTable("po_ticket_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poId: integer("po_id")
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: "cascade" }),
  paxType: text("pax_type").notNull().default("Adult"), // Adult, Child, Infant
  alCode: text("al_code"), // 3-digit airline numeric code e.g. 603
  documentNo: text("document_no"),
  sector: text("sector"),
  passengerName: text("passenger_name"),
  airline: text("airline"),
  gds: text("gds"),
  segmentCount: integer("segment_count").notNull().default(0),
  cos: text("cos").default("Economy"),
  baseFare: real("base_fare").notNull().default(0),
  commPercent: real("comm_percent").notNull().default(0),
  commAmount: real("comm_amount").notNull().default(0),
  netFare: real("net_fare").notNull().default(0),
  tax: real("tax").notNull().default(0),
  balancePayable: real("balance_payable").notNull().default(0),
  voidFee: real("void_fee").notNull().default(0),
  markup: real("markup").notNull().default(0),
  lineTotal: real("line_total").notNull().default(0),
  ticketStatus: text("ticket_status").notNull().default("New Issue"), // New Issue, Reissue, EMD, Void, No-Show, Refund, ADM, ACM, custom
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Section 4 — Tax Lines breakdown, per ticket item. */
export const poTicketTaxes = sqliteTable("po_ticket_taxes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poId: integer("po_id")
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: "cascade" }),
  ticketItemId: integer("ticket_item_id").references(() => poTicketItems.id, { onDelete: "cascade" }),
  paxIndex: integer("pax_index").notNull().default(0),
  taxCode: text("tax_code").notNull(),
  amount: real("amount").notNull().default(0),
  commPercent: real("comm_percent").notNull().default(0),
  commAmount: real("comm_amount").notNull().default(0),
  netTax: real("net_tax").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Section 5 — Baggage and add-ons. */
export const poBaggageItems = sqliteTable("po_baggage_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poId: integer("po_id")
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: "cascade" }),
  type: text("type").notNull().default("Extra Baggage"),
  description: text("description"),
  passengerRef: text("passenger_ref"),
  price: real("price").notNull().default(0),
  tax: real("tax").notNull().default(0),
  serviceFee: real("service_fee").notNull().default(0),
  lineTotal: real("line_total").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Section 6 — Other services (visa, hotel, transfers, tours). */
export const poOtherServices = sqliteTable("po_other_services", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poId: integer("po_id")
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: "cascade" }),
  type: text("type").notNull().default("Visa Processing"),
  description: text("description"),
  passengerName: text("passenger_name"),
  refNumber: text("ref_number"),
  price: real("price").notNull().default(0),
  tax: real("tax").notNull().default(0),
  otherFee: real("other_fee").notNull().default(0),
  serviceFee: real("service_fee").notNull().default(0), // markup
  lineTotal: real("line_total").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Section 7 — Advanced passenger information (passport + identity records). */
export const poPassengers = sqliteTable("po_passengers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poId: integer("po_id")
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: "cascade" }),
  ticketItemId: integer("ticket_item_id").references(() => poTicketItems.id, { onDelete: "cascade" }),
  travellerName: text("traveller_name"),
  // passport information
  nationality: text("nationality"),
  surname: text("surname"),
  givenName: text("given_name"),
  passportNumber: text("passport_number"),
  issuingCountry: text("issuing_country"),
  dateOfBirth: text("date_of_birth"),
  gender: text("gender"),
  passportExpiry: text("passport_expiry"),
  passportType: text("passport_type").default("Regular"),
  placeOfIssue: text("place_of_issue"),
  passportIssueDate: text("passport_issue_date"),
  passportScanKey: text("passport_scan_key"),
  passportRemarks: text("passport_remarks"),
  // identity information
  identityDocType: text("identity_doc_type").default("National ID"),
  nationalId: text("national_id"),
  secondaryDocType: text("secondary_doc_type"),
  secondaryDocNumber: text("secondary_doc_number"),
  frequentFlyerAirline: text("frequent_flyer_airline"),
  frequentFlyerNumber: text("frequent_flyer_number"),
  visaNumber: text("visa_number"),
  identityScanKey: text("identity_scan_key"),
  identityRemarks: text("identity_remarks"),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Section 9 — Payment details registered against the PO. */
export const poPayments = sqliteTable("po_payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poId: integer("po_id")
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  paymentType: text("payment_type").notNull().default("Customer Payment"),
  mode: text("mode").notNull().default("Bank Transfer"),
  bankAccount: text("bank_account"),
  referenceNo: text("reference_no"),
  amount: real("amount").notNull().default(0),
  ccFeePercent: real("cc_fee_percent").notNull().default(0),
  ccFeeAmount: real("cc_fee_amount").notNull().default(0),
  netAmount: real("net_amount").notNull().default(0),
  remark: text("remark"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const bankAccounts = sqliteTable("bank_accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bankName: text("bank_name").notNull(),
  accountNumber: text("account_number").notNull(),
  branch: text("branch"),
  swift: text("swift"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const invoices = sqliteTable("invoices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  invoiceNumber: text("invoice_number").notNull().unique(),
  poId: integer("po_id").references(() => purchaseOrders.id),
  poNumber: text("po_number"),
  customerId: integer("customer_id").references(() => customers.id),
  customerName: text("customer_name").notNull(),
  customerCompany: text("customer_company"),
  customerAddress: text("customer_address"),
  customerPhone: text("customer_phone"),
  customerEmail: text("customer_email"),
  pnr: text("pnr"),
  gds: text("gds"), // Amadeus, Sabre, Galileo, Abacus...
  agent: text("agent"), // issuing agent name
  bookingRef: text("booking_ref"),
  issueDate: text("issue_date").notNull(), // YYYY-MM-DD
  dueDate: text("due_date").notNull(),
  ticketSubtotal: real("ticket_subtotal").notNull().default(0),
  otherServicesTotal: real("other_services_total").notNull().default(0),
  invoiceTotal: real("invoice_total").notNull().default(0),
  paymentsReceivedTotal: real("payments_received_total").notNull().default(0),
  balanceDue: real("balance_due").notNull().default(0),
  status: text("status").notNull().default("Draft"), // Draft, Sent, Partial, Paid, Overdue
  cardSurchargeNote: text("card_surcharge_note").default(
    "Visa & MasterCard +3.5% | AMEX +4% on the full amount."
  ),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const invoiceTicketItems = sqliteTable("invoice_ticket_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  invoiceId: integer("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  pnr: text("pnr"),
  ticketNo: text("ticket_no"),
  passengerName: text("passenger_name").notNull(),
  sector: text("sector"),
  airline: text("airline"),
  cos: text("cos"), // class of service
  type: text("type").notNull().default("Ticket"), // Ticket, Refund, Void, ADM, ACM
  baseFare: real("base_fare").notNull().default(0),
  commPercent: real("comm_percent").notNull().default(0),
  commAmount: real("comm_amount").notNull().default(0),
  netFare: real("net_fare").notNull().default(0),
  tax: real("tax").notNull().default(0),
  total: real("total").notNull().default(0), // TICKET TOTAL = netFare + tax
  bAddons: real("b_addons").notNull().default(0), // Baggage & Add-ons
  otherServices: real("other_services").notNull().default(0),
  voidFee: real("void_fee").notNull().default(0),
  markup: real("markup").notNull().default(0),
  invAmount: real("inv_amount").notNull().default(0), // total + bAddons + otherServices + markup - voidFee
  bspStatus: text("bsp_status").notNull().default("OPEN"), // OPEN, REPORTED, SETTLED
  sortOrder: integer("sort_order").notNull().default(0),
});

export const invoiceServiceItems = sqliteTable("invoice_service_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  invoiceId: integer("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  serviceType: text("service_type").notNull(), // Visa, Meal, Excess Baggage, Hotel, Transfer, Tour, Insurance, Passport, Courier, Other
  description: text("description").notNull(),
  passengerName: text("passenger_name"),
  detail: text("detail"),
  total: real("total").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const invoicePayments = sqliteTable("invoice_payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  invoiceId: integer("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  date: text("date").notNull(), // YYYY-MM-DD
  bank: text("bank"),
  method: text("method").notNull(), // Cash, Bank Transfer, Online Bank Transfer, Cash Deposit, Cheque, Card Payments, Credit Card, Debit Card, Other
  reference: text("reference"), // Bank Reference
  amount: real("amount").notNull().default(0),
  remark: text("remark"),
});

export const invoiceAuditLog = sqliteTable("invoice_audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  invoiceId: integer("invoice_id"), // no FK — must survive after invoice is deleted (archive record)
  invoiceNumber: text("invoice_number").notNull(),
  customerName: text("customer_name"),
  action: text("action").notNull(), // Created, Updated, Payment Recorded, Duplicated, Deleted
  performedBy: text("performed_by").notNull().default("Admin User"),
  reason: text("reason"),
  detail: text("detail"), // free-text / JSON snapshot
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * Money received from a customer. A receipt is customer-scoped (NOT invoice-scoped),
 * so a single receipt can be set off against many invoices, or none at all — in which
 * case the unallocated remainder becomes customer credit.
 */
export const receipts = sqliteTable("receipts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  receiptNumber: text("receipt_number").notNull().unique(), // RCPT-YYYYMMDD-000001
  paymentNumber: text("payment_number").notNull(), // PAY-000001
  customerId: integer("customer_id").references(() => customers.id),
  customerName: text("customer_name").notNull(),
  customerCode: text("customer_code"),
  paymentDate: text("payment_date").notNull(), // YYYY-MM-DD
  paymentMethod: text("payment_method").notNull(),
  bank: text("bank"),
  referenceNumber: text("reference_number"),
  amount: real("amount").notNull().default(0),
  receivedBy: text("received_by").notNull().default("Staff"),
  remark: text("remark"),
  status: text("status").notNull().default("Unallocated"), // Unallocated, Partially Allocated, Allocated
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Set-off line: how much of a receipt was applied to a given invoice. */
export const receiptAllocations = sqliteTable("receipt_allocations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  receiptId: integer("receipt_id")
    .notNull()
    .references(() => receipts.id, { onDelete: "cascade" }),
  invoiceId: integer("invoice_id").references(() => invoices.id, { onDelete: "cascade" }),
  invoiceNumber: text("invoice_number").notNull(),
  amountApplied: real("amount_applied").notNull().default(0),
  allocatedOn: text("allocated_on").notNull(), // YYYY-MM-DD
  note: text("note"),
});

/* ============================================================
 * SUPPLIER HUB & CARRIER LEDGER
 * ==========================================================*/

export const suppliers = sqliteTable("suppliers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierCode: text("supplier_code").notNull().unique(), // SUP-00001
  // 1 — Basic information
  name: text("name").notNull(),
  supplierType: text("supplier_type").notNull().default("Airline"),
  iataCode: text("iata_code"),
  country: text("country").default("Sri Lanka"),
  currency: text("currency").notNull().default("LKR"),
  paymentTerms: text("payment_terms").default("Credit"),
  creditDays: integer("credit_days").notNull().default(30),
  status: text("status").notNull().default("Active"), // Active, Suspended
  // 2 — Contact information
  contactPerson: text("contact_person"),
  department: text("department"),
  mobile: text("mobile"),
  officeNumber: text("office_number"),
  email: text("email"),
  website: text("website"),
  emergencyContact: text("emergency_contact"),
  address: text("address"),
  // 3 — Banking information
  bankName: text("bank_name"),
  accountName: text("account_name"),
  accountNumber: text("account_number"),
  branch: text("branch"),
  swift: text("swift"),
  iban: text("iban"),
  bankCurrency: text("bank_currency").default("LKR"),
  paymentMethod: text("payment_method").default("Bank Transfer"),
  // 4 — Credit limit & exposure
  creditLimit: real("credit_limit").notNull().default(0),
  // 13 — Notes
  internalRemarks: text("internal_remarks"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 6 — Carrier ledger: manual/posted entries (ADM, ACM, adjustments, debit notes, BSP settlement). */
export const supplierLedger = sqliteTable("supplier_ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  date: text("date").notNull(), // YYYY-MM-DD
  documentType: text("document_type").notNull().default("Adjustment"),
  documentNumber: text("document_number"),
  description: text("description").notNull(),
  airline: text("airline"),
  debit: real("debit").notNull().default(0),
  credit: real("credit").notNull().default(0),
  status: text("status").notNull().default("Posted"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 8 — Payment history. */
export const supplierPayments = sqliteTable("supplier_payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  paymentDate: text("payment_date").notNull(),
  method: text("method").notNull().default("Bank Transfer"),
  bank: text("bank"),
  reference: text("reference"),
  amount: real("amount").notNull().default(0),
  remark: text("remark"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 9 — Refund ledger. */
export const supplierRefunds = sqliteTable("supplier_refunds", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  refundNo: text("refund_no").notNull(),
  refundDate: text("refund_date"),
  ticketNumber: text("ticket_number"),
  passenger: text("passenger"),
  airline: text("airline"),
  amount: real("amount").notNull().default(0),
  status: text("status").notNull().default("Filed"), // Filed, Approved, Pending, Rejected
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 10 — Credit notes. */
export const supplierCreditNotes = sqliteTable("supplier_credit_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  cnNumber: text("cn_number").notNull(),
  date: text("date").notNull(),
  amount: real("amount").notNull().default(0),
  appliedTo: text("applied_to"),
  balance: real("balance").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 11 — BSP / airline summary counters (manually maintained + auto-derived). */
export const supplierBspEvents = sqliteTable("supplier_bsp_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  eventType: text("event_type").notNull(), // ADM, ACM, Settlement
  reference: text("reference"),
  date: text("date"),
  amount: real("amount").notNull().default(0),
  status: text("status").notNull().default("Due"), // Due, Paid
  note: text("note"),
});

/** 12 — Attachments. */
export const supplierDocuments = sqliteTable("supplier_documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  category: text("category").notNull(), // Supplier Agreement, Credit Agreement, Bank Details, Tax Certificate, Contract, IATA Approval
  fileName: text("file_name").notNull(),
  fileKey: text("file_key").notNull(),
  contentType: text("content_type"),
  uploadedAt: integer("uploaded_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 13 — Notes / audit trail / activity log. */
export const supplierNotes = sqliteTable("supplier_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("Note"), // Note, Audit, Activity
  actor: text("actor").default("System"),
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/* ============================================================
 * AGENT HUB
 * ==========================================================*/

export const agents = sqliteTable("agents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  agentCode: text("agent_code").notNull().unique(), // AGT-00001
  name: text("name").notNull(),
  company: text("company"),
  agentType: text("agent_type").notNull().default("Sub Agent"), // Sub Agent, Corporate Client, Travel Agent, Consolidator, Online Partner
  branch: text("branch"),
  country: text("country").default("Sri Lanka"),
  currency: text("currency").notNull().default("LKR"),
  salesExecutive: text("sales_executive"),
  status: text("status").notNull().default("Active"), // Active, Suspended, Blocked
  // contact
  contactPerson: text("contact_person"),
  mobile: text("mobile"),
  officeNumber: text("office_number"),
  email: text("email"),
  address: text("address"),
  // commercial
  commissionPercent: real("commission_percent").notNull().default(0),
  creditLimit: real("credit_limit").notNull().default(0),
  creditDays: integer("credit_days").notNull().default(30),
  paymentTerms: text("payment_terms").default("Credit"),
  // banking
  bankName: text("bank_name"),
  accountName: text("account_name"),
  accountNumber: text("account_number"),
  branchName: text("branch_name"),
  remarks: text("remarks"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Agent sales / booking production rows. */
export const agentSales = sqliteTable("agent_sales", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  agentId: integer("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  reference: text("reference"), // invoice / PO / ticket
  passenger: text("passenger"),
  airline: text("airline"),
  serviceType: text("service_type").default("Air Ticket"),
  saleAmount: real("sale_amount").notNull().default(0),
  commissionPercent: real("commission_percent").notNull().default(0),
  commissionAmount: real("commission_amount").notNull().default(0),
  netAmount: real("net_amount").notNull().default(0),
  status: text("status").notNull().default("Confirmed"),
});

/** Agent ledger: receipts, payouts and adjustments. */
export const agentLedger = sqliteTable("agent_ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  agentId: integer("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  documentType: text("document_type").notNull().default("Receipt"), // Sale, Receipt, Commission Payout, Adjustment, Credit Note
  documentNumber: text("document_number"),
  description: text("description").notNull(),
  debit: real("debit").notNull().default(0),
  credit: real("credit").notNull().default(0),
  status: text("status").notNull().default("Posted"),
});

/** Agent notes / activity. */
export const agentNotes = sqliteTable("agent_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  agentId: integer("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("Note"),
  actor: text("actor").default("System"),
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});
