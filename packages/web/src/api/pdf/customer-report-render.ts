import { renderToBuffer } from "@react-pdf/renderer";
import { CustomerReportDocument, type CustomerReportPayload } from "./customer-report-document";

export async function renderCustomerReportPdf(data: CustomerReportPayload | any) {
  return renderToBuffer(CustomerReportDocument({ data }) as any);
}
