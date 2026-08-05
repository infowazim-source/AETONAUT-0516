import { renderToBuffer } from "@react-pdf/renderer";
import { AccountLedgerDocument, type AccountLedgerMeta } from "./account-ledger-document";
import type { AccountLedgerRow, AccountLedgerSummary } from "../routes/ledger";

export async function renderAccountLedgerPdf(
  rows: AccountLedgerRow[],
  summary: AccountLedgerSummary,
  meta: AccountLedgerMeta = {}
) {
  return renderToBuffer(AccountLedgerDocument({ rows, summary, meta }) as any);
}
