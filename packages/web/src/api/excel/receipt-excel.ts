import ExcelJS from "exceljs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDate(value: string) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const GREY = "FF9CA3AF";
const DARK = "FF111827";
const GREEN = "FF16A34A";

/** Single receipt laid out to mirror the printed A4 receipt. */
export async function renderReceiptExcel(r: any) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Aeronaut Travels (Pvt) Ltd";
  const ws = wb.addWorksheet("Receipt", {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1 },
  });

  ws.columns = [
    { width: 22 },
    { width: 22 },
    { width: 22 },
    { width: 24 },
  ];

  const label = (cell: string, text: string) => {
    ws.getCell(cell).value = text;
    ws.getCell(cell).font = { size: 7.5, bold: true, color: { argb: GREY } };
  };
  const value = (cell: string, text: any, size = 10) => {
    ws.getCell(cell).value = text;
    ws.getCell(cell).font = { size, bold: true, color: { argb: DARK } };
  };
  const rule = (row: number) => {
    for (let c = 1; c <= 4; c++) {
      ws.getCell(row, c).border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
    }
  };

  ws.mergeCells("A1:B1");
  ws.getCell("A1").value = "AERONAUT TRAVELS";
  ws.getCell("A1").font = { size: 16, bold: true };
  ws.mergeCells("A2:B2");
  ws.getCell("A2").value = "YOUR INTERNATIONAL TRAVEL PARTNER";
  ws.getCell("A2").font = { size: 7.5, bold: true, color: { argb: GREY } };

  ws.mergeCells("C1:D1");
  ws.getCell("C1").value = "RECEIPT.";
  ws.getCell("C1").font = { size: 20, bold: true };
  ws.getCell("C1").alignment = { horizontal: "right" };
  ws.mergeCells("C2:D2");
  ws.getCell("C2").value = "OFFICIAL RECEIPT";
  ws.getCell("C2").font = { size: 8, color: { argb: GREY } };
  ws.getCell("C2").alignment = { horizontal: "right" };
  rule(3);

  label("A4", "RECEIPT NO.");
  label("B4", "PAYMENT NO.");
  label("C4", "PAYMENT DATE");
  label("D4", "PAYMENT METHOD");
  value("A5", r.receiptNumber);
  value("B5", r.paymentNumber);
  value("C5", fmtDate(r.paymentDate));
  value("D5", r.paymentMethod);
  rule(6);

  label("A7", "RECEIVED FROM");
  value("A8", r.customerName, 12);
  ws.getCell("A9").value = r.customerCode ?? "";
  ws.getCell("A9").font = { size: 9, color: { argb: GREY } };
  rule(10);

  label("A11", "INVOICE NUMBER(S)");
  label("C11", "REFERENCE NUMBER");
  ws.mergeCells("A12:B12");
  value("A12", r.allocations?.length ? r.allocations.map((a: any) => a.invoiceNumber).join(", ") : "—");
  ws.mergeCells("C12:D12");
  value("C12", [r.bank, r.referenceNumber].filter(Boolean).join(" ") || "—");
  rule(13);

  label("A14", "AMOUNT PAID");
  label("D14", "RECEIVED BY");
  ws.getCell("A15").value = r.amount;
  ws.getCell("A15").numFmt = '"LKR" #,##0.00';
  ws.getCell("A15").font = { size: 16, bold: true, color: { argb: GREEN } };
  value("D15", r.receivedBy);
  ws.getCell("D15").alignment = { horizontal: "right" };

  let row = 17;
  if (r.allocations?.length) {
    ws.getCell(row, 1).value = "INVOICE SET-OFF";
    ws.getCell(row, 1).font = { size: 7.5, bold: true, color: { argb: GREY } };
    ws.getCell(row, 4).value = "AMOUNT APPLIED";
    ws.getCell(row, 4).font = { size: 7.5, bold: true, color: { argb: GREY } };
    ws.getCell(row, 4).alignment = { horizontal: "right" };
    rule(row);
    row++;

    for (const a of r.allocations) {
      ws.getCell(row, 1).value = a.invoiceNumber;
      ws.getCell(row, 1).font = { size: 10 };
      ws.getCell(row, 4).value = a.amountApplied;
      ws.getCell(row, 4).numFmt = "#,##0.00";
      ws.getCell(row, 4).alignment = { horizontal: "right" };
      row++;
    }

    ws.getCell(row, 1).value = "TOTAL SET OFF";
    ws.getCell(row, 1).font = { size: 10, bold: true };
    ws.getCell(row, 4).value = r.allocatedAmount;
    ws.getCell(row, 4).numFmt = "#,##0.00";
    ws.getCell(row, 4).font = { size: 10, bold: true };
    ws.getCell(row, 4).alignment = { horizontal: "right" };
    for (let c = 1; c <= 4; c++) {
      ws.getCell(row, c).border = { top: { style: "thin", color: { argb: DARK } } };
    }
    row += 2;
  }

  if (r.unallocatedAmount > 0.009) {
    ws.mergeCells(row, 1, row, 4);
    ws.getCell(row, 1).value = `Unapplied amount of LKR ${r.unallocatedAmount.toFixed(
      2
    )} carried to the customer credit account.`;
    ws.getCell(row, 1).font = { size: 9, italic: true, color: { argb: "FF2563EB" } };
    row += 2;
  }

  row += 3;
  ws.getCell(row, 4).value = "Authorised Signatory";
  ws.getCell(row, 4).font = { size: 9, bold: true };
  ws.getCell(row, 4).alignment = { horizontal: "right" };
  ws.getCell(row, 4).border = { top: { style: "thin", color: { argb: GREY } } };
  row++;
  ws.getCell(row, 4).value = "Aeronaut Travels (Pvt) Ltd";
  ws.getCell(row, 4).font = { size: 8, color: { argb: GREY } };
  ws.getCell(row, 4).alignment = { horizontal: "right" };

  row += 2;
  ws.mergeCells(row, 1, row, 4);
  ws.getCell(row, 1).value = "THANK YOU FOR YOUR PAYMENT";
  ws.getCell(row, 1).font = { size: 10, bold: true };
  ws.getCell(row, 1).alignment = { horizontal: "center" };
  row += 2;

  const footer = [
    ["ADDRESS", "759/1/1 Kanthi Mawatha, Hunupitiya, Wattala"],
    ["PHONE", "+94 114 27 37 27"],
    ["EMAIL", "aeronauttravels@gmail.com"],
    ["WEB", "www.aeronauttravels.lk"],
  ];
  footer.forEach(([l], i) => {
    ws.getCell(row, i + 1).value = l;
    ws.getCell(row, i + 1).font = { size: 7, bold: true, color: { argb: GREY } };
  });
  footer.forEach(([, v], i) => {
    ws.getCell(row + 1, i + 1).value = v;
    ws.getCell(row + 1, i + 1).font = { size: 8.5 };
    ws.getCell(row + 1, i + 1).alignment = { wrapText: true, vertical: "top" };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Full receipts register for accounting. */
export async function renderReceiptsListExcel(rows: any[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Aeronaut Travels (Pvt) Ltd";
  const ws = wb.addWorksheet("Receipts Register", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  ws.mergeCells("A1:H1");
  ws.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD — PAYMENTS & RECEIPTS REGISTER";
  ws.getCell("A1").font = { bold: true, size: 14 };
  ws.mergeCells("A2:H2");
  ws.getCell("A2").value = `Generated: ${fmtDate(new Date().toISOString().slice(0, 10))}   |   Receipts: ${
    rows.length
  }   |   Currency: LKR`;
  ws.getCell("A2").font = { size: 9, color: { argb: GREY } };

  const totalReceived = rows.reduce((s, r) => s + r.amount, 0);
  const totalAllocated = rows.reduce((s, r) => s + r.allocatedAmount, 0);
  const pairs: [string, number][] = [
    ["Total Received", totalReceived],
    ["Total Set Off", totalAllocated],
    ["Customer Credit", totalReceived - totalAllocated],
  ];
  pairs.forEach(([l, v], i) => {
    const c = i * 2 + 1;
    ws.getCell(4, c).value = l;
    ws.getCell(4, c).font = { bold: true, size: 9 };
    ws.getCell(4, c + 1).value = v;
    ws.getCell(4, c + 1).numFmt = "#,##0.00";
    ws.getCell(4, c + 1).font = { bold: true, size: 9 };
  });

  const cols: { key: string; label: string; width: number; money?: boolean }[] = [
    { key: "receiptNumber", label: "RECEIPT NO.", width: 24 },
    { key: "paymentNumber", label: "PAYMENT NO.", width: 15 },
    { key: "paymentDate", label: "PAYMENT DATE", width: 14 },
    { key: "customerName", label: "CUSTOMER", width: 26 },
    { key: "customerCode", label: "CUST CODE", width: 13 },
    { key: "paymentMethod", label: "METHOD", width: 18 },
    { key: "bank", label: "BANK", width: 16 },
    { key: "referenceNumber", label: "REFERENCE", width: 22 },
    { key: "amount", label: "AMOUNT RECEIVED", width: 17, money: true },
    { key: "allocatedAmount", label: "SET OFF", width: 15, money: true },
    { key: "unallocatedAmount", label: "CREDIT BALANCE", width: 16, money: true },
    { key: "status", label: "STATUS", width: 18 },
    { key: "invoices", label: "INVOICES SET OFF", width: 34 },
    { key: "receivedBy", label: "RECEIVED BY", width: 14 },
    { key: "remark", label: "REMARK", width: 26 },
  ];

  const HEAD = 5;
  cols.forEach((col, i) => {
    const cell = ws.getCell(HEAD, i + 1);
    cell.value = col.label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
    cell.alignment = { horizontal: col.money ? "right" : "left", vertical: "middle" };
    ws.getColumn(i + 1).width = col.width;
  });
  ws.getRow(HEAD).height = 20;

  rows.forEach((r, ri) => {
    const rowIdx = HEAD + 1 + ri;
    cols.forEach((col, i) => {
      const cell = ws.getCell(rowIdx, i + 1);
      if (col.key === "paymentDate") cell.value = fmtDate(r.paymentDate);
      else if (col.key === "invoices")
        cell.value = (r.allocations ?? []).map((a: any) => a.invoiceNumber).join(", ");
      else if (col.money) {
        cell.value = r[col.key] ?? 0;
        cell.numFmt = "#,##0.00";
        cell.alignment = { horizontal: "right" };
      } else cell.value = r[col.key] ?? "";
      cell.font = { size: 9 };
      cell.border = { bottom: { style: "hair", color: { argb: "FFE5E7EB" } } };
    });
  });

  const totalRow = HEAD + 1 + rows.length;
  cols.forEach((col, i) => {
    const cell = ws.getCell(totalRow, i + 1);
    if (i === 0) cell.value = "TOTAL";
    else if (col.money) {
      cell.value = rows.reduce((s, r) => s + (Number(r[col.key]) || 0), 0);
      cell.numFmt = "#,##0.00";
      cell.alignment = { horizontal: "right" };
    }
    cell.font = { bold: true, size: 9 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    cell.border = { top: { style: "thin", color: { argb: DARK } } };
  });

  ws.autoFilter = { from: { row: HEAD, column: 1 }, to: { row: HEAD + rows.length, column: cols.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
