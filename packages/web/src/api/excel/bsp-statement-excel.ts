import ExcelJS from "exceljs";
import type { LedgerRow } from "../routes/ledger";
import { BSP_COLS, groupBspByDay, bspTotals, poBookingLines, type BspTotals } from "../bsp-statement-shared";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function fmtDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}
function fmtLong(value: string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
}
function plArgb(n: number) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v > 0 ? "FF059669" : v < 0 ? "FFDC2626" : "FF9CA3AF";
}

const MONEY = "#,##0.00";
const widths: Record<string, number> = {
  type: 10, poBooking: 22, gds: 11, ticketNo: 17, passenger: 28, ticketTotal: 14, bAddons: 13, otherServices: 12,
  voidFee: 11, markup: 14, invAmount: 14, customer: 26, invoiceNumber: 19, carrierSupplier: 22, airline: 6, sector: 18,
};

export async function renderBspStatementExcel(rows: LedgerRow[], periodLabel: string) {
  const days = groupBspByDay(rows);
  const grand = bspTotals(rows);
  const cols = BSP_COLS;
  const lastCol = cols.length;
  const firstMoney = cols.findIndex((c) => c.money) + 1; // 1-based

  const wb = new ExcelJS.Workbook();
  wb.creator = "Aeronaut Travels (Pvt) Ltd";
  const sheet = wb.addWorksheet("BSP Statement", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 8 as any },
  });

  sheet.mergeCells(1, 1, 1, 10);
  sheet.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD — BSP STATEMENT REPORT";
  sheet.getCell("A1").font = { bold: true, size: 14 };
  sheet.mergeCells(2, 1, 2, 10);
  sheet.getCell("A2").value = `Day-to-day sales  |  ${periodLabel}`;
  sheet.getCell("A2").font = { bold: true, size: 10, color: { argb: "FF1E3A8A" } };
  sheet.mergeCells(3, 1, 3, 10);
  sheet.getCell("A3").value = `Generated: ${fmtDate(new Date().toISOString().slice(0, 10))}   |   Days: ${days.length}   |   Entries: ${rows.length}   |   Currency: LKR`;
  sheet.getCell("A3").font = { size: 9, color: { argb: "FF6B7280" } };

  const headerIdx = 5;
  cols.forEach((col, i) => {
    const cell = sheet.getCell(headerIdx, i + 1);
    cell.value = col.label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    cell.alignment = { vertical: "middle", horizontal: col.money ? "right" : "left" };
    sheet.getColumn(i + 1).width = widths[col.key as string] ?? 14;
  });
  sheet.getRow(headerIdx).height = 20;

  let r = headerIdx + 1;

  const totalsRow = (label: string, t: BspTotals, dark: boolean) => {
    for (let c = 1; c <= lastCol; c++) {
      const cell = sheet.getCell(r, c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: dark ? "FF111827" : "FFF3F4F6" } };
      cell.border = dark ? {} : { top: { style: "thin", color: { argb: "FF111827" } } };
      cell.font = { bold: true, size: 9, color: { argb: dark ? "FFFFFFFF" : "FF111827" } };
    }
    sheet.getCell(r, 1).value = label;
    cols.forEach((col, i) => {
      if (!col.money) return;
      const v = (t as any)[col.key] as number;
      const cell = sheet.getCell(r, i + 1);
      cell.value = col.key === "markup" ? Math.abs(v) : v;
      cell.numFmt = MONEY;
      cell.alignment = { horizontal: "right" };
      if (col.key === "markup" && !dark) cell.font = { bold: true, size: 9, color: { argb: plArgb(v) } };
    });
    r++;
  };
  void firstMoney;

  for (const day of days) {
    sheet.mergeCells(r, 1, r, lastCol);
    const bar = sheet.getCell(r, 1);
    bar.value = `${fmtLong(day.date)}   —   ${day.rows.length} ${day.rows.length === 1 ? "entry" : "entries"}`;
    bar.font = { bold: true, size: 10, color: { argb: "FF1E3A8A" } };
    bar.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
    r++;

    for (const row of day.rows) {
      cols.forEach((col, i) => {
        const cell = sheet.getCell(r, i + 1);
        const raw = (row as any)[col.key];
        if (col.key === "poBooking") {
          const [po, bk] = poBookingLines(row);
          cell.value = `${po}\n${bk}`;
          cell.alignment = { wrapText: true, vertical: "top" };
        } else if (col.key === "markup") {
          const n = Number(raw) || 0;
          cell.value = Math.abs(n);
          cell.numFmt = MONEY;
          cell.alignment = { horizontal: "right" };
          cell.font = { size: 9, bold: true, color: { argb: plArgb(n) } };
          cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
          return;
        } else if (typeof raw === "number") {
          cell.value = raw;
          cell.numFmt = MONEY;
          cell.alignment = { horizontal: "right" };
        } else cell.value = raw ?? "";
        cell.font = { size: 9 };
        cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
      });
      sheet.getRow(r).height = 25;
      r++;
    }
    totalsRow(`DAY TOTAL — ${fmtDate(day.date)}`, day.totals, false);
    r++; // spacer between days
  }

  totalsRow(`GRAND TOTAL — ${days.length} days · ${rows.length} entries`, grand, true);
  sheet.getCell(r + 1, 1).value = "Markup (P/L): green = profit, red = loss.";
  sheet.getCell(r + 1, 1).font = { size: 8, italic: true, color: { argb: "FF9CA3AF" } };

  // Second sheet: one line per day.
  const sum = wb.addWorksheet("Daily Summary", { views: [{ state: "frozen", ySplit: 1 }] });
  const sumCols: [string, string, number][] = [
    ["DATE", "date", 16], ["ENTRIES", "count", 10], ["TICKET TOTAL", "ticketTotal", 15], ["B & ADD-ONS", "bAddons", 14],
    ["OTHER/S", "otherServices", 13], ["VOID FEE", "voidFee", 12], ["MARKUP (P/L)", "markup", 15], ["INV AMOUNT", "invAmount", 15],
  ];
  sumCols.forEach(([label, , w], i) => {
    const c = sum.getCell(1, i + 1);
    c.value = label;
    c.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    c.alignment = { horizontal: i < 1 ? "left" : "right" };
    sum.getColumn(i + 1).width = w;
  });
  days.forEach((d, idx) => {
    const rowIdx = idx + 2;
    sumCols.forEach(([, key], i) => {
      const c = sum.getCell(rowIdx, i + 1);
      if (key === "date") c.value = fmtDate(d.date);
      else if (key === "count") { c.value = d.rows.length; c.alignment = { horizontal: "right" }; }
      else {
        const v = (d.totals as any)[key] as number;
        c.value = key === "markup" ? Math.abs(v) : v;
        c.numFmt = MONEY;
        c.alignment = { horizontal: "right" };
        if (key === "markup") { c.font = { bold: true, size: 9, color: { argb: plArgb(v) } }; return; }
      }
      c.font = { size: 9 };
    });
  });
  const tIdx = days.length + 2;
  sumCols.forEach(([, key], i) => {
    const c = sum.getCell(tIdx, i + 1);
    if (key === "date") c.value = "TOTAL";
    else if (key === "count") { c.value = rows.length; c.alignment = { horizontal: "right" }; }
    else { const v = (grand as any)[key] as number; c.value = key === "markup" ? Math.abs(v) : v; c.numFmt = MONEY; c.alignment = { horizontal: "right" }; }
    c.font = { bold: true, size: 9 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}
