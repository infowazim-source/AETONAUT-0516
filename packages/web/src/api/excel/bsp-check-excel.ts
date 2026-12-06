import ExcelJS from "exceljs";
import type { BspCheckRow, BspCheckSummary, BspStatementMeta } from "../routes/bsp-check";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** 2026-08-24 -> 24AUG26 */
function fmtDate(value: string | null) {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).slice(0, 10));
  if (!m) return String(value);
  return `${m[3]}${MONTHS[Number(m[2]) - 1]}${m[1].slice(2)}`;
}

const MONEY = '"LKR "#,##0.00';

const COLS: { label: string; width: number; numeric?: boolean }[] = [
  { label: "#", width: 6, numeric: true },
  { label: "ISSUE DATE", width: 12 },
  { label: "BSP TICKET NO.", width: 20 },
  { label: "MASTER LEDGER TICKET NO.", width: 26 },
  { label: "MASTER LEDGER TOTAL", width: 20, numeric: true },
  { label: "BSP BALANCE PAYABLE", width: 20, numeric: true },
  { label: "DIFFERENCE", width: 16, numeric: true },
  { label: "REVIEW STATUS", width: 18 },
  { label: "PO NUMBER", width: 18 },
  { label: "CUSTOMER", width: 26 },
  { label: "INVOICE #", width: 20 },
  { label: "PAYMENT STATUS CHECK", width: 20 },
  { label: "TRNC", width: 8 },
  { label: "PASSENGER", width: 26 },
  { label: "AUTOMATIC RESULT", width: 18 },
  { label: "REVIEWED BY", width: 18 },
  { label: "REVIEW DATE & TIME", width: 20 },
  { label: "REVIEW NOTES", width: 34 },
  { label: "REMARK", width: 44 },
];

/** Display label shown in the REVIEW STATUS column. */
function reviewLabel(row: BspCheckRow) {
  const base =
    row.status === "Matched"
      ? "Match"
      : row.status === "Amount Mismatch"
        ? "Mismatch"
        : row.status === "Missing in BSP"
          ? "Missing in BSP"
          : "Manual Review";
  return row.manualVerified ? `${base} (Manually Verified)` : base;
}

export async function renderBspCheckExcel(
  statement: BspStatementMeta,
  rows: BspCheckRow[],
  summary: BspCheckSummary
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Aeronaut Travels (Pvt) Ltd";
  wb.created = new Date();

  const ws = wb.addWorksheet("BSP Statement Check", {
    views: [{ state: "frozen", ySplit: 8 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const lastCol = COLS.length;
  const period = statement.billingPeriod
    ? `Billing Period: ${statement.billingPeriod}${
        statement.periodFrom || statement.periodTo
          ? ` (${statement.periodFrom ?? "?"} to ${statement.periodTo ?? "?"})`
          : ""
      }`
    : "Billing Period: not detected";

  const title = ws.addRow(["AERONAUT TRAVELS (PVT) LTD"]);
  title.font = { bold: true, size: 14 };
  ws.mergeCells(1, 1, 1, lastCol);

  const sub = ws.addRow(["BSP STATEMENT CHECK — BSP statement vs Master Sales Ledger reconciliation"]);
  sub.font = { bold: true, size: 10, color: { argb: "FF4B5563" } };
  ws.mergeCells(2, 1, 2, lastCol);

  const periodRow = ws.addRow([period]);
  periodRow.font = { bold: true, size: 10 };
  ws.mergeCells(3, 1, 3, lastCol);

  const fileRow = ws.addRow([`Statement file: ${statement.fileName}`]);
  fileRow.font = { size: 9, color: { argb: "FF6B7280" } };
  ws.mergeCells(4, 1, 4, lastCol);

  ws.addRow([]);

  const countsRow = ws.addRow([
    `Total BSP Records: ${summary.totalBspRecords}`,
    `Matched: ${summary.matched}`,
    `Amount Mismatches: ${summary.amountMismatch}`,
    `Missing in Master Ledger: ${summary.missingInLedger}`,
    `Missing in BSP: ${summary.missingInBsp}`,
    `Manual Review: ${summary.manualReview}`,
    `Manually Verified: ${summary.manuallyVerified}`,
  ]);
  countsRow.font = { size: 9, bold: true };

  const totalsRow = ws.addRow([
    `BSP Total Balance Payable: LKR ${summary.bspTotalBalancePayable.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
    `Master Ledger Total: LKR ${summary.ledgerTotal.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
    `Total Difference: LKR ${summary.totalDifference.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
  ]);
  totalsRow.font = { size: 9, bold: true };

  const header = ws.addRow(COLS.map((c) => c.label));
  header.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
  header.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  header.height = 26;
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    cell.border = {
      top: { style: "thin", color: { argb: "FF111827" } },
      bottom: { style: "thin", color: { argb: "FF111827" } },
      left: { style: "thin", color: { argb: "FF374151" } },
      right: { style: "thin", color: { argb: "FF374151" } },
    };
  });

  COLS.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width;
  });

  rows.forEach((r, i) => {
    const row = ws.addRow([
      i + 1,
      fmtDate(r.issueDate),
      r.bspTicketNo,
      r.ledgerTicketNo,
      r.ledgerTotal,
      r.bspBalancePayable,
      r.difference,
      reviewLabel(r),
      r.poNumber ?? "",
      r.customer ?? "",
      r.invoiceNumber ?? "",
      r.paymentStatus ?? "",
      r.trnc,
      r.passenger ?? "",
      r.autoStatus,
      r.reviewer ?? "",
      r.reviewedAt ? new Date(r.reviewedAt).toLocaleString("en-GB") : "",
      r.reviewNotes ?? "",
      r.parseNote ?? "",
    ]);
    row.font = { size: 9 };
    // Ticket numbers stay text so leading zeros are never dropped.
    row.getCell(3).numFmt = "@";
    row.getCell(4).numFmt = "@";
    [5, 6, 7].forEach((c) => {
      row.getCell(c).numFmt = MONEY;
      row.getCell(c).alignment = { horizontal: "right" };
    });
    const statusCell = row.getCell(8);
    const colour =
      r.status === "Matched"
        ? "FF047857"
        : r.status === "Amount Mismatch"
          ? "FFB91C1C"
          : r.status === "Manual Review"
            ? "FFB45309"
            : "FF4338CA";
    statusCell.font = { size: 9, bold: true, color: { argb: colour } };
    row.eachCell((cell) => {
      cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
    });
  });

  const footer = ws.addRow([
    "TOTALS",
    `${rows.length} records`,
    "",
    "",
    summary.ledgerTotal,
    summary.bspTotalBalancePayable,
    summary.totalDifference,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Reconciliation report only — BSP statement and Master Ledger records unchanged.",
  ]);
  footer.font = { bold: true, size: 9 };
  [5, 6, 7].forEach((c) => {
    footer.getCell(c).numFmt = MONEY;
    footer.getCell(c).alignment = { horizontal: "right" };
  });
  footer.eachCell((cell) => {
    cell.border = { top: { style: "thin", color: { argb: "FF111827" } } };
  });

  ws.autoFilter = {
    from: { row: header.number, column: 1 },
    to: { row: header.number + rows.length, column: lastCol },
  };

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
