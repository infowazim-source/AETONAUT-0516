import ExcelJS from "exceljs";
import type { BspStockRow, BspStockSummary } from "../routes/bsp-stock";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-12 -> 12AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

export type BspStockExcelMeta = {
  carrier?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

const COLS: { label: string; width: number; numeric?: boolean }[] = [
  { label: "ISSUE DATE", width: 12 },
  { label: "PO NUMBER", width: 18 },
  { label: "INVOICE NUMBER", width: 20 },
  { label: "CARRIER / SUPPLIER", width: 24 },
  { label: "CUSTOMER", width: 26 },
  { label: "S-TYPE", width: 14 },
  { label: "GDS ENGINE", width: 13 },
  { label: "AL", width: 7 },
  { label: "DOCUMENT NO", width: 18 },
  { label: "SECTOR", width: 20 },
  { label: "PASSENGER NAME", width: 26 },
  { label: "COS", width: 12 },
  { label: "TOTAL (LKR)", width: 15, numeric: true },
  { label: "STATUS", width: 13 },
];

function groupByDay(rows: BspStockRow[]) {
  const map = new Map<string, BspStockRow[]>();
  for (const r of rows) {
    const key = r.issueDate || "—";
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export async function renderBspStockExcel(
  rows: BspStockRow[],
  summary: BspStockSummary,
  meta: BspStockExcelMeta = {},
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";

  const headerRowIdx = 6;
  const sheet = workbook.addWorksheet("BSP Stock Register", {
    views: [{ state: "frozen", ySplit: headerRowIdx }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const merge = (row: number) => sheet.mergeCells(row, 1, row, COLS.length);

  merge(1);
  sheet.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD — IATA BSP STOCK REGISTER";
  sheet.getCell("A1").font = { bold: true, size: 14 };

  merge(2);
  sheet.getCell("A2").value = `Carrier / Supplier: ${meta.carrier || "All carriers"}`;
  sheet.getCell("A2").font = { bold: true, size: 11, color: { argb: "FF2563EB" } };

  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} - ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All stock movements";

  merge(3);
  sheet.getCell("A3").value = `Period: ${period}   |   Generated: ${fmtDate(
    new Date().toISOString().slice(0, 10),
  )}   |   Source: Purchase Information & Bookings (auto-posted)`;
  sheet.getCell("A3").font = { size: 9, color: { argb: "FF6B7280" } };

  const summaryPairs: [string, number][] = [
    ["Documents", summary.documents],
    ["Trading Days", summary.days],
    ["Purchase Orders", summary.purchaseOrders],
    ["Stock Value (LKR)", summary.totalValue],
  ];
  summaryPairs.forEach(([label, value], i) => {
    const c = i * 2 + 1;
    const labelCell = sheet.getCell(5, c);
    labelCell.value = label;
    labelCell.font = { bold: true, size: 9 };
    const valueCell = sheet.getCell(5, c + 1);
    valueCell.value = value;
    valueCell.font = { bold: true, size: 9 };
    if (label.includes("LKR")) valueCell.numFmt = "#,##0.00";
  });

  COLS.forEach((col, i) => {
    const cell = sheet.getCell(headerRowIdx, i + 1);
    cell.value = col.label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    cell.alignment = { vertical: "middle", horizontal: col.numeric ? "right" : "left" };
    sheet.getColumn(i + 1).width = col.width;
  });
  sheet.getRow(headerRowIdx).height = 20;

  let cursor = headerRowIdx + 1;
  const firstDataRow = cursor;

  for (const [date, dayRows] of groupByDay(rows)) {
    // Day separator band
    sheet.mergeCells(cursor, 1, cursor, COLS.length);
    const band = sheet.getCell(cursor, 1);
    const dayTotal = dayRows.reduce((s, r) => s + r.total, 0);
    band.value = `${fmtDate(date)}   —   ${dayRows.length} document${dayRows.length === 1 ? "" : "s"}   ·   LKR ${dayTotal.toLocaleString(
      "en-US",
      { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    )}`;
    band.font = { bold: true, size: 9, color: { argb: "FF1F2937" } };
    band.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF2F7" } };
    cursor += 1;

    for (const row of dayRows) {
      const values: (string | number)[] = [
        fmtDate(row.issueDate),
        row.poNumber,
        row.invoiceNumber,
        row.carrierSupplier,
        row.customer,
        row.sType,
        row.gdsEngine,
        row.al,
        row.documentNo,
        row.sector,
        row.passengerName,
        row.cos,
        row.total,
        row.status,
      ];
      values.forEach((raw, i) => {
        const cell = sheet.getCell(cursor, i + 1);
        cell.value = raw === "" ? null : raw;
        if (typeof raw === "number") {
          cell.alignment = { horizontal: "right" };
          cell.numFmt = "#,##0.00";
        }
        cell.font = { size: 9 };
        cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
      });
      cursor += 1;
    }

    // Day subtotal line
    const subtotalLabel = sheet.getCell(cursor, 12);
    subtotalLabel.value = `${fmtDate(date)} subtotal`;
    subtotalLabel.font = { bold: true, size: 9 };
    subtotalLabel.alignment = { horizontal: "right" };
    const subtotalValue = sheet.getCell(cursor, 13);
    subtotalValue.value = dayTotal;
    subtotalValue.numFmt = "#,##0.00";
    subtotalValue.font = { bold: true, size: 9 };
    subtotalValue.alignment = { horizontal: "right" };
    for (let i = 1; i <= COLS.length; i++) {
      sheet.getCell(cursor, i).border = { top: { style: "hair", color: { argb: "FFD1D5DB" } } };
    }
    cursor += 1;
  }

  const totalRowIdx = cursor;
  for (let i = 0; i < COLS.length; i++) {
    const cell = sheet.getCell(totalRowIdx, i + 1);
    if (i === 0) cell.value = "GRAND TOTAL";
    if (i === 12) {
      cell.value = summary.totalValue;
      cell.numFmt = "#,##0.00";
      cell.alignment = { horizontal: "right" };
    }
    cell.font = { bold: true, size: 9 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    cell.border = { top: { style: "thin", color: { argb: "FF111827" } } };
  }

  if (rows.length > 0) {
    sheet.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: Math.max(firstDataRow, totalRowIdx - 1), column: COLS.length },
    };
  }

  // Day-by-day summary sheet
  const daily = workbook.addWorksheet("Day Summary", { views: [{ state: "frozen", ySplit: 1 }] });
  ["ISSUE DATE", "DOCUMENTS", "TOTAL (LKR)"].forEach((label, i) => {
    const cell = daily.getCell(1, i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    daily.getColumn(i + 1).width = i === 0 ? 16 : 18;
  });
  summary.byDay.forEach((d, i) => {
    daily.getCell(i + 2, 1).value = fmtDate(d.date);
    daily.getCell(i + 2, 2).value = d.documents;
    const v = daily.getCell(i + 2, 3);
    v.value = d.total;
    v.numFmt = "#,##0.00";
  });

  // S-Type breakdown
  const byType = workbook.addWorksheet("By S-Type", { views: [{ state: "frozen", ySplit: 1 }] });
  ["S-TYPE", "DOCUMENTS", "TOTAL (LKR)"].forEach((label, i) => {
    const cell = byType.getCell(1, i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    byType.getColumn(i + 1).width = i === 0 ? 20 : 18;
  });
  summary.byType.forEach((t, i) => {
    byType.getCell(i + 2, 1).value = t.sType;
    byType.getCell(i + 2, 2).value = t.documents;
    const v = byType.getCell(i + 2, 3);
    v.value = t.total;
    v.numFmt = "#,##0.00";
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
