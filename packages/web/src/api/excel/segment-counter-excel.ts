import ExcelJS from "exceljs";
import type { SegmentRow, SegmentSummary } from "../routes/segments";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-06-12 -> 12JUN26 */
function fmtDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

export type SegmentExcelMeta = {
  agent?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

const COLS: { label: string; width: number; numeric?: boolean }[] = [
  { label: "#", width: 6, numeric: true },
  { label: "ISSUE DATE", width: 12 },
  { label: "AIRLINE SELECTION", width: 28 },
  { label: "AL CODE", width: 10 },
  { label: "INVOICE NUMBER", width: 22 },
  { label: "DOCUMENT NO", width: 20 },
  { label: "SECTOR", width: 26 },
  { label: "PASSENGER", width: 26 },
  { label: "PO NUMBER", width: 20 },
  { label: "BK AGENT", width: 22 },
  { label: "GDS", width: 12 },
  { label: "SEGMENT", width: 11, numeric: true },
];

export async function renderSegmentCounterExcel(
  rows: SegmentRow[],
  summary: SegmentSummary,
  meta: SegmentExcelMeta = {}
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";

  const headerRowIdx = 6;
  const sheet = workbook.addWorksheet("Segment Counter", {
    views: [{ state: "frozen", ySplit: headerRowIdx }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const merge = (row: number) => sheet.mergeCells(row, 1, row, COLS.length);

  merge(1);
  sheet.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD — SEGMENT COUNTER";
  sheet.getCell("A1").font = { bold: true, size: 14 };

  merge(2);
  sheet.getCell("A2").value = `Booking BK Agent: ${meta.agent || "All booking agents"}`;
  sheet.getCell("A2").font = { bold: true, size: 11, color: { argb: "FF2563EB" } };

  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} - ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All bookings";

  merge(3);
  sheet.getCell("A3").value = `Period: ${period}   |   Generated: ${fmtDate(
    new Date().toISOString().slice(0, 10)
  )}   |   Segment rule: points travelled minus one (CMB-MAA = 1, CMB-MAA-CMB = 2)`;
  sheet.getCell("A3").font = { size: 9, color: { argb: "FF6B7280" } };

  const summaryPairs: [string, number][] = [
    ["Total Segments", summary.totalSegments],
    ["Ticket Lines", summary.tickets],
    ["Purchase Orders", summary.purchaseOrders],
    ["Booking Desks", summary.agents],
  ];
  summaryPairs.forEach(([label, value], i) => {
    const c = i * 2 + 1;
    const labelCell = sheet.getCell(5, c);
    labelCell.value = label;
    labelCell.font = { bold: true, size: 9 };
    const valueCell = sheet.getCell(5, c + 1);
    valueCell.value = value;
    valueCell.font = { bold: true, size: 9 };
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

  rows.forEach((row, r) => {
    const rowIdx = headerRowIdx + 1 + r;
    const values: (string | number)[] = [
      r + 1,
      fmtDate(row.issueDate),
      row.airlineSelection,
      row.alCode,
      row.invoiceNumber,
      row.documentNo,
      row.sector,
      row.passengerName,
      row.poNumber,
      row.bookingAgent,
      row.gds,
      row.segments,
    ];
    values.forEach((raw, i) => {
      const cell = sheet.getCell(rowIdx, i + 1);
      cell.value = raw === "" ? null : raw;
      if (typeof raw === "number") cell.alignment = { horizontal: "right" };
      cell.font = { size: 9 };
      cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
    });
  });

  const totalRowIdx = headerRowIdx + 1 + rows.length;
  for (let i = 0; i < COLS.length; i++) {
    const cell = sheet.getCell(totalRowIdx, i + 1);
    if (i === 0) cell.value = "TOTAL";
    if (i === COLS.length - 1) {
      cell.value = summary.totalSegments;
      cell.alignment = { horizontal: "right" };
    }
    cell.font = { bold: true, size: 9 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    cell.border = { top: { style: "thin", color: { argb: "FF111827" } } };
  }

  sheet.autoFilter = {
    from: { row: headerRowIdx, column: 1 },
    to: { row: headerRowIdx + rows.length, column: COLS.length },
  };

  // Agent breakdown sheet
  const breakdown = workbook.addWorksheet("By Booking Agent", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ["BOOKING BK AGENT", "TICKET LINES", "SEGMENTS"].forEach((label, i) => {
    const cell = breakdown.getCell(1, i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    breakdown.getColumn(i + 1).width = i === 0 ? 32 : 16;
  });
  summary.byAgent.forEach((a, i) => {
    breakdown.getCell(i + 2, 1).value = a.agent;
    breakdown.getCell(i + 2, 2).value = a.tickets;
    breakdown.getCell(i + 2, 3).value = a.segments;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
