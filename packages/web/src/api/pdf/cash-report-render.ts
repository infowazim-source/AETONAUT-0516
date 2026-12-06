import { renderToBuffer } from "@react-pdf/renderer";
import { CashReportDocument } from "./cash-report-document";
import type { ReportPayload } from "../routes/cashbook";

export async function renderCashReportPdf(payload: ReportPayload) {
  return renderToBuffer(CashReportDocument({ payload }) as any);
}
