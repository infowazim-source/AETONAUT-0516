import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderBspStockPdf } from "../pdf/bsp-stock-render";
import { renderBspStockExcel } from "../excel/bsp-stock-excel";

/** Normalise CMB / mad -> CMB-MAD */
function formatSector(sector: string | null | undefined): string {
  const codes = String(sector ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((x) => /^[A-Z]{3}$/.test(x));
  return codes.join("-");
}

/** One ticket document posted to the IATA BSP stock register. */
export type BspStockRow = {
  poId: number;
  poNumber: string;
  invoiceId: number | null;
  invoiceNumber: string;
  issueDate: string;
  carrierSupplier: string;
  customer: string;
  sType: string;
  gdsEngine: string;
  al: string;
  documentNo: string;
  sector: string;
  passengerName: string;
  cos: string;
  total: number;
  status: string;
};

export type BspStockSummary = {
  documents: number;
  purchaseOrders: number;
  days: number;
  totalValue: number;
  carriers: number;
  byStatus: { status: string; documents: number; total: number }[];
  byType: { sType: string; documents: number; total: number }[];
  byDay: { date: string; documents: number; total: number }[];
};

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Pulled straight from Purchase Information & Bookings: every ticket item on a
 * purchase order flagged "Post to BSP Stock Register" becomes one stock line.
 */
async function buildStockRows(): Promise<BspStockRow[]> {
  const pos = await db.select().from(schema.purchaseOrders);
  const tickets = await db.select().from(schema.poTicketItems);
  const invoices = await db.select().from(schema.invoices);

  const invoiceIdByNumber = new Map(invoices.map((i) => [i.invoiceNumber, i.id]));
  const invoiceIdByPo = new Map(invoices.filter((i) => i.poId).map((i) => [i.poId as number, i.id]));
  const poById = new Map(pos.map((p) => [p.id, p]));

  const rows: BspStockRow[] = [];

  for (const t of tickets) {
    const po = poById.get(t.poId);
    if (!po) continue;
    if (!po.postBspStockRegister) continue;

    const invoiceNumber = po.invoiceNumber ?? "";
    rows.push({
      poId: po.id,
      poNumber: po.poNumber,
      invoiceId: invoiceIdByNumber.get(invoiceNumber) ?? invoiceIdByPo.get(po.id) ?? null,
      invoiceNumber,
      issueDate: po.issueDate ?? "",
      carrierSupplier: po.carrierSupplier || po.airlineSelection || t.airline || "",
      customer: po.customerName || "",
      sType: t.ticketStatus || "New Issue",
      gdsEngine: t.gds || po.gds || "",
      al: t.alCode || "",
      documentNo: t.documentNo || "",
      sector: formatSector(t.sector),
      passengerName: t.passengerName || "",
      cos: t.cos || "",
      total: r2(t.lineTotal),
      status: po.status,
    });
  }

  // Oldest day first (ascending); inside a day keep PO then document order.
  rows.sort((a, b) => {
    if (a.issueDate !== b.issueDate) return a.issueDate < b.issueDate ? -1 : 1;
    if (a.poNumber !== b.poNumber) return a.poNumber < b.poNumber ? -1 : 1;
    return a.documentNo < b.documentNo ? -1 : 1;
  });

  return rows;
}

function applyStockFilters(rows: BspStockRow[], q: Record<string, string | undefined>) {
  let result = rows;

  if (q.search) {
    const s = q.search.toLowerCase();
    result = result.filter((r) =>
      [r.poNumber, r.invoiceNumber, r.documentNo, r.passengerName, r.customer, r.carrierSupplier, r.sector, r.al]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    );
  }
  if (q.dateFrom) result = result.filter((r) => r.issueDate >= q.dateFrom!);
  if (q.dateTo) result = result.filter((r) => r.issueDate <= q.dateTo!);
  if (q.carrier) result = result.filter((r) => r.carrierSupplier === q.carrier);
  if (q.customer) result = result.filter((r) => r.customer === q.customer);
  if (q.sType) result = result.filter((r) => r.sType === q.sType);
  if (q.gds) result = result.filter((r) => r.gdsEngine === q.gds);
  if (q.al) result = result.filter((r) => r.al === q.al);
  if (q.cos) result = result.filter((r) => r.cos === q.cos);
  if (q.status) result = result.filter((r) => r.status === q.status);
  if (q.documentNo)
    result = result.filter((r) => r.documentNo.toLowerCase().includes(q.documentNo!.toLowerCase()));
  if (q.poNumber) result = result.filter((r) => r.poNumber.toLowerCase().includes(q.poNumber!.toLowerCase()));
  if (q.sector) result = result.filter((r) => r.sector.toLowerCase().includes(q.sector!.toLowerCase()));

  return result;
}

function stockSummary(rows: BspStockRow[]): BspStockSummary {
  const group = <K extends string>(key: (r: BspStockRow) => string) => {
    const map = new Map<string, { documents: number; total: number }>();
    for (const r of rows) {
      const k = key(r) || "—";
      const cur = map.get(k) ?? { documents: 0, total: 0 };
      cur.documents += 1;
      cur.total = r2(cur.total + r.total);
      map.set(k, cur);
    }
    return [...map.entries()] as [K, { documents: number; total: number }][];
  };

  const byStatus = group((r) => r.status)
    .map(([status, v]) => ({ status, ...v }))
    .sort((a, b) => b.documents - a.documents);
  const byType = group((r) => r.sType)
    .map(([sType, v]) => ({ sType, ...v }))
    .sort((a, b) => b.documents - a.documents);
  const byDay = group((r) => r.issueDate)
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  return {
    documents: rows.length,
    purchaseOrders: new Set(rows.map((r) => r.poNumber)).size,
    days: byDay.length,
    totalValue: r2(rows.reduce((s, r) => s + r.total, 0)),
    carriers: new Set(rows.map((r) => r.carrierSupplier).filter(Boolean)).size,
    byStatus,
    byType,
    byDay,
  };
}

export const bspStock = new Hono()
  .get("/", async (c) => {
    const rows = applyStockFilters(await buildStockRows(), c.req.query());
    return c.json({ rows, summary: stockSummary(rows) }, 200);
  })
  .get("/options", async (c) => {
    const rows = await buildStockRows();
    const uniq = (vals: (string | null)[]) =>
      [...new Set(vals.filter((v): v is string => Boolean(v && v.trim())))].sort();
    return c.json(
      {
        carriers: uniq(rows.map((r) => r.carrierSupplier)),
        customers: uniq(rows.map((r) => r.customer)),
        sTypes: uniq(rows.map((r) => r.sType)),
        gdsList: uniq(rows.map((r) => r.gdsEngine)),
        alCodes: uniq(rows.map((r) => r.al)),
        classes: uniq(rows.map((r) => r.cos)),
        statuses: uniq(rows.map((r) => r.status)),
      },
      200,
    );
  })
  .get("/pdf", async (c) => {
    const q = c.req.query();
    const rows = applyStockFilters(await buildStockRows(), q);
    const buffer = await renderBspStockPdf(rows, stockSummary(rows), {
      carrier: q.carrier ?? null,
      dateFrom: q.dateFrom ?? null,
      dateTo: q.dateTo ?? null,
    });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="IATA-BSP-Stock-Register.pdf"',
      },
    });
  })
  .get("/excel", async (c) => {
    const q = c.req.query();
    const rows = applyStockFilters(await buildStockRows(), q);
    const buffer = await renderBspStockExcel(rows, stockSummary(rows), {
      carrier: q.carrier ?? null,
      dateFrom: q.dateFrom ?? null,
      dateTo: q.dateTo ?? null,
    });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="IATA-BSP-Stock-Register.xlsx"',
      },
    });
  });
