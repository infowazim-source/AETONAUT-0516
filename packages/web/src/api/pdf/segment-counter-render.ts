import { renderToBuffer } from "@react-pdf/renderer";
import { SegmentCounterDocument, type SegmentMeta } from "./segment-counter-document";
import type { SegmentRow, SegmentSummary } from "../routes/segments";

export async function renderSegmentCounterPdf(
  rows: SegmentRow[],
  summary: SegmentSummary,
  meta: SegmentMeta = {}
) {
  return renderToBuffer(SegmentCounterDocument({ rows, summary, meta }) as any);
}
