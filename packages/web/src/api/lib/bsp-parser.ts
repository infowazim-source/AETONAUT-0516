/**
 * BSP Statement Check — IATA BSP statement PDF extraction.
 *
 * The parser is read-only: it never mutates the uploaded PDF and never writes
 * back to invoices, purchase orders or the Master Ledger.
 *
 * The statement is a Crystal Reports column layout, so the text is rebuilt from
 * the PDF text items by their x/y position. That keeps every column in place and
 * lets the parser take the amount from the final, far-right BALANCE PAYABLE
 * column instead of the Transaction / FARE / TAX / COBL / Commission columns.
 *
 * Structure that is understood:
 *   SUMMARY ......................... printed category totals
 *   CATEGORY ... BSP | WEBSALES-EDIS | WEBSALES-WEBL
 *     *** ISSUES ...... TKTT / EMDS / EMDA / CANX ... lines
 *     ISSUES TOTAL
 *     *** REFUNDS ..... RFND lines (negative amounts)
 *     REFUNDS TOTAL
 *   GRAND TOTAL (LKR)
 */

/** TRNC codes seen on IATA BSP billing statements. */
const TRNC_CODES = [
  "TKTT",
  "TKTA",
  "EMDA",
  "EMDS",
  "RFND",
  "RFNC",
  "ACMA",
  "ACMD",
  "ADMA",
  "ADMD",
  "CANN",
  "CANX",
  "SPDR",
  "SPCR",
  "TASF",
];

const MONTHS: Record<string, string> = {
  JAN: "01",
  FEB: "02",
  MAR: "03",
  APR: "04",
  MAY: "05",
  JUN: "06",
  JUL: "07",
  AUG: "08",
  SEP: "09",
  OCT: "10",
  NOV: "11",
  DEC: "12",
};

export type BspCategory = "BSP" | "WEBSALES-EDIS" | "WEBSALES-WEBL" | "UNKNOWN";
export type BspSection = "ISSUES" | "REFUNDS" | "OTHER";

export type BspParsedRecord = {
  /** Airline prefix exactly as printed — leading zeros preserved ("098"). */
  airCode: string;
  /** Transaction type: TKTT | EMDS | EMDA | RFND | CANX ... */
  trnc: string;
  documentNumber: string;
  /** "603-2903674502" — AIR prefix + "-" + document number. */
  ticketNo: string;
  issueDate: string;
  category: BspCategory;
  section: BspSection;
  transactionAmount: number;
  fareAmount: number;
  taxAmount: number;
  coblAmount: number;
  commission: number;
  /** The final, far-right BALANCE PAYABLE column. */
  balancePayable: number;
  confidence: "high" | "low";
  parseNote: string | null;
  rawLine: string;
};

export type BspCategoryTotals = {
  category: BspCategory;
  /** Printed on the statement. */
  printed: number | null;
  /** Sum of the extracted Balance Payable figures. */
  computed: number;
  printedIssues: number | null;
  computedIssues: number;
  printedRefunds: number | null;
  computedRefunds: number;
  ok: boolean;
  difference: number;
};

export type BspValidation = {
  ok: boolean;
  categories: BspCategoryTotals[];
  printedGrandTotal: number | null;
  computedGrandTotal: number;
  grandDifference: number;
  /** Human readable failure list, empty when the extraction reconciles. */
  failures: string[];
};

export type BspParseResult = {
  billingPeriod: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  records: BspParsedRecord[];
  validation: BspValidation;
  /** Lines that looked like transactions but could not be read at all. */
  skipped: string[];
};

