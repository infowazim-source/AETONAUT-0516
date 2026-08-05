import ExcelJS from "exceljs";
import type { AccountLedgerRow, AccountLedgerSummary } from "../routes/ledger";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-08 -> 08AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

export type AccountLedgerMeta = {
  customer?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

const COLS: { label: string; width: number; money?: boolean }[] = [
  { label: "DATE", width: 13 },
  { label: "REFERENCE", width: 22 },
  { label: "DESCRIPTION", width: 58 },
  { label: "DEBIT", width: 16, money: true },
  { label: "CREDIT", width: 16, money: true },
  { label: "BALANCE", width: 18, money: true },
];

export async function renderAccountLedgerExcel(
  rows: AccountLedgerRow[],
  summary: AccountLedgerSummary,
  meta: AccountLedgerMeta = {}
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";

  const headerRowIdx = 6;
  const sheet = workbook.addWorksheet("Account Ledger", {
    views: [{ state: "frozen", ySplit: headerRowIdx }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const merge = (row: number) => sheet.mergeCells(row, 1, row, COLS.length);

  merge(1);
  sheet.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD — ACCOUNT LEDGER";
  sheet.getCell("A1").font = { bold: true, size: 14 };

  merge(2);
  sheet.getCell("A2").value = `Account: ${meta.customer || "All customers"}`;
  sheet.getCell("A2").font = { bold: true, size: 11, color: { argb: "FF2563EB" } };

  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} - ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All transactions";

  merge(3);
  sheet.getCell("A3").value = `Period: ${period}   |   Generated: ${fmtDate(
    new Date().toISOString().slice(0, 10)
  )}   |   Entries: ${summary.entries}   |   Currency: LKR`;
  sheet.getCell("A3").font = { size: 9, color: { argb: "FF6B7280" } };

  const summaryPairs: [string, number][] = [
    ["Total Debit", summary.totalDebit],
    ["Total Credit", summary.totalCredit],
    ["Closing Balance", summary.closingBalance],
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

  COLS.forEach((col, i) => {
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
    const values: (string | number)[] = [
      fmtDate(row.date),
      row.reference,
      row.description,
      row.debit,
      row.credit,
      row.balance,
    ];
    values.forEach((raw, i) => {
      const cell = sheet.getCell(rowIdx, i + 1);
      cell.value = raw;
      if (typeof raw === "number") {
        cell.numFmt = "#,##0.00";
        cell.alignment = { horizontal: "right" };
      }
      cell.font = { size: 9 };
      cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
    });
  });

  const totalRowIdx = headerRowIdx + 1 + rows.length;
  const totals: (string | number)[] = [
    "TOTAL",
    "",
    "",
    summary.totalDebit,
    summary.totalCredit,
    summary.closingBalance,
  ];
  totals.forEach((raw, i) => {
    const cell = sheet.getCell(totalRowIdx, i + 1);
    cell.value = raw === "" ? null : raw;
    if (typeof raw === "number") {
      cell.numFmt = "#,##0.00";
      cell.alignment = { horizontal: "right" };
    }
    cell.font = { bold: true, size: 9 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    cell.border = { top: { style: "thin", color: { argb: "FF111827" } } };
  });

  sheet.autoFilter = {
    from: { row: headerRowIdx, column: 1 },
    to: { row: headerRowIdx + rows.length, column: COLS.length },
  };

  const noteRow = totalRowIdx + 2;
  sheet.mergeCells(noteRow, 1, noteRow, COLS.length);
  const note = sheet.getCell(noteRow, 1);
  note.value =
    "Debit = invoices raised. Credit = payments and receipts. Balance is carried forward on every line.";
  note.font = { size: 8, italic: true, color: { argb: "FF9CA3AF" } };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
