import { renderToBuffer } from "@react-pdf/renderer";
import { InvoiceStatementDocument } from "./invoice-statement-document";

export async function renderInvoiceStatementPdf(customer: any, rows: any[], summary: any, periodLabel: string) {
  return renderToBuffer(InvoiceStatementDocument({ customer, rows, summary, periodLabel }) as any);
}
