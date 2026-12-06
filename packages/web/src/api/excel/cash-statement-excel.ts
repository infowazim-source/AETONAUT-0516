import ExcelJS from "exceljs";
import type { StatementPayload, ReportPayload } from "../routes/cashbook";

const MONEY_FMT = "#,##0.00";

function safeSheetName(name: string, used: Set<string>) {
  let base = name.replace(/[\\/*?:[\]]/g, "").slice(0, 31) || "Sheet";
  let out = base;
  let i = 2;
  while (used.has(out)) {
    const suffix = ` ${i++}`;
    out = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(out);
  return out;
}

function writeSection(wb: ExcelJS.Workbook, section: ReportPayload, used: Set<string>) {
  const ws = wb.addWorksheet(safeSheetName(section.title, used), {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const colCount = section.columns.length;
  const lastCol = String.fromCharCode(64 + Math.min(colCount, 26));

  ws.mergeCells(`A1:${lastCol}1`);
  ws.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD";
  ws.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF111827" } };

  ws.mergeCells(`A2:${lastCol}2`);
  ws.getCell("A2").value = `${section.title} — ${section.subtitle} · Currency: LKR`;
  ws.getCell("A2").font = { size: 10, color: { argb: "FF6B7280" } };

  ws.mergeCells(`A3:${lastCol}3`);
  ws.getCell("A3").value = section.totals.map((t) => `${t.label}: ${t.value}`).join("    |    ");
  ws.getCell("A3").font = { bold: true, size: 10, color: { argb: "FF2563EB" } };

  ws.getRow(4).height = 6;

  const header = ws.getRow(5);
  section.columns.forEach((col, i) => {
    const cell = header.getCell(i + 1);
    cell.value = col.label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
    cell.alignment = { horizontal: col.align === "right" ? "right" : "left", vertical: "middle" };
    cell.border = { bottom: { style: "thin", color: { argb: "FF111827" } } };
    ws.getColumn(i + 1).width = Math.max(10, Math.round(col.width / 5.2));
  });
  header.height = 20;

  section.rows.forEach((row, ri) => {
    const r = ws.getRow(6 + ri);
    section.columns.forEach((col, i) => {
      const cell = r.getCell(i + 1);
      const raw = row[col.key];
      if (col.money) {
        cell.value = Number(raw) || 0;
        cell.numFmt = MONEY_FMT;
        cell.alignment = { horizontal: "right" };
      } else {
        cell.value = raw === null || raw === undefined || raw === "" ? "-" : raw;
        cell.alignment = { horizontal: col.align === "right" ? "right" : "left" };
      }
      cell.font = { size: 9 };
      cell.border = { bottom: { style: "hair", color: { argb: "FFEEF0F3" } } };
    });
  });

  if (section.totals.length > 0) {
    const foot = ws.getRow(7 + section.rows.length);
    foot.getCell(1).value = "SUMMARY";
    foot.getCell(1).font = { bold: true, size: 9 };
    section.totals.forEach((t, i) => {
      const cell = foot.getCell(Math.min(2 + i, colCount));
      cell.value = `${t.label}: ${t.value}`;
      cell.font = { bold: true, size: 9 };
    });
  }

  if (section.rows.length > 0) {
    ws.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5 + section.rows.length, column: colCount },
    };
  }
}

/** Full cashbook statement — a cover sheet plus one sheet per report section. */
export async function renderCashStatementExcel(payload: StatementPayload) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Aeronaut Travels";
  wb.created = new Date();

  const used = new Set<string>();
  const cover = wb.addWorksheet(safeSheetName("Statement Summary", used), {
    pageSetup: { orientation: "landscape", fitToPage: true },
  });

  cover.mergeCells("A1:D1");
  cover.getCell("A1").value = "AERONAUT TRAVELS (PVT) LTD";
  cover.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF111827" } };

  cover.mergeCells("A2:D2");
  cover.getCell("A2").value = `${payload.title} — ${payload.subtitle} · Currency: LKR`;
  cover.getCell("A2").font = { size: 10, color: { argb: "FF6B7280" } };

  cover.getColumn(1).width = 34;
  cover.getColumn(2).width = 26;
  cover.getColumn(3).width = 16;
  cover.getColumn(4).width = 16;

  let row = 4;
  cover.getCell(`A${row}`).value = "OVERALL POSITION";
  cover.getCell(`A${row}`).font = { bold: true, size: 11 };
  row += 1;
  for (const t of payload.totals) {
    cover.getCell(`A${row}`).value = t.label;
    cover.getCell(`A${row}`).font = { size: 10 };
    cover.getCell(`B${row}`).value = t.value;
    cover.getCell(`B${row}`).font = { bold: true, size: 10, color: { argb: "FF2563EB" } };
    row += 1;
  }

  row += 1;
  cover.getCell(`A${row}`).value = "CONTENTS";
  cover.getCell(`A${row}`).font = { bold: true, size: 11 };
  row += 1;
  const head = cover.getRow(row);
  ["SECTION", "PERIOD", "ROWS"].forEach((label, i) => {
    const cell = head.getCell(i + 1);
    cell.value = label;
    cell.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111827" } };
  });
  row += 1;
  for (const s of payload.sections) {
    cover.getCell(`A${row}`).value = s.title;
    cover.getCell(`B${row}`).value = s.subtitle;
    cover.getCell(`C${row}`).value = s.rows.length;
    cover.getRow(row).font = { size: 9 };
    row += 1;
  }

  for (const section of payload.sections) writeSection(wb, section, used);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
