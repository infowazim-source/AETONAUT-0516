import { renderToBuffer } from "@react-pdf/renderer";
import { PoDocument, type PoCopy, type PoPdfData } from "./po-document";

export async function renderPoPdf(data: PoPdfData, copy: PoCopy = "supplier") {
  return renderToBuffer(PoDocument({ data, copy }) as any);
}