/** "24-AUG-2026" / "24AUG26" / "2026-08-24" -> "2026-08-24"; unknown input returned as-is. */
export function normaliseDate(raw: string): string {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!s) return "";
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return s;
  m = /^(\d{1,2})[-/ ]?([A-Z]{3})[-/ ]?(\d{2,4})$/.exec(s);
  if (m) {
    const mm = MONTHS[m[2]];
    if (mm) {
      const yy = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${yy}-${mm}-${m[1].padStart(2, "0")}`;
    }
  }
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return raw.trim();
}

/** "24-AUG-2026" kept in BSP display form for the header line. */
function displayDate(raw: string): string {
  return String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "-");
}

/** A BSP money token: 128,468 | -85,032 | 1,660.50 | 0 | 75,102* (COBL marker). */
const MONEY_TOKEN = /^-?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\*?$|^-?\d+(?:\.\d{1,2})?\*?$/;

/**
 * Amount cleanup. Returns the numeric value plus a flag when the token does not
 * look like a clean BSP figure, so the record can be sent to Manual Review
 * instead of being trusted.
 */
export function parseAmount(token: string): { value: number; suspicious: boolean } {
  let raw = String(token ?? "").trim();
  let sign = 1;
  if (/CR$/i.test(raw)) sign = -1;
  raw = raw.replace(/\s*(CR|DR)$/i, "").replace(/\*+$/, "").trim();
  if (/^\(.*\)$/.test(raw)) {
    sign = -1;
    raw = raw.slice(1, -1);
  }
  if (raw.startsWith("-")) {
    sign = -1;
    raw = raw.slice(1);
  }

  let suspicious = false;
  const groups = raw.split(",");
  if (groups.length > 1) {
    const tailOk = groups.slice(1).every((g) => /^\d{3}(\.\d{1,2})?$/.test(g));
    if (!tailOk) suspicious = true;
    if (groups[0].length > 3) {
      // "2116,537" -> "116,537": drop duplicated leading digits from a bad text layer.
      groups[0] = groups[0].slice(groups[0].length - 3);
      suspicious = true;
    }
    raw = groups.join(",");
  }

  const numeric = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(numeric)) return { value: 0, suspicious: true };
  return { value: Math.round(numeric * sign * 100) / 100, suspicious };
}

const moneyValue = (token: string) => parseAmount(token).value;

/**
 * Rebuild the page text from the PDF text items using their x/y positions, one
 * string per printed line. Column order is preserved, which is what makes the
 * far-right Balance Payable column readable.
 */
export async function extractPdfLines(data: Uint8Array): Promise<string[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data);
  const lines: string[] = [];

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    const page = await pdf.getPage(pageNo);
    const content: any = await page.getTextContent();
    const rows = new Map<number, { x: number; str: string; width: number }[]>();

    for (const item of content.items as any[]) {
      const str = String(item?.str ?? "");
      if (!str.trim()) continue;
      const x = Number(item.transform?.[4] ?? 0);
      const y = Number(item.transform?.[5] ?? 0);
      // Bucket to 2pt so sub-pixel baseline jitter keeps one printed row together.
      const key = Math.round(y / 2) * 2;
      const list = rows.get(key) ?? [];
      list.push({ x, str, width: Number(item.width ?? 0) });
      rows.set(key, list);
    }

    for (const key of [...rows.keys()].sort((a, b) => b - a)) {
      const items = (rows.get(key) ?? []).sort((a, b) => a.x - b.x);
      let line = "";
      let cursor = items[0]?.x ?? 0;
      for (const item of items) {
        const gap = item.x - cursor;
        if (line) line += gap > 3 ? "  " : gap > 0.5 ? " " : "";
        line += item.str.trim();
        cursor = item.x + item.width;
      }
      if (line.trim()) lines.push(line.replace(/\s+$/, ""));
    }
  }
  return lines;
}

/** Backwards-compatible flat text extraction. */
export async function extractPdfText(data: Uint8Array): Promise<string> {
  return (await extractPdfLines(data)).join("\n");
}

/** Pull the billing period ("260804") and its date range out of the statement head. */
function readBillingPeriod(text: string) {
  const flat = text.replace(/\s+/g, " ");
  let billingPeriod: string | null = null;
  let periodFrom: string | null = null;
  let periodTo: string | null = null;

  const labelled =
    /(?:BILLING\s*PERIOD|PERIOD\s*(?:NO|NUMBER)?)\s*[:#]?\s*(\d{6})/i.exec(flat) ??
    /\b(\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[1-4]\d))\b(?=[^\d]{0,40}(?:\d{1,2}[-\s]?[A-Z]{3}))/i.exec(flat);
  if (labelled) billingPeriod = labelled[1];

  const range =
    /(\d{1,2}[-\s]?[A-Z]{3}[-\s]?\d{2,4})\s*(?:TO|-|–|THROUGH|UNTIL)\s*(\d{1,2}[-\s]?[A-Z]{3}[-\s]?\d{2,4})/i.exec(
      flat
    );
  if (range) {
    periodFrom = displayDate(range[1]);
    periodTo = displayDate(range[2]);
  }
  if (!billingPeriod) {
    const bare = /\b(\d{6})\b/.exec(flat);
    if (bare) billingPeriod = bare[1];
  }
  return { billingPeriod, periodFrom, periodTo };
}

/** Every money token on a line, in printed left-to-right order. */
function moneyTokens(rest: string) {
  return rest
    .split(/\s+/)
    .filter((t) => t && MONEY_TOKEN.test(t))
    .map((t) => t);
}

/**
 * One transaction line:
 *   603  TKTT  2903674502  25AUG26  FFVV  I  CA  128,468 ... 128,468
 * The airline prefix keeps its leading zeros because it is read as text.
 */
const TXN_RE = /^(\d{3})\s+\+?([A-Z]{4})\s+(\d{6,14})\s+(\d{1,2}[A-Z]{3}\d{2})\b(.*)$/;

function readTransaction(line: string, category: BspCategory, section: BspSection): BspParsedRecord | null {
  const compact = line.trim().replace(/\s+/g, " ");
  const m = TXN_RE.exec(compact);
  if (!m) return null;
  const [, airCode, trnc, documentNumber, dateToken, rest] = m;
  if (!TRNC_CODES.includes(trnc)) return null;

  const notes: string[] = [];
  let confidence: "high" | "low" = "high";

  const issueDate = normaliseDate(dateToken);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
    notes.push("Issue date could not be read");
    confidence = "low";
  }

  const tokens = moneyTokens(rest);
  if (tokens.length === 0) {
    notes.push("No amount columns found on this line");
    confidence = "low";
  }
  if (tokens.some((t) => parseAmount(t).suspicious)) {
    notes.push("An amount could not be read cleanly");
    confidence = "low";
  }

  // BALANCE PAYABLE is always the final, far-right figure on the line.
  const balancePayable = tokens.length ? moneyValue(tokens[tokens.length - 1]) : 0;
  const transactionAmount = tokens.length ? moneyValue(tokens[0]) : 0;
  const fareAmount = tokens.length > 1 ? moneyValue(tokens[1]) : 0;
  // TAX is the third printed figure when the tax breakdown columns are present.
  const taxAmount = tokens.length > 5 ? moneyValue(tokens[2]) : 0;
  // COBL sits between the tax block and the commission rates — never the balance.
  const coblAmount = tokens.length > 4 ? moneyValue(tokens[tokens.length - 5]) : 0;
  const commission = tokens.length > 3 ? moneyValue(tokens[tokens.length - 4]) : 0;

  return {
    airCode,
    trnc,
    documentNumber,
    ticketNo: `${airCode}-${documentNumber}`,
    issueDate,
    category,
    section,
    transactionAmount,
    fareAmount,
    taxAmount,
    coblAmount,
    commission,
    balancePayable,
    confidence,
    parseNote: notes.length ? notes.join("; ") : null,
    rawLine: compact.slice(0, 400),
  };
}

const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

/** Extract the billing period, every transaction and the printed control totals. */
export function parseBspStatementText(text: string): BspParseResult {
  const clean = String(text ?? "").replace(/\r/g, "");
  const { billingPeriod, periodFrom, periodTo } = readBillingPeriod(clean);

  const records: BspParsedRecord[] = [];
  const skipped: string[] = [];

  const printedCategory = new Map<BspCategory, number>();
  const printedIssues = new Map<BspCategory, number>();
  const printedRefunds = new Map<BspCategory, number>();
  let printedGrandTotal: number | null = null;

  let category: BspCategory = "UNKNOWN";
  let section: BspSection = "OTHER";
  let inSummary = false;

  for (const raw of clean.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) continue;
    const compact = line.trim().replace(/\s+/g, " ");
    const upper = compact.toUpperCase();

    if (/^SUMMARY\b/.test(upper)) {
      inSummary = true;
      continue;
    }

    // --- printed control totals -------------------------------------------
    const summaryTotal = /^(BSP|WEBSALES-EDIS|WEBSALES-WEBL)\s+TOTAL\b(.*)$/.exec(upper);
    if (summaryTotal) {
      const tokens = moneyTokens(summaryTotal[2]);
      if (tokens.length) printedCategory.set(summaryTotal[1] as BspCategory, moneyValue(tokens[tokens.length - 1]));
      continue;
    }
    if (/^GRAND TOTAL \(LKR\)/.test(upper)) {
      const tokens = moneyTokens(upper.replace(/^GRAND TOTAL \(LKR\)/, ""));
      if (tokens.length) printedGrandTotal = moneyValue(tokens[tokens.length - 1]);
      inSummary = false;
      continue;
    }
    if (/^ISSUES TOTAL\b/.test(upper)) {
      const tokens = moneyTokens(upper.replace(/^ISSUES TOTAL/, ""));
      if (tokens.length && category !== "UNKNOWN")
        printedIssues.set(category, moneyValue(tokens[tokens.length - 1]));
      continue;
    }
    if (/^REFUNDS TOTAL\b/.test(upper)) {
      const tokens = moneyTokens(upper.replace(/^REFUNDS TOTAL/, ""));
      if (tokens.length && category !== "UNKNOWN")
        printedRefunds.set(category, moneyValue(tokens[tokens.length - 1]));
      continue;
    }

    // --- category / section switches ---------------------------------------
    const cat = /^CATEGORY\b(.*)$/.exec(upper);
    if (cat && !inSummary) {
      const tail = cat[1].trim();
      if (/WEBSALES-EDIS/.test(tail)) category = "WEBSALES-EDIS";
      else if (/WEBSALES-WEBL/.test(tail)) category = "WEBSALES-WEBL";
      else if (/\bBSP\b/.test(tail)) category = "BSP";
      section = "OTHER";
      continue;
    }
    if (/^\*{2,}\s*ISSUES/.test(upper)) {
      section = "ISSUES";
      continue;
    }
    if (/^\*{2,}\s*REFUNDS/.test(upper)) {
      section = "REFUNDS";
      continue;
    }

    // --- transactions --------------------------------------------------------
    const record = readTransaction(compact, category, section);
    if (record) {
      records.push(record);
      continue;
    }
    // A line that starts with an AIR + TRNC pair but could not be read at all.
    if (/^\d{3}\s+\+?[A-Z]{4}\b/.test(upper) && TRNC_CODES.some((c) => upper.includes(c))) {
      skipped.push(compact.slice(0, 200));
    }
  }

  // --- validation against the printed totals ---------------------------------
  const categories: BspCategory[] = ["BSP", "WEBSALES-EDIS", "WEBSALES-WEBL"];
  const failures: string[] = [];
  const categoryTotals: BspCategoryTotals[] = [];

  for (const cat of categories) {
    const rows = records.filter((r) => r.category === cat);
    const printed = printedCategory.get(cat) ?? null;
    if (rows.length === 0 && printed == null) continue;
    const computed = r2(rows.reduce((s, r) => s + r.balancePayable, 0));
    const computedIssues = r2(
      rows.filter((r) => r.section === "ISSUES").reduce((s, r) => s + r.balancePayable, 0)
    );
    const computedRefunds = r2(
      rows.filter((r) => r.section === "REFUNDS").reduce((s, r) => s + r.balancePayable, 0)
    );
    const pIssues = printedIssues.get(cat) ?? null;
    const pRefunds = printedRefunds.get(cat) ?? null;
    const difference = r2(computed - (printed ?? computed));
    const ok =
      printed != null &&
      Math.abs(difference) < 0.5 &&
      (pIssues == null || Math.abs(computedIssues - pIssues) < 0.5) &&
      (pRefunds == null || Math.abs(computedRefunds - pRefunds) < 0.5);

    if (!ok) {
      if (printed == null) failures.push(`${cat}: no printed total found in the PDF to check against`);
      else if (Math.abs(difference) >= 0.5)
        failures.push(
          `${cat}: extracted ${computed.toLocaleString("en-US", {
            minimumFractionDigits: 2,
          })} vs printed ${printed.toLocaleString("en-US", {
            minimumFractionDigits: 2,
          })} (difference ${difference.toLocaleString("en-US", { minimumFractionDigits: 2 })})`
        );
      else if (pIssues != null && Math.abs(computedIssues - pIssues) >= 0.5)
        failures.push(
          `${cat} issues: extracted ${computedIssues.toLocaleString("en-US")} vs printed ${pIssues.toLocaleString(
            "en-US"
          )}`
        );
      else if (pRefunds != null && Math.abs(computedRefunds - pRefunds) >= 0.5)
        failures.push(
          `${cat} refunds: extracted ${computedRefunds.toLocaleString(
            "en-US"
          )} vs printed ${pRefunds.toLocaleString("en-US")}`
        );
    }

    categoryTotals.push({
      category: cat,
      printed,
      computed,
      printedIssues: pIssues,
      computedIssues,
      printedRefunds: pRefunds,
      computedRefunds,
      ok,
      difference,
    });
  }

  const computedGrandTotal = r2(records.reduce((s, r) => s + r.balancePayable, 0));
  const grandDifference = r2(computedGrandTotal - (printedGrandTotal ?? computedGrandTotal));
  if (printedGrandTotal == null) failures.push("Grand Total not found in the PDF");
  else if (Math.abs(grandDifference) >= 0.5)
    failures.push(
      `Grand Total: extracted ${computedGrandTotal.toLocaleString("en-US", {
        minimumFractionDigits: 2,
      })} vs printed ${printedGrandTotal.toLocaleString("en-US", {
        minimumFractionDigits: 2,
      })} (difference ${grandDifference.toLocaleString("en-US", { minimumFractionDigits: 2 })})`
    );

  return {
    billingPeriod,
    periodFrom,
    periodTo,
    records,
    skipped,
    validation: {
      ok: failures.length === 0,
      categories: categoryTotals,
      printedGrandTotal,
      computedGrandTotal,
      grandDifference,
      failures,
    },
  };
}
