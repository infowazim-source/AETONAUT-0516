import ExcelJS from "exceljs";

export async function renderStatementExcel(customer: any, stmt: any) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";
  const sheet = workbook.addWorksheet("Statement");

  sheet.mergeCells("A1:E1");
  sheet.getCell("A1").value = "AERONAUT TRAVELS — ACCOUNT STATEMENT";
  sheet.getCell("A1").font = { bold: true, size: 14 };

  sheet.getCell("A3").value = "Customer:";
  sheet.getCell("B3").value = customer.name;
  sheet.getCell("A4").value = "Customer ID:";
  sheet.getCell("B4").value = customer.customerCode ?? "";
  sheet.getCell("A5").value = "Company:";
  sheet.getCell("B5").value = customer.company ?? "";
  sheet.getCell("A6").value = "Statement Date:";
  sheet.getCell("B6").value = new Date().toISOString().slice(0, 10);

  ["A3", "A4", "A5", "A6"].forEach((c) => (sheet.getCell(c).font = { bold: true }));

  sheet.getCell("A8").value = "Opening Balance";
  sheet.getCell("B8").value = stmt.openingBalance;
  sheet.getCell("A9").value = "Total Debit";
  sheet.getCell("B9").value = stmt.totalDebit;
  sheet.getCell("A10").value = "Total Credit";
  sheet.getCell("B10").value = stmt.totalCredit;
  sheet.getCell("A11").value = "Closing Balance";
  sheet.getCell("B11").value = stmt.closingBalance;
  ["A8", "A9", "A10", "A11"].forEach((c) => (sheet.getCell(c).font = { bold: true }));
  ["B8", "B9", "B10", "B11"].forEach((c) => (sheet.getCell(c).numFmt = "#,##0.00"));

  const headerRowIdx = 13;
  const headers = ["Date", "Description", "Debit", "Credit", "Balance"];
  headers.forEach((h, i) => {
    const cell = sheet.getCell(headerRowIdx, i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
  });

  let rowIdx = headerRowIdx + 1;
  sheet.getCell(rowIdx, 1).value = "-";
  sheet.getCell(rowIdx, 2).value = "Opening Balance";
  sheet.getCell(rowIdx, 2).font = { bold: true };
  sheet.getCell(rowIdx, 5).value = stmt.openingBalance;
  sheet.getCell(rowIdx, 5).numFmt = "#,##0.00";
  rowIdx++;

  for (const e of stmt.entries) {
    sheet.getCell(rowIdx, 1).value = e.date;
    sheet.getCell(rowIdx, 2).value = e.description;
    sheet.getCell(rowIdx, 3).value = e.debit || null;
    sheet.getCell(rowIdx, 4).value = e.credit || null;
    sheet.getCell(rowIdx, 5).value = e.balance;
    [3, 4, 5].forEach((col) => (sheet.getCell(rowIdx, col).numFmt = "#,##0.00"));
    rowIdx++;
  }

  sheet.getCell(rowIdx, 2).value = "Closing Balance";
  sheet.getCell(rowIdx, 2).font = { bold: true };
  sheet.getCell(rowIdx, 3).value = stmt.totalDebit;
  sheet.getCell(rowIdx, 4).value = stmt.totalCredit;
  sheet.getCell(rowIdx, 5).value = stmt.closingBalance;
  [3, 4, 5].forEach((col) => {
    sheet.getCell(rowIdx, col).numFmt = "#,##0.00";
    sheet.getCell(rowIdx, col).font = { bold: true };
  });

  sheet.columns = [
    { width: 14 },
    { width: 42 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
