import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MonthTabs, monthParams, useMonthFilter } from "../ui/month-tabs";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  FileSpreadsheet,
  FileText,
  Printer,
  Scale,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { fmtDateShort, fmtMoney, fmtNumber } from "../../lib/format";
import { GradientButton } from "../ui/info-card";
import { DateSortToggle, sortByDate, type DateSortDir } from "../ui/date-sort-toggle";
import { InvoiceLink, PoLink, ReceiptLink } from "./record-links";

export type AccountLedgerRow = {
  invoiceId?: number | null;
  invoiceNumber?: string | null;
  poId?: number | null;
  poNumber?: string | null;
  receiptId?: number | null;
  receiptNumber?: string | null;
  paymentNumber?: string | null;
  date: string;
  reference: string;
  description: string;
  type: "Invoice" | "Payment" | "Receipt";
  customer: string;
  paymentStatus: string;
  debit: number;
  credit: number;
  balance: number;
};

type AccountSummary = {
  entries: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  openingBalance: number;
};

const emptyFilters = {
  dateFrom: "",
  dateTo: "",
  customer: "",
  type: "",
  paymentStatus: "",
  search: "",
};

function typeBadge(type: string) {
  switch (type) {
    case "Invoice":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Payment":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    default:
      return "bg-violet-50 text-violet-700 border-violet-200";
  }
}

