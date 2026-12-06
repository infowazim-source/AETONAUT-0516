import { renderToBuffer } from "@react-pdf/renderer";
import { BspStockDocument, type BspStockMeta } from "./bsp-stock-document";
import type { BspStockRow, BspStockSummary } from "../routes/bsp-stock";

export async function renderBspStockPdf(
  rows: BspStockRow[],
  summary: BspStockSummary,
  meta: BspStockMeta = {},
) {
  return renderToBuffer(BspStockDocument({ rows, summary, meta }) as any);
}
