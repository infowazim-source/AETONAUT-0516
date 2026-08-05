# Task Log — v4: Invoice Delete Control + Customer Statement Center

## Scope decisions (practical simplifications given current schema)
- No separate tax/notes/attachments tables exist on invoices yet — cascade delete covers: invoice header,
  ticket items, service items, payments (all already onDelete:"cascade" FKs). Audit log entry written BEFORE
  delete captures invoice number/customer/total for permanent record (acts as the "Archive Audit Table").
- Customer Ledger (manual debit/credit) has no FK to invoices, so it is not touched by invoice delete —
  matches existing architecture (ledger entries are manually maintained, not auto-synced).
- "Delete Payments Also" vs "Unlink Payments Only": since invoicePayments are invoice-scoped child rows with
  no independent existence in this schema, both options result in payment rows being removed with the invoice;
  the distinction is preserved in the confirmation UI/audit reason text for clarity, not as different DB behavior.
- Customer Type / Branch dropdown filters and Credit Notes/Refunds/Treasury are not part of current schema —
  skipped. Statement Center filters implemented: Date From/To, Status; driven live from Invoice Center data
  (real invoices/payments), not stale ledger snapshots.

## Plan
1. Schema: invoiceAuditLog (invoiceId nullable, invoiceNumber, action, performedBy, reason, detail, createdAt)
2. API (invoices.ts): log audit on create/update; new routes:
   - POST /:id/duplicate
   - POST /:id/payments (quick record payment)
   - GET /:id/audit
   - DELETE /:id now logs a final "Deleted" audit entry (with reason + paymentAction) before cascading delete
3. Frontend:
   - components/invoice-actions-menu.tsx (dropdown: View/Edit/Download PDF/Print/Email/Duplicate/Record
     Payment/Audit Trail/Delete)
   - components/delete-invoice-modal.tsx (confirmation + checkbox gate + linked-payments radio choice)
   - components/record-payment-modal.tsx
   - components/audit-trail-modal.tsx
   - Wire menu into invoice-detail.tsx and invoices.tsx (per-row)
4. Customer Statement Center (replaces old ledger-based Statement tab with invoice-driven live view):
   - API: GET /api/customers/:id/invoice-statement (filters: dateFrom, dateTo, status) -> rows + summary
     (totalInvoices, totalSales, totalPayments, outstandingBalance, overdueAmount, creditBalance)
   - GET /api/customers/:id/invoice-statement/pdf, /excel
   - Frontend: rewrite statement-tab.tsx — filters row, summary bar, colored status table, action buttons
     (Download PDF / Export Excel / Print / Email stub / View Invoice / Open Ledger / Audit Trail)

## Status: executing

## 04AUG26 — Payments & Receipts tab COMPLETE (verified)
- receipt-form-modal.tsx + allocate-credit-modal.tsx created; /receipts route added to app.tsx
- Fixed customer field: /api/customers returns `name` (not customerName)
- bun run build clean
- Verified live: 3 tabs, FIFO fill, save (RCPT-...-000002 LKR 900,000 → 2 invoices, 00035 Paid / 00036 Partial 109,002), receipt PDF w/ set-off table, Apply Credit modal, Invoice Set-Off tab w/ Reverse, Overpayments & Credit tab
- Verified dashboard credit-exposure rewrite, /invoices Day-to-Day, /master-ledger Day-to-Day + Export
### Pending
- Wipe test data (awaiting user confirm)
- Invoice delete UI (cascade modal), Customer Statement Center rewrite
