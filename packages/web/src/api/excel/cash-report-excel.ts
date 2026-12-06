import ExcelJS from "exceljs";
import type { ReportPayload } from "../routes/cashbook";

const MONEY_FMT = '#,##0.00';

export async function renderCashReportExcel(payload: ReportPayload) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Aeronaut Travels";
  wb.created = new Date();

  const sheetName = payload.title.replace(/[\\/*?:[\]]/g, "").slice(0, 31) || "Report";
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const colCount = payload.columns.length;
  const lastCol = String.fromCharCode(64 + Math.min(colCount, 26));

  // Title block
  ws.mergeCells(`A1:${lastCol}1`);
  ws.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD";
  ws.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF111827" } };

  ws.mergeCells(`A2:${lastCol}2`);
  ws.getCell("A2").value = `${payload.title} — ${payload.subtitle} · Currency: LKR`;
  ws.getCell("A2").font = { size: 10, color: { argb: "FF6B7280" } };

  ws.mergeCells(`A3:${lastCol}3`);
  ws.getCell("A3").value = payload.totals.map((t) => `${t.label}: ${t.value}`).join("    |    ");
  ws.getCell("A3").font = { bold: true, size: 10, color: { argb: "FF2563EB" } };

  ws.getRow(4).height = 6;

  // Header row
  const header = ws.getRow(5);
  payload.columns.forEach((col, i) => {
    const cell = header.getCell(i + 1);
    cell.value = col.label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    cell.alignment = { horizontal: col.align === "right" ? "right" : "left", vertical: "middle" };
    cell.border = { bottom: { style: "thin", color: { argb: "FF111827" } } };
    ws.getColumn(i + 1).width = Math.max(10, Math.round(col.width / 5.2));
  });
  header.height = 20;

  // Data rows
  payload.rows.forEach((row, ri) => {
    const r = ws.getRow(6 + ri);
    payload.columns.forEach((col, i) => {
      const cell = r.getCell(i + 1);
      const raw = row[col.key];
      if (col.money) {
        cell.value = Number(raw) || 0;
        cell.numFmt = MONEY_FMT;
        cell.alignment = { horizontal: "right" };
      } else {
        cell.value = raw === null || raw === undefined || raw === "" ? "-" : raw;
        cell.alignment = { horizontal: col.align === "right" ? "right" : "left" };
      }
      cell.font = { size: 9 };
      cell.border = { bottom: { style: "hair", color: { argb: "FFEEF0F3" } } };
    });
  });

  // Totals footer
  if (payload.totals.length > 0) {
    const foot = ws.getRow(7 + payload.rows.length);
    foot.getCell(1).value = "SUMMARY";
    foot.getCell(1).font = { bold: true, size: 9 };
    payload.totals.forEach((t, i) => {
      const cell = foot.getCell(Math.min(2 + i, colCount));
      cell.value = `${t.label}: ${t.value}`;
      cell.font = { bold: true, size: 9 };
    });
  }

  if (payload.rows.length > 0) {
    ws.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5 + payload.rows.length, column: colCount },
    };
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
