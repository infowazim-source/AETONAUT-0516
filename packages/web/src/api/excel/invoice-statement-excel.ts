import ExcelJS from "exceljs";

export async function renderInvoiceStatementExcel(customer: any, rows: any[], summary: any, periodLabel = "All Time") {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";
  const sheet = workbook.addWorksheet("Customer Statement");

  sheet.mergeCells("A1:J1");
  sheet.getCell("A1").value = `AERONAUT TRAVELS — CUSTOMER STATEMENT (${customer.name})`;
  sheet.getCell("A1").font = { bold: true, size: 13 };

  sheet.getCell("A3").value = "Customer ID:";
  sheet.getCell("B3").value = customer.customerCode ?? "";
  sheet.getCell("A4").value = "Generated:";
  sheet.getCell("B4").value = new Date().toISOString().slice(0, 10);
  sheet.getCell("D3").value = "Statement Period:";
  sheet.getCell("E3").value = periodLabel;
  sheet.getCell("A3").font = { bold: true };
  sheet.getCell("A4").font = { bold: true };
  sheet.getCell("D3").font = { bold: true };

  sheet.getCell("A6").value = "Total Invoices";
  sheet.getCell("B6").value = summary.totalInvoices;
  sheet.getCell("A7").value = "Total Sales";
  sheet.getCell("B7").value = summary.totalSales;
  sheet.getCell("A8").value = "Total Payments";
  sheet.getCell("B8").value = summary.totalPayments;
  sheet.getCell("A9").value = "Outstanding Balance";
  sheet.getCell("B9").value = summary.outstandingBalance;
  sheet.getCell("A10").value = "Overdue Amount";
  sheet.getCell("B10").value = summary.overdueAmount;
  ["A6", "A7", "A8", "A9", "A10"].forEach((c) => (sheet.getCell(c).font = { bold: true }));
  ["B7", "B8", "B9", "B10"].forEach((c) => (sheet.getCell(c).numFmt = '"LKR" #,##0.00'));

  const headerRowIdx = 12;
  const headers = ["Date", "Invoice No", "Customer", "PNR", "Issue Date", "Due Date", "Total", "Payment", "Balance Due", "Status"];
  headers.forEach((h, i) => {
    const cell = sheet.getCell(headerRowIdx, i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
  });
  sheet.views = [{ state: "frozen", ySplit: headerRowIdx }];

  let rowIdx = headerRowIdx + 1;
  for (const r of rows) {
    sheet.getCell(rowIdx, 1).value = r.issueDate;
    sheet.getCell(rowIdx, 2).value = r.invoiceNumber;
    sheet.getCell(rowIdx, 3).value = r.customerName;
    sheet.getCell(rowIdx, 4).value = r.pnr ?? "";
    sheet.getCell(rowIdx, 5).value = r.issueDate;
    sheet.getCell(rowIdx, 6).value = r.dueDate;
    sheet.getCell(rowIdx, 7).value = r.invoiceTotal;
    sheet.getCell(rowIdx, 8).value = r.paymentsReceivedTotal;
    sheet.getCell(rowIdx, 9).value = r.balanceDue;
    sheet.getCell(rowIdx, 10).value = r.status;
    [7, 8, 9].forEach((col) => (sheet.getCell(rowIdx, col).numFmt = '"LKR" #,##0.00'));
    rowIdx++;
  }

  sheet.getCell(rowIdx, 6).value = "TOTALS";
  sheet.getCell(rowIdx, 6).font = { bold: true };
  sheet.getCell(rowIdx, 7).value = summary.totalSales;
  sheet.getCell(rowIdx, 8).value = summary.totalPayments;
  sheet.getCell(rowIdx, 9).value = summary.outstandingBalance;
  [7, 8, 9].forEach((col) => {
    sheet.getCell(rowIdx, col).numFmt = '"LKR" #,##0.00';
    sheet.getCell(rowIdx, col).font = { bold: true };
  });

  sheet.columns = [
    { width: 12 },
    { width: 20 },
    { width: 22 },
    { width: 10 },
    { width: 12 },
    { width: 12 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 14 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
