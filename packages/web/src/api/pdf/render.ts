import { renderToBuffer } from "@react-pdf/renderer";
import { BulkInvoiceDocument, InvoiceDocument, type InvoicePdfData } from "./invoice-document";

export async function renderInvoicePdf(data: InvoicePdfData) {
  return renderToBuffer(InvoiceDocument(data) as any);
}

/** One PDF containing every invoice passed in, one page per invoice. */
export async function renderBulkInvoicePdf(invoices: InvoicePdfData[], title?: string) {
  return renderToBuffer(BulkInvoiceDocument({ invoices, title }) as any);
}
