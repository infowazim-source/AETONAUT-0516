import ExcelJS from "exceljs";
import type { LedgerRow } from "../routes/ledger";

export type LedgerCopy = "office" | "customer";

type Col = { key: keyof LedgerRow; label: string; width: number; money?: boolean };

const ALL_COLS: Col[] = [
  { key: "issueDate", label: "ISSUE DATE", width: 12 },
  { key: "type", label: "TYPE", width: 10 },
  { key: "poNumber", label: "PO NUMBER", width: 15 },
  { key: "invoiceNumber", label: "INVOICE #", width: 18 },
  { key: "bookingRef", label: "BOOKING REF", width: 13 },
  { key: "carrierSupplier", label: "CARRIER SUPPLIER", width: 22 },
  { key: "gds", label: "GDS", width: 11 },
  { key: "airline", label: "AL", width: 6 },
  { key: "agent", label: "AGENT", width: 12 },
  { key: "customer", label: "CUSTOMER", width: 22 },
  { key: "ticketNo", label: "TICKET NO", width: 16 },
  { key: "passenger", label: "PASSENGER", width: 24 },
  { key: "sector", label: "SECTOR", width: 14 },
  { key: "cos", label: "COS", width: 7 },
  { key: "baseFare", label: "BASE FARE", width: 13, money: true },
  { key: "commPercent", label: "COMM %", width: 9, money: true },
  { key: "commAmount", label: "COMM AMT", width: 13, money: true },
  { key: "netFare", label: "NET FARE", width: 13, money: true },
  { key: "tax", label: "TAX", width: 12, money: true },
  { key: "ticketTotal", label: "TICKET TOTAL", width: 14, money: true },
  { key: "bAddons", label: "B & ADD-ONS", width: 13, money: true },
  { key: "otherServices", label: "OTHER/S", width: 12, money: true },
  { key: "voidFee", label: "VOID FEE", width: 11, money: true },
  { key: "markup", label: "MARKUP", width: 12, money: true },
  { key: "invAmount", label: "INV AMOUNT", width: 14, money: true },
  { key: "paid", label: "PAID", width: 13, money: true },
  { key: "due", label: "DUE", width: 13, money: true },
  { key: "dueDate", label: "DUE DATE", width: 12 },
  { key: "bspStatus", label: "BSP STATUS", width: 13 },
  { key: "paymentStatus", label: "PAYMENT STATUS", width: 15 },
];

const CUSTOMER_COPY_KEYS: (keyof LedgerRow)[] = [
  "issueDate",
  "type",
  "poNumber",
  "invoiceNumber",
  "bookingRef",
  "carrierSupplier",
  "gds",
  "airline",
  "agent",
  "customer",
  "ticketNo",
  "passenger",
  "sector",
  "cos",
  "otherServices",
  "voidFee",
  "invAmount",
  "paid",
  "due",
  "dueDate",
  "bspStatus",
  "paymentStatus",
];

/** Signed markup -> amount only; the cell colour carries profit (green) / loss (red). */
function plText(n: number) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function plArgb(n: number) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  if (v > 0) return "FF059669";
  if (v < 0) return "FFDC2626";
  return "FF9CA3AF";
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-08 -> 08AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

export function ledgerColumnsFor(copy: LedgerCopy): Col[] {
  return copy === "customer" ? ALL_COLS.filter((c) => CUSTOMER_COPY_KEYS.includes(c.key)) : ALL_COLS;
}

