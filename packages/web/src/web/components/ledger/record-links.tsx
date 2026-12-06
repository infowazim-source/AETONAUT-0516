import { Link } from "wouter";

/**
 * Drill-down links shared by the Ledger and Master Ledger tables.
 * A record with no id falls back to plain text so historical / detached rows
 * never render a dead link.
 */

const linkClass =
  "text-blue-600 hover:text-violet-600 hover:underline underline-offset-2 font-medium transition-colors";

export function InvoiceLink({
  invoiceId,
  invoiceNumber,
  className = "",
}: {
  invoiceId?: number | null;
  invoiceNumber?: string | null;
  className?: string;
}) {
  if (!invoiceNumber) return <span className="text-gray-400">-</span>;
  if (!invoiceId) return <span className={`text-gray-900 font-medium ${className}`}>{invoiceNumber}</span>;
  return (
    <Link
      href={`/invoices/${invoiceId}`}
      title={`Open invoice ${invoiceNumber}`}
      className={`${linkClass} ${className}`}
    >
      {invoiceNumber}
    </Link>
  );
}

export function PoLink({
  poId,
  poNumber,
  className = "",
}: {
  poId?: number | null;
  poNumber?: string | null;
  className?: string;
}) {
  if (!poNumber) return <span className="text-gray-400">-</span>;
  if (!poId) return <span className={`text-gray-700 ${className}`}>{poNumber}</span>;
  return (
    <Link
      href={`/purchase-orders/${poId}/edit`}
      title={`Open purchase order ${poNumber}`}
      className={`${linkClass} ${className}`}
    >
      {poNumber}
    </Link>
  );
}

export function ReceiptLink({
  receiptId,
  receiptNumber,
  paymentNumber,
  className = "",
}: {
  receiptId?: number | null;
  receiptNumber?: string | null;
  paymentNumber?: string | null;
  className?: string;
}) {
  const label = receiptNumber || paymentNumber;
  if (!label) return <span className="text-gray-400">-</span>;
  if (!receiptId) return <span className={`text-gray-900 font-medium ${className}`}>{label}</span>;
  return (
    <Link
      href={`/receipts?receipt=${receiptId}`}
      title={`Open the complete payment record for ${label}`}
      className={`${linkClass} ${className}`}
    >
      {label}
    </Link>
  );
}
