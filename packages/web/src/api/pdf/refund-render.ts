import { renderToBuffer } from "@react-pdf/renderer";
import { RefundDocument, type RefundPdfData, type RefundPdfKind } from "./refund-document";

export async function renderRefundPdf(data: RefundPdfData, kind: RefundPdfKind = "form") {
  return renderToBuffer(RefundDocument({ data, kind }) as any);
}
