import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Printer, FileText, CalendarRange } from "lucide-react";
import { fmtNumber, fmtDateShort } from "../../lib/format";
import { EmptyState } from "./invoices-tab";
import { MonthTabs, currentMonthKey } from "../ui/month-tabs";
import { StartingBalanceCard } from "./starting-balance-card";
import type { Customer } from "../../types/customer";

type SalesRow = {
  date: string;
  invoiceNumber: string;
  itemDescription: string;
  name: string;
  sector: string;
  total: number;
  remark: string;
};

type PaymentRow = { date: string; amount: number; account: string; ref: string };

type ReportPayload = {
  customer: { id: number; customerCode: string | null; name: string; company: string | null };
  header: {
    company: string;
    contact: string;
    phone: string;
    email: string;
    businessType: string;
    businessDetail: string;
    businessRole: string;
    bankName: string;
    bankAccountNumber: string;
    startingBalance: number;
    startingBalanceDate: string;
    periodLabel: string;
    year: number;
  };
  salesRows: SalesRow[];
  paymentRows: PaymentRow[];
  totals: {
    startingBalance: number;
    totalSales: number;
    totalPayments: number;
    netMovement: number;
    currentDue: number;
  };
};

export function CustomerReportTab({ customerId, customer }: { customerId: number; customer: Customer }) {
  // Full Year is the default view — it matches the client's "SALES REPORT 2026" sheet.
  const [fullYear, setFullYear] = useState(true);
  const [month, setMonth] = useState(currentMonthKey);

  const year = Number(month.slice(0, 4));

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    p.set("year", String(year));
    if (!fullYear) p.set("month", month.slice(5, 7));
    return `?${p.toString()}`;
  }, [year, month, fullYear]);

  const query = useQuery({
    queryKey: ["customer-report", customerId, qs],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customerId}/report${qs}`);
      if (!res.ok) throw new Error("Failed to load the customer report");
      return res.json() as Promise<ReportPayload>;
    },
  });

  const data = query.data;

  const downloadFile = async (kind: "pdf" | "excel", filename: string) => {
    const url = `/api/customers/${customerId}/report/${kind}${qs}`;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 4000);
    } catch {
      window.open(url, "_blank");
    }
  };

  const baseName = `Customer-Report-${data?.customer.customerCode ?? customerId}-${year}${
    fullYear ? "" : `-${month.slice(5, 7)}`
  }`;

  return (
    <div className="space-y-4">
      {/* Period control */}
      <div className="bg-white border border-gray-200 rounded-2xl p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFullYear(true)}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
              fullYear
                ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white border-transparent"
                : "text-gray-500 border-gray-200 hover:text-blue-600 hover:bg-gray-50"
            }`}
          >
            <CalendarRange size={13} /> Full Year {year}
          </button>
          <span className="text-[11px] text-gray-400">or pick a month</span>
          <div className="flex-1 min-w-[280px]">
            <MonthTabs
              value={month}
              onChange={(m) => {
                setMonth(m);
                setFullYear(false);
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
          <div className="text-[11px] text-gray-500">
            Period: <span className="font-semibold text-gray-700">{data?.header.periodLabel ?? "—"}</span>
            {" · "}All amounts in LKR
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => downloadFile("pdf", `${baseName}.pdf`)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-90"
            >
              <Download size={14} /> Download PDF
            </button>
            <button
              onClick={() => downloadFile("excel", `${baseName}.xlsx`)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <FileSpreadsheet size={14} /> Export to Excel
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <Printer size={14} /> Print
            </button>
          </div>
        </div>
      </div>

      <StartingBalanceCard customer={customer} />

      {query.isLoading ? (
        <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center text-sm text-gray-400">
          Loading report…
        </div>
      ) : query.isError || !data ? (
        <EmptyState icon={FileText} text="Could not load the customer report." />
      ) : (
        <>
          {/* Report header block */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div>
                <div className="text-[10px] font-semibold tracking-widest text-gray-400">
                  AERONAUT TRAVELS
                </div>
                <h3 className="text-xl font-bold text-gray-900 mt-0.5">
                  SALES REPORT {data.header.year}
                </h3>
                <dl className="mt-3 grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-xs">
                  <Field label="Company" value={data.header.company || data.customer.name} />
                  <Field label="Contact" value={data.header.contact} />
                  <Field label="Phone" value={data.header.phone} />
                  <Field label="Email" value={data.header.email} />
                </dl>
              </div>

              <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1 text-xs">
                <Field label="Business" value={data.header.businessDetail || data.header.businessType} />
                <Field label="Business Type" value={data.header.businessType} />
                <Field label="Business Owner" value={data.header.businessRole} />
                <Field label="Bank" value={data.header.bankName} />
                <Field label="Account Number" value={data.header.bankAccountNumber} />
              </dl>

              <div className="rounded-xl border border-gray-200 bg-gray-50 px-5 py-4 min-w-[190px]">
                <div className="text-[10px] font-semibold tracking-wider text-gray-400">
                  STARTING BALANCE
                </div>
                <div className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">
                  {fmtNumber(data.header.startingBalance)}
                </div>
                <div className="text-[10px] text-gray-500 mt-1">
                  LKR
                  {data.header.startingBalanceDate
                    ? ` · as at ${fmtDateShort(data.header.startingBalanceDate)}`
                    : ""}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[1.7fr_1fr] gap-4 items-start">
            {/* Sales table */}
            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 text-[11px] font-semibold tracking-wider text-gray-500">
                SALES — INVOICED ITEMS ({data.salesRows.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
                      <th className="font-medium px-4 py-2.5">Date</th>
                      <th className="font-medium px-4 py-2.5">Invoice Num</th>
                      <th className="font-medium px-4 py-2.5">Item Description</th>
                      <th className="font-medium px-4 py-2.5">Name</th>
                      <th className="font-medium px-4 py-2.5">Sector / Details</th>
                      <th className="font-medium px-4 py-2.5 text-right">Total (LKR)</th>
                      <th className="font-medium px-4 py-2.5">Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.salesRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-sm text-gray-400">
                          No invoiced items in this period.
                        </td>
                      </tr>
                    ) : (
                      data.salesRows.map((r, i) => (
                        <tr key={i} className="border-b border-gray-50 last:border-0">
                          <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">
                            {fmtDateShort(r.date)}
                          </td>
                          <td className="px-4 py-2.5 text-xs font-medium text-gray-700 whitespace-nowrap">
                            {r.invoiceNumber}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-gray-700">{r.itemDescription}</td>
                          <td className="px-4 py-2.5 text-xs text-gray-700">{r.name}</td>
                          <td className="px-4 py-2.5 text-xs text-gray-500">{r.sector}</td>
                          <td className="px-4 py-2.5 text-xs text-right tabular-nums font-medium text-gray-900">
                            {fmtNumber(r.total)}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-gray-400">{r.remark}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-gray-900">
                      <td colSpan={5} className="px-4 py-3 text-xs font-bold text-gray-900">
                        TOTAL:
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-bold tabular-nums text-gray-900">
                        {fmtNumber(data.totals.totalSales)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Payments table */}
            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 text-[11px] font-semibold tracking-wider text-gray-500">
                PAYMENT ({data.paymentRows.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
                      <th className="font-medium px-4 py-2.5">Date</th>
                      <th className="font-medium px-4 py-2.5 text-right">Amount (LKR)</th>
                      <th className="font-medium px-4 py-2.5">A/c</th>
                      <th className="font-medium px-4 py-2.5">Ref</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.paymentRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">
                          No payments received in this period.
                        </td>
                      </tr>
                    ) : (
                      data.paymentRows.map((r, i) => (
                        <tr key={i} className="border-b border-gray-50 last:border-0">
                          <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">
                            {fmtDateShort(r.date)}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-right tabular-nums font-medium text-gray-900">
                            {fmtNumber(r.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-gray-700">{r.account}</td>
                          <td className="px-4 py-2.5 text-xs text-gray-500">{r.ref}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-gray-900">
                      <td className="px-4 py-3 text-xs font-bold text-gray-900">TOTAL:</td>
                      <td className="px-4 py-3 text-sm text-right font-bold tabular-nums text-gray-900">
                        {fmtNumber(data.totals.totalPayments)}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Closing position */}
              <div className="border-t border-gray-100 px-5 py-4 space-y-2">
                <Line label="Starting Balance" value={data.totals.startingBalance} />
                <Line label="Total Sales" value={data.totals.totalSales} />
                <Line label="Payment" value={data.totals.totalPayments} />
                <div className="flex items-center justify-between border-t-2 border-gray-900 pt-2.5">
                  <span className="text-xs font-bold text-gray-900">CURRENT DUE (LKR)</span>
                  <span className="text-lg font-bold tabular-nums text-gray-900">
                    {fmtNumber(data.totals.currentDue)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-[10px] font-semibold tracking-wider text-gray-400 uppercase pt-0.5">
        {label}
      </dt>
      <dd className="text-gray-800">{value || "—"}</dd>
    </>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{label}</span>
      <span className="text-xs font-semibold tabular-nums text-gray-800">{fmtNumber(value)}</span>
    </div>
  );
}