export async function renderLedgerExcel(
  rows: LedgerRow[],
  summary: { globalSales: number; consolidatedGdsCost: number; consolidatedMarkupProfit: number; outstandingBalance: number },
  copy: LedgerCopy = "office"
) {
  const isCustomer = copy === "customer";
  const cols = ledgerColumnsFor(copy);
  const lastCol = cols.length;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";
  const sheet = workbook.addWorksheet(isCustomer ? "Customer Copy" : "Office Copy", {
    views: [{ state: "frozen", ySplit: 6 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const merge = (row: number) => sheet.mergeCells(row, 1, row, Math.min(lastCol, 10));

  merge(1);
  sheet.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD — MASTER SALES LEDGER";
  sheet.getCell("A1").font = { bold: true, size: 14 };

  merge(2);
  sheet.getCell("A2").value = isCustomer ? "CUSTOMER COPY" : "OFFICE COPY — FULL DETAILS";
  sheet.getCell("A2").font = { bold: true, size: 11, color: { argb: isCustomer ? "FF2563EB" : "FF111827" } };

  merge(3);
  sheet.getCell("A3").value = `Generated: ${fmtDate(new Date().toISOString().slice(0, 10))}   |   Entries: ${rows.length}   |   Currency: LKR`;
  sheet.getCell("A3").font = { size: 9, color: { argb: "FF6B7280" } };

  const summaryPairs: [string, number][] = isCustomer
    ? [
        ["Total Invoiced", summary.globalSales],
        ["Total Paid", summary.globalSales - summary.outstandingBalance],
        ["Outstanding Balance", summary.outstandingBalance],
      ]
    : [
        ["Global Enterprise Sales", summary.globalSales],
        ["Consolidated GDS Cost", summary.consolidatedGdsCost],
        [
          summary.consolidatedMarkupProfit < 0 ? "Consolidated Markup Loss" : "Consolidated Markup Profit",
          Math.abs(summary.consolidatedMarkupProfit),
        ],
        ["Outstanding Balance", summary.outstandingBalance],
      ];

  summaryPairs.forEach(([label, value], i) => {
    const c = i * 2 + 1;
    const labelCell = sheet.getCell(5, c);
    labelCell.value = label;
    labelCell.font = { bold: true, size: 9 };
    const valueCell = sheet.getCell(5, c + 1);
    valueCell.value = value;
    valueCell.numFmt = "#,##0.00";
    valueCell.font = { bold: true, size: 9 };
  });

  const headerRowIdx = 6;
  cols.forEach((col, i) => {
    const cell = sheet.getCell(headerRowIdx, i + 1);
    cell.value = col.label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    cell.alignment = { vertical: "middle", horizontal: col.money ? "right" : "left" };
    sheet.getColumn(i + 1).width = col.width;
  });
  sheet.getRow(headerRowIdx).height = 20;

  rows.forEach((row, r) => {
    const rowIdx = headerRowIdx + 1 + r;
    cols.forEach((col, i) => {
      const cell = sheet.getCell(rowIdx, i + 1);
      const raw = row[col.key];
      if (col.key === "issueDate" || col.key === "dueDate") {
        cell.value = fmtDate(raw as string);
      } else if (col.key === "markup") {
        cell.value = plText(Number(raw ?? 0));
        cell.alignment = { horizontal: "right" };
        cell.font = { size: 9, bold: true, color: { argb: plArgb(Number(raw ?? 0)) } };
        cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
        return;
      } else if (typeof raw === "number") {
        cell.value = raw;
        cell.numFmt = "#,##0.00";
        cell.alignment = { horizontal: "right" };
      } else {
        cell.value = raw ?? "";
      }
      cell.font = { size: 9 };
      cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
    });
  });

  const totalRowIdx = headerRowIdx + 1 + rows.length;
  cols.forEach((col, i) => {
    const cell = sheet.getCell(totalRowIdx, i + 1);
    if (i === 0) cell.value = "TOTAL";
    else if (col.key === "markup") {
      const total = rows.reduce((s, r) => s + (Number(r.markup) || 0), 0);
      cell.value = plText(total);
      cell.alignment = { horizontal: "right" };
    } else if (col.money && col.key !== "commPercent") {
      cell.value = rows.reduce((s, r) => s + (Number(r[col.key]) || 0), 0);
      cell.numFmt = "#,##0.00";
      cell.alignment = { horizontal: "right" };
    }
    cell.font = { bold: true, size: 9 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    cell.border = { top: { style: "thin", color: { argb: "FF111827" } } };
  });

  sheet.autoFilter = {
    from: { row: headerRowIdx, column: 1 },
    to: { row: headerRowIdx + rows.length, column: lastCol },
  };

  if (isCustomer) {
    const noteRow = totalRowIdx + 2;
    sheet.mergeCells(noteRow, 1, noteRow, Math.min(lastCol, 10));
    const note = sheet.getCell(noteRow, 1);
    note.value =
      "Customer copy — supplier cost, commission and margin details are not disclosed on this statement.";
    note.font = { size: 8, italic: true, color: { argb: "FF9CA3AF" } };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
