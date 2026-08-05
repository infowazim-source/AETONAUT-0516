import { renderToBuffer } from "@react-pdf/renderer";
import { LedgerDocument, type LedgerCopy } from "./ledger-document";
import type { LedgerRow } from "../routes/ledger";

export async function renderLedgerPdf(
  rows: LedgerRow[],
  summary: { globalSales: number; consolidatedGdsCost: number; consolidatedMarkupProfit: number; outstandingBalance: number },
  copy: LedgerCopy = "office"
) {
  return renderToBuffer(LedgerDocument({ rows, summary, copy }) as any);
}