export function AccountLedgerTab() {
  const [draft, setDraft] = useState(emptyFilters);
  const [dateSort, setDateSort] = useState<DateSortDir>("desc");
  const [applied, setApplied] = useState(emptyFilters);
  const monthFilter = useMonthFilter();

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(applied).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    // The month tab narrows the range the API already understands, so summaries
    // and exports stay in step with the month on screen.
    const range = monthParams(monthFilter.month, applied.dateFrom, applied.dateTo);
    params.set("dateFrom", range.dateFrom);
    params.set("dateTo", range.dateTo);
    return params.toString();
  }, [applied, monthFilter.month]);

  const accountQuery = useQuery({
    queryKey: ["account-ledger", queryString],
    queryFn: async () => {
      const res = await fetch(`/api/ledger/account${queryString ? `?${queryString}` : ""}`);
      return res.json() as Promise<{ rows: AccountLedgerRow[]; summary: AccountSummary }>;
    },
  });

  const optionsQuery = useQuery({
    queryKey: ["account-ledger-options"],
    queryFn: async () => {
      const res = await fetch("/api/ledger/account/options");
      return res.json() as Promise<{ customers: string[]; types: string[]; paymentStatuses: string[] }>;
    },
  });

  const rawRows = accountQuery.data?.rows ?? [];
  // The running balance is computed chronologically server-side, so sorting only
  // changes the display order of already-settled balances.
  const rows = useMemo(() => sortByDate(rawRows, (r) => r.date, dateSort), [rawRows, dateSort]);
  const summary =
    accountQuery.data?.summary ??
    ({ entries: 0, totalDebit: 0, totalCredit: 0, closingBalance: 0, openingBalance: 0 } as AccountSummary);

  const savePdf = () => window.open(`/api/ledger/account/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
  const exportExcel = () => {
    const a = document.createElement("a");
    a.href = `/api/ledger/account/excel${queryString ? `?${queryString}` : ""}`;
    a.click();
  };
  const printLedger = () => {
    const win = window.open(`/api/ledger/account/pdf${queryString ? `?${queryString}` : ""}`, "_blank");
    if (win) {
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          /* the PDF viewer handles printing */
        }
      }, 1600);
    }
  };

  return (
    <>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
            <Scale size={17} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-gray-900 leading-tight">Account Ledger</h1>
            <p className="text-[11px] text-gray-400">
              Running account of invoices (debit) and payments (credit) with a carried-forward balance.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={savePdf}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-red-600 text-xs font-medium px-3 py-2 rounded-xl"
          >
            <FileText size={13} /> PDF
          </button>
          <button
            onClick={exportExcel}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-emerald-600 text-xs font-medium px-3 py-2 rounded-xl"
          >
            <FileSpreadsheet size={13} /> Excel
          </button>
          <button
            onClick={printLedger}
            className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs font-medium px-3 py-2 rounded-xl"
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      <div className="p-8 space-y-5">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        <div className="grid grid-cols-4 gap-4">
          <StatCard icon={ArrowUpCircle} label="Total Debit (Invoiced)" value={fmtMoney(summary.totalDebit)} />
          <StatCard
            icon={ArrowDownCircle}
            label="Total Credit (Received)"
            value={fmtMoney(summary.totalCredit)}
            accent="text-emerald-600"
          />
          <StatCard
            icon={Wallet}
            label="Closing Balance"
            value={fmtMoney(summary.closingBalance)}
            accent={summary.closingBalance > 0 ? "text-red-600" : "text-gray-900"}
          />
          <StatCard icon={Scale} label="Ledger Entries" value={String(summary.entries)} accent="text-blue-600" />
        </div>

        {/* Filters */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-6 gap-3">
            <Field label="From">
              <input
                type="date"
                value={draft.dateFrom}
                onChange={(e) => setDraft({ ...draft, dateFrom: e.target.value })}
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
            <Field label="To">
              <input
                type="date"
                value={draft.dateTo}
                onChange={(e) => setDraft({ ...draft, dateTo: e.target.value })}
                className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs"
              />
            </Field>
            <SelectField
              label="Customer"
              value={draft.customer}
              onChange={(v) => setDraft({ ...draft, customer: v })}
              options={optionsQuery.data?.customers ?? []}
              allLabel="All customers"
            />
            <SelectField
              label="Type"
              value={draft.type}
              onChange={(v) => setDraft({ ...draft, type: v })}
              options={optionsQuery.data?.types ?? []}
              allLabel="All types"
            />
            <SelectField
              label="Payment Status"
              value={draft.paymentStatus}
              onChange={(v) => setDraft({ ...draft, paymentStatus: v })}
              options={optionsQuery.data?.paymentStatuses ?? []}
              allLabel="All"
            />
            <Field label="Search">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={draft.search}
                  onChange={(e) => setDraft({ ...draft, search: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && setApplied(draft)}
                  placeholder="Reference, customer..."
                  className="w-full border border-gray-200 rounded-lg pl-7 pr-2 py-2 text-xs"
                />
              </div>
            </Field>
          </div>
          <div className="flex items-center gap-2">
            <GradientButton onClick={() => setApplied(draft)} className="flex items-center gap-1.5">
              <Search size={14} /> Apply Filters
            </GradientButton>
            <button
              onClick={() => {
                setDraft(emptyFilters);
                setApplied(emptyFilters);
              }}
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-4 py-2.5 rounded-xl"
            >
              <X size={14} /> Clear
            </button>
          </div>
        </div>

        {/* Running account table */}
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-xs">
              <thead>
                <tr className="bg-gray-900">
                  <th className="px-4 py-2.5 text-left text-[10px] font-semibold text-white uppercase tracking-wide whitespace-nowrap">
                    Date
                    <DateSortToggle dir={dateSort} onChange={setDateSort} />
                  </th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-semibold text-white uppercase tracking-wide">Reference</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-semibold text-white uppercase tracking-wide">PO Number</th>
                  <th className="px-4 py-2.5 text-left text-[10px] font-semibold text-white uppercase tracking-wide">Description</th>
                  <th className="px-4 py-2.5 text-right text-[10px] font-semibold text-white uppercase tracking-wide">Debit</th>
                  <th className="px-4 py-2.5 text-right text-[10px] font-semibold text-white uppercase tracking-wide">Credit</th>
                  <th className="px-4 py-2.5 text-right text-[10px] font-semibold text-white uppercase tracking-wide">Balance</th>
                </tr>
              </thead>
              <tbody>
                {accountQuery.isLoading ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-sm text-gray-400">
                      Loading...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-sm text-gray-400">
                      No account movements match these filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => (
                    <tr key={`${row.reference}-${idx}`} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{fmtDateShort(row.date) || "-"}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {/* Receipt Number is the primary drill-down on money-in rows. */}
                        {row.receiptId ? (
                          <ReceiptLink
                            receiptId={row.receiptId}
                            receiptNumber={row.receiptNumber ?? row.reference}
                            paymentNumber={row.paymentNumber}
                          />
                        ) : row.invoiceId && row.reference === row.invoiceNumber ? (
                          <InvoiceLink invoiceId={row.invoiceId} invoiceNumber={row.reference} />
                        ) : (
                          <span className="font-medium text-gray-900">{row.reference}</span>
                        )}
                        <span
                          className={`ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded-full border ${typeBadge(row.type)}`}
                        >
                          {row.type}
                        </span>
                        {/* Receipt rows carry the paying customer under the receipt number. */}
                        {row.receiptId ? (
                          <div className="mt-0.5 space-y-0.5">
                            {row.customer && (
                              <div className="text-[11px] font-medium text-gray-700">{row.customer}</div>
                            )}
                            {row.paymentNumber && (
                              <div className="text-[10px] text-gray-400">{row.paymentNumber}</div>
                            )}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <PoLink poId={row.poId} poNumber={row.poNumber} />
                        {row.invoiceNumber && row.reference !== row.invoiceNumber && (
                          <span className="ml-2 text-[10px] text-gray-400">
                            vs <InvoiceLink invoiceId={row.invoiceId} invoiceNumber={row.invoiceNumber} className="text-[10px]" />
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-gray-600 min-w-[280px]">{row.description}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-gray-900 whitespace-nowrap">
                        {row.debit ? fmtNumber(row.debit) : "-"}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-600 whitespace-nowrap">
                        {row.credit ? fmtNumber(row.credit) : "-"}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-gray-900 whitespace-nowrap">
                        {fmtNumber(row.balance)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-900">
                    <td colSpan={4} className="px-4 py-3 text-[11px] font-semibold text-gray-900 uppercase tracking-wide">
                      Total — {summary.entries} entries
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">
                      {fmtNumber(summary.totalDebit)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-600">
                      {fmtNumber(summary.totalCredit)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right tabular-nums font-bold ${
                        summary.closingBalance > 0 ? "text-red-600" : "text-gray-900"
                      }`}
                    >
                      {fmtNumber(summary.closingBalance)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Summary bar */}
        <div className="rounded-2xl bg-gray-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="text-[11px] uppercase tracking-widest text-gray-400">Closing Account Position</div>
          <div className="flex items-center gap-8">
            <SummaryPill label="Debit" value={fmtMoney(summary.totalDebit)} />
            <SummaryPill label="Credit" value={fmtMoney(summary.totalCredit)} tone="text-emerald-400" />
            <SummaryPill
              label="Balance Due"
              value={fmtMoney(summary.closingBalance)}
              tone={summary.closingBalance > 0 ? "text-red-400" : "text-white"}
            />
          </div>
        </div>
      </div>
    </>
  );
}

function SummaryPill({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-wider text-gray-400">{label}</div>
      <div className={`text-sm font-semibold tabular-nums ${tone ?? "text-white"}`}>{value}</div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: any;
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <div className="flex items-center gap-2 text-gray-400 mb-2.5">
        <Icon size={14} />
        <span className="text-[11px] font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className={`text-xl font-semibold tabular-nums ${accent ?? "text-gray-900"}`}>{value}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[10px] font-medium text-gray-500 uppercase tracking-wide mb-1.5">{label}</label>
      {children}
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allLabel: string;
}) {
  return (
    <Field label={label}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs bg-white"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </Field>
  );
}
