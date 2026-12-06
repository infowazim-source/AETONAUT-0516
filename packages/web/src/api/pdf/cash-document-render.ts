import { renderToBuffer } from "@react-pdf/renderer";
import { CashDocument, type CashDocumentData } from "./cash-document";

export async function renderCashDocumentPdf(entry: CashDocumentData) {
  return renderToBuffer(CashDocument({ data: entry }) as any);
}
