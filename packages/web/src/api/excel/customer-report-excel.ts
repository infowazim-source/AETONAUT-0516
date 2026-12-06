import ExcelJS from "exceljs";

const DARK = "FF111827";
const MONEY = "#,##0.00";

/**
 * Customer Sales Report — reproduces the client's Excel layout:
 * profile block + starting balance box, the 7-column sales table (cols A-G)
 * and the payment table alongside it (cols J-M), then TOTAL / Payment / Current Due.
 */
export async function renderCustomerReportExcel(data: any) {
  const { customer, header, salesRows, paymentRows, totals } = data;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aeronaut Travels (Pvt) Ltd";
  const sheet = workbook.addWorksheet(`Sales Report ${header.year}`);

  const bold = (addr: string) => {
    sheet.getCell(addr).font = { bold: true };
  };

  sheet.mergeCells("A1:G1");
  sheet.getCell("A1").value = "AERONAUT TRAVELS — YOUR INTERNATIONAL TRAVEL PARTNER";
  sheet.getCell("A1").font = { bold: true, size: 11, color: { argb: "FF6B7280" } };

  sheet.mergeCells("A2:G2");
  sheet.getCell("A2").value = `SALES REPORT ${header.year}`;
  sheet.getCell("A2").font = { bold: true, size: 16 };

  // Profile block
  const profile: [string, string, any][] = [
    ["A4", "Company", header.company || customer.name],
    ["A5", "Contact", header.contact],
    ["A6", "Phone", header.phone],
    ["A7", "Email", header.email],
  ];
  for (const [addr, label, value] of profile) {
    sheet.getCell(addr).value = label;
    bold(addr);
    sheet.getCell(`B${addr.slice(1)}`).value = value ?? "";
  }

  sheet.getCell("A9").value = "Business";
  sheet.getCell("B9").value = header.businessDetail || header.businessType || "";
  sheet.getCell("D9").value = "Business Owner";
  sheet.getCell("E9").value = header.businessRole || "";
  sheet.getCell("A10").value = "Bank";
  sheet.getCell("B10").value = header.bankName || "";
  sheet.getCell("D10").value = "Account Number";
  sheet.getCell("E10").value = header.bankAccountNumber || "";
  ["A9", "D9", "A10", "D10"].forEach(bold);

  // Starting balance box
  sheet.getCell("F4").value = Number(header.startingBalance || 0);
  sheet.getCell("F4").numFmt = MONEY;
  sheet.getCell("F4").font = { bold: true, size: 12 };
  sheet.getCell("F5").value = header.startingBalanceDate || "";
  sheet.getCell("F6").value = "Starting Balance (LKR)";
  bold("F6");
  sheet.getCell("G4").value = "Period";
  sheet.getCell("G5").value = header.periodLabel;
  bold("G4");

  // Sales table
  const HDR = 12;
  const salesHeaders = [
    "DATE",
    "INVOICE NUM",
    "ITEM DESCRIPTION",
    "NAME",
    "SECTOR / DETAILS",
    "TOTAL (LKR)",
    "Remark",
  ];
  salesHeaders.forEach((h, i) => {
    const cell = sheet.getCell(HDR, i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
  });

  // Payment table header (cols J-M)
  sheet.mergeCells(HDR - 1, 10, HDR - 1, 13);
  sheet.getCell(HDR - 1, 10).value = "Payment";
  sheet.getCell(HDR - 1, 10).font = { bold: true, size: 12 };
  ["Date", "Amount (LKR)", "A/c", "ref"].forEach((h, i) => {
    const cell = sheet.getCell(HDR, i + 10);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
  });

  let r = HDR + 1;
  for (const row of salesRows as any[]) {
    sheet.getCell(r, 1).value = row.date;
    sheet.getCell(r, 2).value = row.invoiceNumber;
    sheet.getCell(r, 3).value = row.itemDescription;
    sheet.getCell(r, 4).value = row.name;
    sheet.getCell(r, 5).value = row.sector;
    sheet.getCell(r, 6).value = Number(row.total || 0);
    sheet.getCell(r, 6).numFmt = MONEY;
    sheet.getCell(r, 7).value = row.remark;
    r++;
  }
  const salesEnd = r - 1;

  let pr = HDR + 1;
  for (const row of paymentRows as any[]) {
    sheet.getCell(pr, 10).value = row.date;
    sheet.getCell(pr, 11).value = Number(row.amount || 0);
    sheet.getCell(pr, 11).numFmt = MONEY;
    sheet.getCell(pr, 12).value = row.account;
    sheet.getCell(pr, 13).value = row.ref;
    pr++;
  }
  sheet.getCell(pr, 10).value = "TOTAL:";
  sheet.getCell(pr, 10).font = { bold: true };
  sheet.getCell(pr, 11).value = Number(totals.totalPayments || 0);
  sheet.getCell(pr, 11).numFmt = MONEY;
  sheet.getCell(pr, 11).font = { bold: true };

  // Totals under the sales table
  const totalRow = salesEnd + 2;
  sheet.getCell(totalRow, 5).value = "TOTAL:";
  sheet.getCell(totalRow, 6).value = Number(totals.totalSales || 0);
  sheet.getCell(totalRow + 1, 5).value = "Payment";
  sheet.getCell(totalRow + 1, 6).value = Number(totals.totalPayments || 0);
  sheet.getCell(totalRow + 2, 5).value = "Starting Balance";
  sheet.getCell(totalRow + 2, 6).value = Number(totals.startingBalance || 0);
  sheet.getCell(totalRow + 3, 5).value = "Current Due:";
  sheet.getCell(totalRow + 3, 6).value = Number(totals.currentDue || 0);
  for (let i = 0; i < 4; i++) {
    sheet.getCell(totalRow + i, 5).font = { bold: true };
    sheet.getCell(totalRow + i, 6).font = { bold: true };
    sheet.getCell(totalRow + i, 6).numFmt = MONEY;
  }
  sheet.getCell(totalRow + 3, 5).font = { bold: true, size: 12 };
  sheet.getCell(totalRow + 3, 6).font = { bold: true, size: 12 };

  sheet.getCell(totalRow + 5, 1).value =
    "QUESTIONS? Contact accounts@aeronauttravels.com — Aeronaut Travels (Pvt) Ltd. All amounts in LKR.";
  sheet.getCell(totalRow + 5, 1).font = { italic: true, color: { argb: "FF6B7280" } };

  sheet.views = [{ state: "frozen", ySplit: HDR }];
  if (salesEnd >= HDR + 1) {
    sheet.autoFilter = { from: { row: HDR, column: 1 }, to: { row: salesEnd, column: 7 } };
  }

  sheet.columns = [
    { width: 13 },
    { width: 18 },
    { width: 26 },
    { width: 26 },
    { width: 22 },
    { width: 16 },
    { width: 18 },
    { width: 3 },
    { width: 3 },
    { width: 13 },
    { width: 16 },
    { width: 20 },
    { width: 18 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
