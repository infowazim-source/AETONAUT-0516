import { renderToBuffer } from "@react-pdf/renderer";
import { CashStatementDocument } from "./cash-statement-document";
import type { StatementPayload } from "../routes/cashbook";

export async function renderCashStatementPdf(payload: StatementPayload) {
  return renderToBuffer(CashStatementDocument({ payload }) as any);
}
