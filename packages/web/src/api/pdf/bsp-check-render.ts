import { renderToBuffer } from "@react-pdf/renderer";
import { BspCheckDocument } from "./bsp-check-document";
import type { BspCheckRow, BspCheckSummary, BspStatementMeta } from "../routes/bsp-check";

export async function renderBspCheckPdf(
  statement: BspStatementMeta,
  rows: BspCheckRow[],
  summary: BspCheckSummary
) {
  return renderToBuffer(BspCheckDocument({ statement, rows, summary }) as any);
}
