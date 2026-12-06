import { renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { ChequeDocument, type ChequePdfData } from "./cheque-document";

/** Verification QR: cheque ref, leaf, bank, counterparty, amount and cheque date. */
async function buildQr(data: ChequePdfData) {
  const payload = [
    `CHEQUE:${data.chequeRef}`,
    `LEAF:${data.chequeLeafNumber}`,
    `BANK:${data.issuingBank}`,
    `FLOW:${data.flowType}`,
    `PARTY:${data.counterpartyName}`,
    `AMOUNT:LKR ${data.amount.toFixed(2)}`,
    `DUE:${data.chequeDate}`,
    `AERONAUT TRAVELS (PVT) LTD`,
  ].join("\n");
  try {
    return await QRCode.toDataURL(payload, { margin: 0, width: 220, errorCorrectionLevel: "M" });
  } catch {
    return null;
  }
}

export async function renderChequePdf(data: ChequePdfData) {
  const qrDataUrl = await buildQr(data);
  return renderToBuffer(ChequeDocument({ data: { ...data, qrDataUrl } }) as any);
}
