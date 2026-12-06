import ExcelJS from "exceljs";
import type { DuePaymentRow, DuePaymentsSummary } from "../routes/due-payments";
import type { DuePaymentsMeta } from "../pdf/due-payments-document";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-08 -> 08AUG26 */
function fmtDate(value: string | null | undefined) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}${MONTHS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`;
}

const COLS: { label: string; width: number; money?: boolean; center?: boolean }[] = [
  { label: "DUE DATE", width: 12 },
  { label: "INVOICE #", width: 20 },
  { label: "PO NUMBER", width: 18 },
  { label: "ISSUED", width: 12 },
  { label: "CUSTOMER", width: 30 },
  { label: "PASSENGER", width: 26 },
  { label: "INVOICE TOTAL", width: 16, money: true },
  { label: "PAID", width: 15, money: true },
  { label: "BALANCE DUE", width: 16, money: true },
  { label: "DAYS O/D", width: 10, center: true },
  { label: "AGING BUCKET", width: 15 },
  { label: "DUE STATUS", width: 13 },
  { label: "INVOICE STATUS", width: 16 },
  { label: "LAST PAYMENT", width: 14 },
  { label: "LAST AMOUNT", width: 15, money: true },
  { label: "CONTACT", width: 20 },
];

const DARK = "FF111827";
const BAND = "FFEFF2FF";
const SUBTOTAL = "FFF9FAFB";

/** Ascending day bands: earliest due date first. */
function groupByDay(rows: DuePaymentRow[]) {
  const map = new Map<string, DuePaymentRow[]>();
  for (const r of rows) {
    const list = map.get(r.dueDate) ?? [];
    list.push(r);
    map.set(r.dueDate, list);
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, items]) => ({
      date,
      items,
      total: Math.round(items.reduce((s, r) => s + r.due, 0) * 100) / 100,
    }));
}

export async function renderDuePaymentsExcel(
  rows: DuePaymentRow[],
  summary: DuePaymentsSummary,
  meta: DuePaymentsMeta = {}
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";

  /* ---------------------------------------------------------------- Sheet 1 */
  const headerRowIdx = 6;
  const sheet = workbook.addWorksheet("Due Payments", {
    views: [{ state: "frozen", ySplit: headerRowIdx }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const merge = (row: number) => sheet.mergeCells(row, 1, row, COLS.length);

  merge(1);
  sheet.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD — DUE PAYMENTS REPORT";
  sheet.getCell("A1").font = { bold: true, size: 14 };

  const filters = [
    meta.customer ? `Customer: ${meta.customer}` : "Customer: All",
    meta.bucket ? `Aging: ${meta.bucket}` : "Aging: All buckets",
    meta.dueStatus ? `Due status: ${meta.dueStatus}` : "Due status: All",
  ].join("   |   ");

  merge(2);
  sheet.getCell("A2").value = filters;
  sheet.getCell("A2").font = { bold: true, size: 11, color: { argb: "FF2563EB" } };

  const period =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? fmtDate(meta.dateFrom) : "Beginning"} - ${meta.dateTo ? fmtDate(meta.dateTo) : "To date"}`
      : "All outstanding invoices";

  merge(3);
  sheet.getCell("A3").value =
    `Due period: ${period}   |   As at: ${fmtDate(meta.asOf ?? new Date().toISOString().slice(0, 10))}` +
    `   |   Invoices: ${summary.invoices}   |   Customers: ${summary.customers}   |   Currency: LKR`;
  sheet.getCell("A3").font = { size: 9, color: { argb: "FF6B7280" } };

  const summaryPairs: [string, number][] = [
    ["Total Outstanding", summary.totalDue],
    ["Overdue", summary.overdueAmount],
    ["Due Today", summary.dueTodayAmount],
    ["Not Yet Due", summary.upcomingAmount],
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
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
    cell.alignment = {
      vertical: "middle",
      horizontal: col.money ? "right" : col.center ? "center" : "left",
      wrapText: true,
    };
    sheet.getColumn(i + 1).width = col.width;
  });
  sheet.getRow(headerRowIdx).height = 22;

  let cursor = headerRowIdx + 1;
  const days = groupByDay(rows);

  for (const day of days) {
    // Day band header
    sheet.mergeCells(cursor, 1, cursor, COLS.length);
    const band = sheet.getCell(cursor, 1);
    band.value = `DUE ${fmtDate(day.date)}   —   ${day.items.length} invoice${
      day.items.length === 1 ? "" : "s"
    }   —   LKR ${day.total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    band.font = { bold: true, size: 9, color: { argb: "FF1E3A8A" } };
    band.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } };
    band.alignment = { vertical: "middle" };
    sheet.getRow(cursor).height = 17;
    cursor += 1;

    for (const row of day.items) {
      const values: (string | number)[] = [
        fmtDate(row.dueDate),
        row.invoiceNumber,
        row.poNumber ?? "",
        fmtDate(row.issueDate),
        row.customerCompany ? `${row.customer} (${row.customerCompany})` : row.customer,
        row.passengers === "—" ? "" : row.passengers,
        row.invoiceTotal,
        row.paid,
        row.due,
        row.daysOverdue,
        row.agingBucket,
        row.dueStatus,
        row.invoiceStatus,
        fmtDate(row.lastPaymentDate),
        row.lastPaymentAmount,
        row.customerPhone ?? row.customerEmail ?? "",
      ];
      values.forEach((raw, i) => {
        const col = COLS[i]!;
        const cell = sheet.getCell(cursor, i + 1);
        cell.value = raw === "" ? null : raw;
        if (typeof raw === "number") {
          cell.numFmt = col.money ? "#,##0.00" : "0";
          cell.alignment = { horizontal: col.money ? "right" : "center" };
        }
        cell.font = {
          size: 9,
          bold: i === 8,
          color: i === 8 && row.dueStatus === "Overdue" ? { argb: "FFB91C1C" } : undefined,
        };
        cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
      });
      cursor += 1;
    }

    // Day subtotal
    const subtotalIdx = cursor;
    COLS.forEach((col, i) => {
      const cell = sheet.getCell(subtotalIdx, i + 1);
      if (i === 0) cell.value = `${fmtDate(day.date)} SUBTOTAL`;
      else if (i === 6) cell.value = Math.round(day.items.reduce((s, r) => s + r.invoiceTotal, 0) * 100) / 100;
      else if (i === 7) cell.value = Math.round(day.items.reduce((s, r) => s + r.paid, 0) * 100) / 100;
      else if (i === 8) cell.value = day.total;
      if (typeof cell.value === "number") {
        cell.numFmt = "#,##0.00";
        cell.alignment = { horizontal: "right" };
      }
      cell.font = { bold: true, size: 9 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUBTOTAL } };
      cell.border = { top: { style: "thin", color: { argb: "FFD1D5DB" } } };
      void col;
    });
    cursor += 2;
  }

  // Grand total
  const totalRowIdx = cursor;
  COLS.forEach((col, i) => {
    const cell = sheet.getCell(totalRowIdx, i + 1);
    if (i === 0) cell.value = "GRAND TOTAL OUTSTANDING";
    else if (i === 6) cell.value = summary.totalInvoiced;
    else if (i === 7) cell.value = summary.totalPaid;
    else if (i === 8) cell.value = summary.totalDue;
    if (typeof cell.value === "number") {
      cell.numFmt = "#,##0.00";
      cell.alignment = { horizontal: "right" };
    }
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
    void col;
  });
  sheet.getRow(totalRowIdx).height = 19;

  sheet.autoFilter = {
    from: { row: headerRowIdx, column: 1 },
    to: { row: Math.max(headerRowIdx, totalRowIdx - 1), column: COLS.length },
  };

  const noteRow = totalRowIdx + 2;
  sheet.mergeCells(noteRow, 1, noteRow, COLS.length);
  const note = sheet.getCell(noteRow, 1);
  note.value =
    "Balance Due = Invoice Total less all payments received (inline invoice payments and receipt set-offs). " +
    "Days O/D is counted from the invoice due date. Cancelled and fully settled invoices are excluded.";
  note.font = { size: 8, italic: true, color: { argb: "FF9CA3AF" } };

  /* ---------------------------------------------------------------- Sheet 2 */
  const aging = workbook.addWorksheet("Aging Analysis", {
    views: [{ state: "frozen", ySplit: 2 }],
  });
  aging.getCell("A1").value = "AGING ANALYSIS — OUTSTANDING RECEIVABLES (LKR)";
  aging.getCell("A1").font = { bold: true, size: 12 };
  aging.mergeCells(1, 1, 1, 4);

  ["AGING BUCKET", "INVOICES", "AMOUNT DUE", "% OF TOTAL"].forEach((label, i) => {
    const cell = aging.getCell(2, i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
    cell.alignment = { horizontal: i === 0 ? "left" : "right" };
  });
  aging.getColumn(1).width = 22;
  aging.getColumn(2).width = 12;
  aging.getColumn(3).width = 20;
  aging.getColumn(4).width = 12;

  summary.buckets.forEach((b, i) => {
    const idx = 3 + i;
    aging.getCell(idx, 1).value = b.bucket;
    aging.getCell(idx, 2).value = b.invoices;
    aging.getCell(idx, 3).value = b.amount;
    aging.getCell(idx, 3).numFmt = "#,##0.00";
    aging.getCell(idx, 4).value = summary.totalDue ? b.amount / summary.totalDue : 0;
    aging.getCell(idx, 4).numFmt = "0.0%";
    for (let c = 1; c <= 4; c++) {
      aging.getCell(idx, c).font = { size: 9 };
      aging.getCell(idx, c).border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
      if (c > 1) aging.getCell(idx, c).alignment = { horizontal: "right" };
    }
  });

  const agingTotalIdx = 3 + summary.buckets.length;
  aging.getCell(agingTotalIdx, 1).value = "TOTAL";
  aging.getCell(agingTotalIdx, 2).value = summary.invoices;
  aging.getCell(agingTotalIdx, 3).value = summary.totalDue;
  aging.getCell(agingTotalIdx, 3).numFmt = "#,##0.00";
  aging.getCell(agingTotalIdx, 4).value = summary.totalDue ? 1 : 0;
  aging.getCell(agingTotalIdx, 4).numFmt = "0.0%";
  for (let c = 1; c <= 4; c++) {
    const cell = aging.getCell(agingTotalIdx, c);
    cell.font = { bold: true, size: 9 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUBTOTAL } };
    cell.border = { top: { style: "thin", color: { argb: "FF111827" } } };
    if (c > 1) cell.alignment = { horizontal: "right" };
  }

  /* ---------------------------------------------------------------- Sheet 3 */
  const byCust = workbook.addWorksheet("By Customer", {
    views: [{ state: "frozen", ySplit: 2 }],
  });
  byCust.getCell("A1").value = "OUTSTANDING BY CUSTOMER (LKR)";
  byCust.getCell("A1").font = { bold: true, size: 12 };
  byCust.mergeCells(1, 1, 1, 5);

  ["CUSTOMER", "INVOICES", "AMOUNT DUE", "OLDEST DUE DATE", "MAX DAYS O/D"].forEach((label, i) => {
    const cell = byCust.getCell(2, i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
    cell.alignment = { horizontal: i === 0 ? "left" : "right" };
  });
  byCust.getColumn(1).width = 34;
  byCust.getColumn(2).width = 12;
  byCust.getColumn(3).width = 20;
  byCust.getColumn(4).width = 18;
  byCust.getColumn(5).width = 15;

  summary.byCustomer.forEach((c, i) => {
    const idx = 3 + i;
    byCust.getCell(idx, 1).value = c.customer;
    byCust.getCell(idx, 2).value = c.invoices;
    byCust.getCell(idx, 3).value = c.due;
    byCust.getCell(idx, 3).numFmt = "#,##0.00";
    byCust.getCell(idx, 4).value = fmtDate(c.oldestDueDate);
    byCust.getCell(idx, 5).value = c.maxDaysOverdue;
    for (let col = 1; col <= 5; col++) {
      byCust.getCell(idx, col).font = { size: 9 };
      byCust.getCell(idx, col).border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
      if (col > 1) byCust.getCell(idx, col).alignment = { horizontal: "right" };
    }
  });

  const custTotalIdx = 3 + summary.byCustomer.length;
  byCust.getCell(custTotalIdx, 1).value = "TOTAL";
  byCust.getCell(custTotalIdx, 2).value = summary.invoices;
  byCust.getCell(custTotalIdx, 3).value = summary.totalDue;
  byCust.getCell(custTotalIdx, 3).numFmt = "#,##0.00";
  for (let c = 1; c <= 5; c++) {
    const cell = byCust.getCell(custTotalIdx, c);
    cell.font = { bold: true, size: 9 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUBTOTAL } };
    cell.border = { top: { style: "thin", color: { argb: "FF111827" } } };
    if (c > 1) cell.alignment = { horizontal: "right" };
  }

  if (summary.byCustomer.length) {
    byCust.autoFilter = {
      from: { row: 2, column: 1 },
      to: { row: 2 + summary.byCustomer.length, column: 5 },
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
