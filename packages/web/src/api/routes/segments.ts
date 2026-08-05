import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { renderSegmentCounterPdf } from "../pdf/segment-counter-render";
import { renderSegmentCounterExcel } from "../excel/segment-counter-excel";

/** CMB-MAA = 1 segment, CMB-MAA-CMB = 2 segments (points - 1). */
export function countSegments(sector: string | null | undefined): number {
  const codes = String(sector ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((x) => /^[A-Z]{3}$/.test(x));
  return Math.max(0, codes.length - 1);
}

function formatSector(sector: string | null | undefined): string {
  const codes = String(sector ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((x) => /^[A-Z]{3}$/.test(x));
  return codes.join("-");
}

/** One ticket line posted to the segment counter. */
export type SegmentRow = {
  poId: number;
  poNumber: string;
  poStatus: string;
  issueDate: string;
  airlineSelection: string;
  alCode: string;
  invoiceNumber: string;
  documentNo: string;
  passengerName: string;
  sector: string;
  segments: number;
  bookingAgent: string;
  gds: string;
  customerName: string;
};

export type SegmentSummary = {
  tickets: number;
  purchaseOrders: number;
  totalSegments: number;
  agents: number;
  byAgent: { agent: string; tickets: number; segments: number }[];
  byAirline: { airline: string; tickets: number; segments: number }[];
};

async function buildSegmentRows(): Promise<SegmentRow[]> {
  const pos = await db.select().from(schema.purchaseOrders);
  const tickets = await db.select().from(schema.poTicketItems);

  const poById = new Map(pos.map((p) => [p.id, p]));
  const rows: SegmentRow[] = [];

  for (const t of tickets) {
    const po = poById.get(t.poId);
    if (!po) continue;
    // Only bookings posted to the segment centre by a booking desk / BK agent count.
    if (!po.postSegmentCenter) continue;
    if (!String(po.bookingAgent ?? "").trim()) continue;
    if (po.status === "Cancelled") continue;

    const sector = formatSector(t.sector);
    rows.push({
      poId: po.id,
      poNumber: po.poNumber,
      poStatus: po.status,
      issueDate: po.issueDate ?? "",
      airlineSelection: t.airline || po.airlineSelection || "",
      alCode: t.alCode || "",
      invoiceNumber: po.invoiceNumber || "",
      documentNo: t.documentNo || "",
      passengerName: t.passengerName || "",
      sector,
      segments: countSegments(sector),
      bookingAgent: po.bookingAgent ?? "",
      gds: t.gds || po.gds || "",
      customerName: po.customerName || "",
    });
  }

  rows.sort((a, b) => {
    if (a.issueDate !== b.issueDate) return a.issueDate < b.issueDate ? -1 : 1;
    if (a.poNumber !== b.poNumber) return a.poNumber < b.poNumber ? -1 : 1;
    return a.documentNo < b.documentNo ? -1 : 1;
  });

  return rows;
}

function applySegmentFilters(rows: SegmentRow[], q: Record<string, string | undefined>) {
  let result = rows;

  if (q.search) {
    const s = q.search.toLowerCase();
    result = result.filter((r) =>
      [r.poNumber, r.invoiceNumber, r.documentNo, r.passengerName, r.sector, r.alCode, r.airlineSelection, r.customerName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s))
    );
  }
  if (q.dateFrom) result = result.filter((r) => r.issueDate >= q.dateFrom!);
  if (q.dateTo) result = result.filter((r) => r.issueDate <= q.dateTo!);
  if (q.agent) result = result.filter((r) => r.bookingAgent === q.agent);
  if (q.airline) result = result.filter((r) => r.airlineSelection === q.airline);
  if (q.alCode) result = result.filter((r) => r.alCode === q.alCode);
  if (q.sector) result = result.filter((r) => r.sector.toLowerCase().includes(q.sector!.toLowerCase()));

  return result;
}

function segmentSummary(rows: SegmentRow[]): SegmentSummary {
  const group = (key: (r: SegmentRow) => string) => {
    const map = new Map<string, { tickets: number; segments: number }>();
    for (const r of rows) {
      const k = key(r) || "—";
      const cur = map.get(k) ?? { tickets: 0, segments: 0 };
      cur.tickets += 1;
      cur.segments += r.segments;
      map.set(k, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].segments - a[1].segments);
  };

  const byAgent = group((r) => r.bookingAgent).map(([agent, v]) => ({ agent, ...v }));
  const byAirline = group((r) => r.airlineSelection).map(([airline, v]) => ({ airline, ...v }));

  return {
    tickets: rows.length,
    purchaseOrders: new Set(rows.map((r) => r.poNumber)).size,
    totalSegments: rows.reduce((s, r) => s + r.segments, 0),
    agents: byAgent.length,
    byAgent,
    byAirline,
  };
}

export const segments = new Hono()
  .get("/", async (c) => {
    const all = await buildSegmentRows();
    const rows = applySegmentFilters(all, c.req.query());
    return c.json({ rows, summary: segmentSummary(rows) }, 200);
  })
  .get("/options", async (c) => {
    const rows = await buildSegmentRows();
    const uniq = (vals: (string | null)[]) =>
      [...new Set(vals.filter((v): v is string => Boolean(v && v.trim())))].sort();
    return c.json(
      {
        agents: uniq(rows.map((r) => r.bookingAgent)),
        airlines: uniq(rows.map((r) => r.airlineSelection)),
        alCodes: uniq(rows.map((r) => r.alCode)),
      },
      200
    );
  })
  .get("/pdf", async (c) => {
    const q = c.req.query();
    const rows = applySegmentFilters(await buildSegmentRows(), q);
    const buffer = await renderSegmentCounterPdf(rows, segmentSummary(rows), {
      agent: q.agent ?? null,
      dateFrom: q.dateFrom ?? null,
      dateTo: q.dateTo ?? null,
    });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Segment-Counter.pdf"`,
      },
    });
  })
  .get("/excel", async (c) => {
    const q = c.req.query();
    const rows = applySegmentFilters(await buildSegmentRows(), q);
    const buffer = await renderSegmentCounterExcel(rows, segmentSummary(rows), {
      agent: q.agent ?? null,
      dateFrom: q.dateFrom ?? null,
      dateTo: q.dateTo ?? null,
    });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Segment-Counter.xlsx"`,
      },
    });
  });
