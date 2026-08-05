import { renderToBuffer } from "@react-pdf/renderer";
import { StatementDocument } from "./statement-document";

export async function renderStatementPdf(customer: any, stmt: any) {
  return renderToBuffer(
    StatementDocument({
      customer,
      entries: stmt.entries,
      openingBalance: stmt.openingBalance,
      totalDebit: stmt.totalDebit,
      totalCredit: stmt.totalCredit,
      closingBalance: stmt.closingBalance,
    }) as any
  );
}
