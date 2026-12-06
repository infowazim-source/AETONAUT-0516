import { renderToBuffer } from "@react-pdf/renderer";
import { DuePaymentsDocument, type DuePaymentsMeta } from "./due-payments-document";
import type { DuePaymentRow, DuePaymentsSummary } from "../routes/due-payments";

export async function renderDuePaymentsPdf(
  rows: DuePaymentRow[],
  summary: DuePaymentsSummary,
  meta: DuePaymentsMeta = {}
) {
  return renderToBuffer(DuePaymentsDocument({ rows, summary, meta }) as any);
}
