import { renderToBuffer } from "@react-pdf/renderer";
import { InvoiceDocument, type InvoicePdfData } from "./invoice-document";

export async function renderInvoicePdf(data: InvoicePdfData) {
  return renderToBuffer(InvoiceDocument(data) as any);
}
