import { renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { ReceiptDocument, type ReceiptPdfData } from "./receipt-document";

/** Verification QR: receipt no, customer, amount and date. */
async function buildQr(data: ReceiptPdfData) {
  const payload = [
    `RECEIPT:${data.receiptNumber}`,
    `PAYMENT:${data.paymentNumber}`,
    `CUSTOMER:${data.customerName}`,
    `AMOUNT:LKR ${data.amount.toFixed(2)}`,
    `DATE:${data.paymentDate}`,
    `AERONAUT TRAVELS (PVT) LTD`,
  ].join("\n");
  try {
    return await QRCode.toDataURL(payload, { margin: 0, width: 220, errorCorrectionLevel: "M" });
  } catch {
    return null;
  }
}

export async function renderReceiptPdf(data: ReceiptPdfData) {
  const qrDataUrl = await buildQr(data);
  return renderToBuffer(ReceiptDocument({ data: { ...data, qrDataUrl } }) as any);
}
