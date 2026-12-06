import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MonthTabs, monthParams, useMonthFilter } from "../components/ui/month-tabs";
import { Layout, PageHeader } from "../components/layout";
import { Field, TextInput, NumberInput, SelectInput, DateInput } from "../components/po/po-fields";
import { fmtDateShort, fmtMoney, fmtNumber, todayIso } from "../lib/format";
import { BulkCustomerPaymentModal } from "../components/cashbook/bulk-customer-payment-modal";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Paperclip,
  Printer,
  Receipt as ReceiptIcon,
  RotateCcw,
  Search,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ types */

type JournalRow = {
  id: string;
  entryId: number | null;
  source: string;
  date: string;
  documentNumber: string;
  direction: "in" | "out";
  transactionType: string;
  linkedModule: string;
  linkedRecordNumber: string | null;
  counterparty: string;
  reference: string | null;
  category: string;
  paymentMethod: string;
  account: string;
  cashIn: number;
  cashOut: number;
  runningBalance: number;
  user: string;
  status: string;
  remarks: string | null;
  attachmentName: string | null;
  invoiceNumber?: string | null;
  poNumber?: string | null;
};

type Summary = {
  openingBalance: number;
  totalInflow: number;
  totalOutflow: number;
  netMovement: number;
  closingBalance: number;
  entries: number;
};

type LinkOption = {
  id: number;
  number: string;
  label: string;
  counterpartyName: string;
  counterpartyType: string;
  counterpartyId?: number | null;
  amount: number;
  date: string;
  reference: string | null;
};

const TABS = [
  { key: "journal", label: "Cashbook Journal", icon: BookOpenText },
  { key: "receipts", label: "Receipt Register", icon: ReceiptIcon },
  { key: "vouchers", label: "Payment Voucher Register", icon: FileText },
  { key: "credit", label: "Customer Credit Ledger", icon: Users },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const REPORTS = [
  { kind: "daily-cash-flow", label: "Daily Cash Flow Report" },
  { kind: "cashbook", label: "Cashbook Report" },
  { kind: "receipt", label: "Receipt Report" },
  { kind: "voucher", label: "Payment Voucher Report" },
  { kind: "credit", label: "Customer Credit Report" },
  { kind: "bank-reconciliation", label: "Bank Reconciliation Report" },
];

const emptyForm = {
  direction: "in" as "in" | "out",
  date: todayIso(),
  referenceCode: "",
  linkedModule: "Manual Entry",
  linkedRecordId: null as number | null,
  linkedRecordNumber: "",
  counterpartyType: "Customer",
  counterpartyId: null as number | null,
  counterpartyName: "",
  amount: "" as string,
  paymentMethod: "Cash",
  account: "Cash In Hand",
  category: "Ticket Sales",
  remarks: "",
  attachmentName: "" as string,
  attachmentData: "" as string,
};

type FormState = typeof emptyForm;

/* ------------------------------------------------------------- utilities */

function badge(status: string) {
  if (status === "Void") return "bg-red-50 text-red-700 border-red-200";
  if (status === "Open Credit") return "bg-blue-50 text-blue-700 border-blue-200";
  if (status === "Partially Used") return "bg-amber-50 text-amber-700 border-amber-200";
  if (status === "Fully Used") return "bg-gray-100 text-gray-600 border-gray-200";
  return "bg-emerald-50 text-emerald-700 border-emerald-200";
}

function StatCard({
  label,
  value,
  tone = "default",
  icon: Icon,
}: {
  label: string;
  value: string;
  tone?: "default" | "in" | "out" | "accent";
  icon?: any;
}) {
  const toneClass =
    tone === "in"
      ? "text-emerald-600"
      : tone === "out"
        ? "text-red-600"
        : tone === "accent"
          ? "text-blue-700"
          : "text-gray-900";
  return (
    <div className="flex-1 bg-white border border-gray-200 rounded-2xl px-4 py-3">
      <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.09em] text-gray-400">
        {Icon && <Icon size={12} />}
        {label}
      </div>
      <div className={`mt-1.5 text-[17px] font-semibold tabular-nums ${toneClass}`}>{value}</div>
    </div>
  );
}

function Th({
  children,
  align = "left",
  sortKey,
  sort,
  onSort,
}: {
  children: React.ReactNode;
  align?: "left" | "right";
  sortKey?: string;
  sort?: { by: string; dir: string };
  onSort?: (k: string) => void;
}) {
  const active = sortKey && sort?.by === sortKey;
  return (
    <th
      onClick={() => sortKey && onSort?.(sortKey)}
      className={`px-3 py-2.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-300 whitespace-nowrap ${
        align === "right" ? "text-right" : "text-left"
      } ${sortKey ? "cursor-pointer select-none hover:text-white" : ""} ${active ? "text-white" : ""}`}
    >
      {children}
      {active ? (sort!.dir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );
}

/* ------------------------------------------------------------------ page */

export default function CashFlowPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>("journal");
  const [form, setForm] = useState<FormState>({ ...emptyForm });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastSavedId, setLastSavedId] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ by: "date", dir: "asc" });
  const [filters, setFilters] = useState({
    search: "",
    dateFrom: "",
    dateTo: "",
    direction: "",
    category: "",
    paymentMethod: "",
    linkedModule: "",
    account: "",
    status: "",
  });
  const monthFilter = useMonthFilter();
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v));
    // The month tab narrows the date range the API already understands, so the
    // journal, registers, opening/closing balances and exports all follow it.
    const range = monthParams(monthFilter.month, filters.dateFrom, filters.dateTo);
    p.set("dateFrom", range.dateFrom);
    p.set("dateTo", range.dateTo);
    return p.toString();
  }, [filters, monthFilter.month]);

  const journalQs = useMemo(() => {
    const p = new URLSearchParams(queryString);
    p.set("page", String(page));
    p.set("pageSize", "25");
    p.set("sortBy", sort.by);
    p.set("sortDir", sort.dir);
    return p.toString();
  }, [queryString, page, sort]);

  /* ------------------------------------------------------------ queries */

  const optionsQuery = useQuery({
    queryKey: ["cashbook-options"],
    queryFn: async () =>
      (await fetch("/api/cashbook/options")).json() as Promise<{
        paymentMethods: string[];
        categories: string[];
        linkModules: string[];
        accounts: string[];
        statuses: string[];
      }>,
  });

  const journalQuery = useQuery({
    queryKey: ["cashbook-journal", journalQs],
    queryFn: async () =>
      (await fetch(`/api/cashbook/journal?${journalQs}`)).json() as Promise<{
        rows: JournalRow[];
        summary: Summary;
        page: number;
        pageSize: number;
        totalPages: number;
        totalRows: number;
      }>,
  });

  const receiptRegQuery = useQuery({
    queryKey: ["cashbook-receipt-register", queryString],
    queryFn: async () =>
      (await fetch(`/api/cashbook/receipt-register?${queryString}`)).json() as Promise<{
        rows: any[];
        summary: { count: number; total: number };
      }>,
  });

  const voucherRegQuery = useQuery({
    queryKey: ["cashbook-voucher-register", queryString],
    queryFn: async () =>
      (await fetch(`/api/cashbook/voucher-register?${queryString}`)).json() as Promise<{
        rows: any[];
        summary: { count: number; total: number };
      }>,
  });

  const creditQuery = useQuery({
    queryKey: ["cashbook-credit-ledger", queryString],
    queryFn: async () =>
      (await fetch(`/api/cashbook/credit-ledger?${queryString}`)).json() as Promise<{
        rows: any[];
        summary: { count: number; created: number; used: number; remaining: number };
      }>,
  });

  const nextNumberQuery = useQuery({
    queryKey: ["cashbook-next-number", form.direction, form.date],
    queryFn: async () =>
      (
        await fetch(`/api/cashbook/next-number?direction=${form.direction}&date=${form.date}`)
      ).json() as Promise<{ documentNumber: string }>,
  });

  const linksQuery = useQuery({
    queryKey: ["cashbook-links", form.linkedModule],
    enabled: form.linkedModule !== "Manual Entry",
    queryFn: async () =>
      (
        await fetch(`/api/cashbook/links?module=${encodeURIComponent(form.linkedModule)}`)
      ).json() as Promise<{ links: LinkOption[] }>,
  });

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["cashbook-journal"] });
    qc.invalidateQueries({ queryKey: ["cashbook-receipt-register"] });
    qc.invalidateQueries({ queryKey: ["cashbook-voucher-register"] });
    qc.invalidateQueries({ queryKey: ["cashbook-credit-ledger"] });
    qc.invalidateQueries({ queryKey: ["cashbook-next-number"] });
    qc.invalidateQueries({ queryKey: ["cashbook-options"] });
  };

  /* ---------------------------------------------------------- mutations */

  const saveEntry = useMutation({
    mutationFn: async (payload: { allowDuplicate?: boolean }) => {
      const body = {
        ...form,
        amount: Number(form.amount) || 0,
        user: "Admin User",
        allowDuplicate: payload.allowDuplicate ?? false,
      };
      const res = await fetch(editingId ? `/api/cashbook/${editingId}` : "/api/cashbook", {
        method: editingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw Object.assign(new Error(data.error || "Save failed"), { status: res.status });
      return data as { entry: { id: number; documentNumber: string; direction: string } };
    },
    onSuccess: (data) => {
      setError(null);
      setLastSavedId(data.entry.id);
      setNotice(
        `${data.entry.direction === "out" ? "Payment voucher" : "Receipt"} ${data.entry.documentNumber} issued.`,
      );
      const keepDirection = form.direction;
      setForm({ ...emptyForm, direction: keepDirection, date: form.date });
      setEditingId(null);
      refreshAll();
    },
    onError: (e: any) => {
      setNotice(null);
      setError(e.message);
    },
  });

  const deleteEntry = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/cashbook/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      return res.json();
    },
    onSuccess: () => {
      setNotice("Transaction deleted.");
      refreshAll();
    },
  });

  const resetData = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/cashbook/reset", { method: "POST" });
      if (!res.ok) throw new Error("Reset failed");
      return res.json() as Promise<{ removed: number }>;
    },
    onSuccess: (d) => {
      setNotice(`Cashbook reset — ${d.removed} manual entries removed.`);
      setLastSavedId(null);
      refreshAll();
    },
  });

  /* ------------------------------------------------------------ effects */

  useEffect(() => {
    setPage(1);
  }, [queryString, sort]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  /* ------------------------------------------------------------ helpers */

  const summary = journalQuery.data?.summary ?? {
    openingBalance: 0,
    totalInflow: 0,
    totalOutflow: 0,
    netMovement: 0,
    closingBalance: 0,
    entries: 0,
  };
  const rows = journalQuery.data?.rows ?? [];
  const totalPages = journalQuery.data?.totalPages ?? 1;
  const options = optionsQuery.data;
  const links = linksQuery.data?.links ?? [];

  const applyLink = (id: string) => {
    if (!id) {
      setForm((f) => ({ ...f, linkedRecordId: null, linkedRecordNumber: "" }));
      return;
    }
    const link = links.find((l) => String(l.id) === id);
    if (!link) return;
    setForm((f) => ({
      ...f,
      linkedRecordId: link.id,
      linkedRecordNumber: link.number,
      counterpartyName: link.counterpartyName || f.counterpartyName,
      counterpartyType: link.counterpartyType || f.counterpartyType,
      counterpartyId: link.counterpartyId ?? null,
      referenceCode: f.referenceCode || link.reference || "",
      amount: f.amount || (link.amount ? String(link.amount) : ""),
      date: link.date || f.date,
    }));
  };

  const onAttach = async (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () =>
      setForm((f) => ({ ...f, attachmentName: file.name, attachmentData: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const openPdf = (id: number | null, print = false) => {
    if (!id) {
      setError("Save the transaction first — no document to open yet.");
      return;
    }
    const win = window.open(`/api/cashbook/entries/${id}/pdf`, "_blank");
    if (print && win) {
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          /* the pdf viewer handles it */
        }
      }, 1400);
    }
  };

  const viewLatestReceipt = async () => {
    const res = await fetch("/api/cashbook/latest-receipt");
    const data = (await res.json()) as { receipt: JournalRow | null };
    if (!data.receipt) {
      setError("No receipts recorded yet.");
      return;
    }
    if (data.receipt.entryId) openPdf(data.receipt.entryId);
    else {
      setNotice(
        `Latest receipt ${data.receipt.documentNumber} — ${data.receipt.counterparty} · ${fmtMoney(data.receipt.cashIn)} (auto-generated from ${data.receipt.linkedModule}).`,
      );
      setTab("receipts");
    }
  };

  const loadForEdit = (row: JournalRow) => {
    if (!row.entryId) {
      setError("Auto-generated entries are edited from their source module.");
      return;
    }
    setEditingId(row.entryId);
    setError(null);
    setForm({
      direction: row.direction,
      date: row.date,
      referenceCode: row.reference ?? "",
      linkedModule: row.linkedModule,
      linkedRecordId: null,
      linkedRecordNumber: row.linkedRecordNumber ?? "",
      counterpartyType: row.direction === "out" ? "Supplier" : "Customer",
      counterpartyId: null,
      counterpartyName: row.counterparty === "-" ? "" : row.counterparty,
      amount: String(row.direction === "out" ? row.cashOut : row.cashIn),
      paymentMethod: row.paymentMethod,
      account: row.account,
      category: row.category,
      remarks: row.remarks ?? "",
      attachmentName: row.attachmentName ?? "",
      attachmentData: "",
    });
    setLastSavedId(row.entryId);
  };

  const exportUrl = (kind: string, ext: "pdf" | "excel") =>
    `/api/cashbook/reports/${kind}/${ext}${queryString ? `?${queryString}` : ""}`;

  /** Consolidated statement — every cashbook section in one file. */
  const statementUrl = (ext: "pdf" | "excel") =>
    `/api/cashbook/statement/${ext}${queryString ? `?${queryString}` : ""}`;

  /** The preview runs inside an iframe, so build the link element instead of window.open. */
  const openInNewTab = (url: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const downloadFile = async (url: string, filename: string) => {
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
      openInNewTab(url);
    }
  };

  const isOut = form.direction === "out";

  /* --------------------------------------------------------------- view */

  return (
    <Layout>
      <PageHeader
        title="Daily Cash Flow & Cash Register"
        subtitle="Cashbook journal, receipts, payment vouchers and customer credit — all in LKR"
        actions={
          <>
            <button
              onClick={() => setBulkOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <Users size={14} /> Bulk Customer Payment
            </button>
            <button
              onClick={viewLatestReceipt}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <Eye size={14} /> View Latest Receipt
            </button>
            <button
              onClick={() => openInNewTab(statementUrl("pdf"))}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-95"
            >
              <FileText size={14} /> Full Statement PDF
            </button>
            <button
              onClick={() => downloadFile(statementUrl("excel"), "Full-Cashbook-Statement.xlsx")}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <FileSpreadsheet size={14} /> Full Statement Excel
            </button>
            <button
              onClick={() => setReportOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <Download size={14} /> Export Report
            </button>
            <button
              onClick={() => {
                if (confirm("Reset the cashbook? All manual transactions will be permanently removed. Invoices, purchase orders and receipts stay untouched."))
                  resetData.mutate();
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
            >
              <RotateCcw size={14} /> Reset Data
            </button>
          </>
        }
      />

      <div className="p-6 space-y-4">
        <MonthTabs value={monthFilter.month} onChange={monthFilter.setMonth} />

        {/* Balance strip */}
        <div className="flex gap-3">
          <StatCard label="Opening Balance" value={fmtMoney(summary.openingBalance)} />
          <StatCard label="Total Inflow" value={fmtMoney(summary.totalInflow)} tone="in" icon={ArrowDownCircle} />
          <StatCard label="Total Outflow" value={fmtMoney(summary.totalOutflow)} tone="out" icon={ArrowUpCircle} />
          <StatCard label="Net Movement" value={fmtMoney(summary.netMovement)} tone="accent" />
          <StatCard label="Closing Balance" value={fmtMoney(summary.closingBalance)} tone="accent" icon={Wallet} />
        </div>

        {(error || notice) && (
          <div
            className={`flex items-start justify-between gap-3 px-4 py-2.5 rounded-xl text-xs border ${
              error
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-emerald-50 border-emerald-200 text-emerald-700"
            }`}
          >
            <span>{error || notice}</span>
            <div className="flex items-center gap-3">
              {error && error.includes("already exists") && (
                <button
                  onClick={() => saveEntry.mutate({ allowDuplicate: true })}
                  className="font-semibold underline"
                >
                  Save anyway
                </button>
              )}
              <button onClick={() => (error ? setError(null) : setNotice(null))}>
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <div className="flex gap-4 items-start">
          {/* ------------------------------------------------ left: form */}
          <div className="w-[340px] shrink-0 bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-900">
                {editingId ? "Edit Cashbook Transaction" : "New Cashbook Transaction"}
              </h2>
              {editingId && (
                <button
                  onClick={() => {
                    setEditingId(null);
                    setForm({ ...emptyForm });
                  }}
                  className="text-[11px] text-gray-400 hover:text-gray-700"
                >
                  Cancel edit
                </button>
              )}
            </div>

            {/* direction toggle */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { v: "in", label: "Cash Inflow (+)", icon: ArrowDownCircle },
                  { v: "out", label: "Cash Outflow (-)", icon: ArrowUpCircle },
                ] as const
              ).map((opt) => {
                const active = form.direction === opt.v;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.v}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        direction: opt.v,
                        counterpartyType: opt.v === "out" ? "Supplier" : "Customer",
                        category: opt.v === "out" ? "Supplier Payment" : "Ticket Sales",
                      }))
                    }
                    className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                      active
                        ? opt.v === "in"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                          : "bg-red-50 border-red-200 text-red-700"
                        : "bg-white border-gray-200 text-gray-500 hover:bg-gray-50"
                    }`}
                  >
                    <Icon size={13} /> {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Date">
                <DateInput value={form.date} onChange={(v) => set("date", v)} />
              </Field>
              <Field label={isOut ? "Voucher No." : "Receipt No."} hint={<span className="text-[9px] text-gray-300">auto</span>}>
                <TextInput
                  value={editingId ? "—" : (nextNumberQuery.data?.documentNumber ?? "…")}
                  onChange={() => {}}
                  disabled
                  mono
                />
              </Field>
            </div>

            <Field label="Reference Code / Bank Reference">
              <TextInput
                value={form.referenceCode}
                onChange={(v) => set("referenceCode", v)}
                placeholder="Cheque no, slip no, txn id"
              />
            </Field>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Linked Module">
                <SelectInput
                  value={form.linkedModule}
                  onChange={(v) =>
                    setForm((f) => ({ ...f, linkedModule: v, linkedRecordId: null, linkedRecordNumber: "" }))
                  }
                  options={options?.linkModules ?? ["Manual Entry"]}
                />
              </Field>
              <Field label="Link Transaction">
                <SelectInput
                  value={form.linkedRecordId ? String(form.linkedRecordId) : ""}
                  onChange={applyLink}
                  placeholder={form.linkedModule === "Manual Entry" ? "Not applicable" : "Select record"}
                  options={links.map((l) => ({ value: String(l.id), label: l.label }))}
                />
              </Field>
            </div>

            <Field label={isOut ? "Counterparty / Supplier Name" : "Counterparty / Customer Name"}>
              <TextInput
                value={form.counterpartyName}
                onChange={(v) => set("counterpartyName", v)}
                placeholder={isOut ? "Supplier or payee" : "Customer or payer"}
              />
            </Field>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Amount (LKR)">
                <NumberInput value={form.amount} onChange={(v) => set("amount", v)} />
              </Field>
              <Field label="Payment Method">
                <SelectInput
                  value={form.paymentMethod}
                  onChange={(v) => set("paymentMethod", v)}
                  options={options?.paymentMethods ?? ["Cash"]}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Bank / Cash Account">
                <SelectInput
                  value={form.account}
                  onChange={(v) => set("account", v)}
                  options={options?.accounts ?? ["Cash In Hand"]}
                />
              </Field>
              <Field label="Category">
                <SelectInput
                  value={form.category}
                  onChange={(v) => set("category", v)}
                  options={options?.categories ?? ["Other"]}
                />
              </Field>
            </div>

            <Field label="Remarks / Purpose">
              <textarea
                value={form.remarks}
                onChange={(e) => set("remarks", e.target.value)}
                rows={2}
                placeholder="What is this money for?"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </Field>

            <Field label="Attachment Upload">
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => onAttach(e.target.files?.[0] ?? null)}
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                >
                  <Paperclip size={13} /> Choose file
                </button>
                <span className="text-[11px] text-gray-400 truncate flex-1">
                  {form.attachmentName || "No file selected"}
                </span>
                {form.attachmentName && (
                  <button
                    onClick={() => setForm((f) => ({ ...f, attachmentName: "", attachmentData: "" }))}
                    className="text-gray-300 hover:text-red-600"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </Field>

            <button
              disabled={saveEntry.isPending}
              onClick={() => saveEntry.mutate({})}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-60 ${
                isOut
                  ? "bg-gradient-to-r from-rose-600 to-red-600"
                  : "bg-gradient-to-r from-blue-600 to-violet-600"
              }`}
            >
              {isOut ? <ArrowUpCircle size={14} /> : <ArrowDownCircle size={14} />}
              {editingId
                ? "Update Transaction"
                : isOut
                  ? "Save Cash Outflow & Issue Payment Voucher"
                  : "Save Cash Inflow & Issue Receipt"}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => openPdf(lastSavedId)}
                className="flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
              >
                <Eye size={13} /> {isOut ? "View Voucher" : "View Receipt"}
              </button>
              <button
                onClick={() => openPdf(lastSavedId, true)}
                className="flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
              >
                <Printer size={13} /> {isOut ? "Print Voucher" : "Print Receipt"}
              </button>
            </div>
            <a
              href={lastSavedId ? `/api/cashbook/entries/${lastSavedId}/pdf` : undefined}
              onClick={(e) => {
                if (!lastSavedId) {
                  e.preventDefault();
                  setError("Save the transaction first — no document to download yet.");
                }
              }}
              download
              className="w-full flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <Download size={13} /> Download PDF
            </a>
          </div>

          {/* ----------------------------------------------- right: tabs */}
          <div className="flex-1 min-w-0 bg-white border border-gray-200 rounded-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-3">
              <div className="flex min-w-0 overflow-x-auto">
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.key;
                  return (
                    <button
                      key={t.key}
                      onClick={() => setTab(t.key)}
                      className={`flex items-center gap-1.5 whitespace-nowrap px-3.5 py-3 text-xs font-medium border-b-2 -mb-px transition-colors ${
                        active
                          ? "border-blue-600 text-blue-700"
                          : "border-transparent text-gray-500 hover:text-gray-900"
                      }`}
                    >
                      <Icon size={14} /> {t.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 py-2">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-300" />
                  <input
                    value={filters.search}
                    onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                    placeholder="Search"
                    className="w-44 border border-gray-200 rounded-lg pl-7 pr-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <button
                  onClick={() => setShowFilters((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border rounded-lg ${
                    showFilters ? "bg-blue-50 border-blue-200 text-blue-700" : "border-gray-200 text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  <Filter size={13} /> Filters
                </button>
              </div>
            </div>

            {showFilters && (
              <div className="grid grid-cols-4 gap-2 px-4 py-3 border-b border-gray-200 bg-gray-50/60">
                <Field label="Date From">
                  <DateInput value={filters.dateFrom} onChange={(v) => setFilters((f) => ({ ...f, dateFrom: v }))} />
                </Field>
                <Field label="Date To">
                  <DateInput value={filters.dateTo} onChange={(v) => setFilters((f) => ({ ...f, dateTo: v }))} />
                </Field>
                <Field label="Direction">
                  <SelectInput
                    value={filters.direction}
                    onChange={(v) => setFilters((f) => ({ ...f, direction: v }))}
                    placeholder="All"
                    options={[
                      { value: "in", label: "Cash Inflow (+)" },
                      { value: "out", label: "Cash Outflow (-)" },
                    ]}
                  />
                </Field>
                <Field label="Category">
                  <SelectInput
                    value={filters.category}
                    onChange={(v) => setFilters((f) => ({ ...f, category: v }))}
                    placeholder="All"
                    options={options?.categories ?? []}
                  />
                </Field>
                <Field label="Payment Method">
                  <SelectInput
                    value={filters.paymentMethod}
                    onChange={(v) => setFilters((f) => ({ ...f, paymentMethod: v }))}
                    placeholder="All"
                    options={options?.paymentMethods ?? []}
                  />
                </Field>
                <Field label="Linked Module">
                  <SelectInput
                    value={filters.linkedModule}
                    onChange={(v) => setFilters((f) => ({ ...f, linkedModule: v }))}
                    placeholder="All"
                    options={options?.linkModules ?? []}
                  />
                </Field>
                <Field label="Bank / Cash Account">
                  <SelectInput
                    value={filters.account}
                    onChange={(v) => setFilters((f) => ({ ...f, account: v }))}
                    placeholder="All"
                    options={options?.accounts ?? []}
                  />
                </Field>
                <div className="flex items-end">
                  <button
                    onClick={() =>
                      setFilters({
                        search: "",
                        dateFrom: "",
                        dateTo: "",
                        direction: "",
                        category: "",
                        paymentMethod: "",
                        linkedModule: "",
                        account: "",
                        status: "",
                      })
                    }
                    className="px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
            )}

            {/* -------------------------------------------- tab: journal */}
            {tab === "journal" && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-900">
                      <tr>
                        <Th sortKey="date" sort={sort} onSort={(k) => setSort((s) => ({ by: k, dir: s.by === k && s.dir === "desc" ? "asc" : "desc" }))}>Date</Th>
                        <Th sortKey="documentNumber" sort={sort} onSort={(k) => setSort((s) => ({ by: k, dir: s.by === k && s.dir === "desc" ? "asc" : "desc" }))}>Receipt / Voucher No.</Th>
                        <Th>Transaction Type</Th>
                        <Th>Linked Module</Th>
                        <Th sortKey="counterparty" sort={sort} onSort={(k) => setSort((s) => ({ by: k, dir: s.by === k && s.dir === "desc" ? "asc" : "desc" }))}>Customer / Supplier</Th>
                        <Th>Reference</Th>
                        <Th>Category</Th>
                        <Th>Payment Method</Th>
                        <Th align="right" sortKey="cashIn" sort={sort} onSort={(k) => setSort((s) => ({ by: k, dir: s.by === k && s.dir === "desc" ? "asc" : "desc" }))}>Cash In</Th>
                        <Th align="right" sortKey="cashOut" sort={sort} onSort={(k) => setSort((s) => ({ by: k, dir: s.by === k && s.dir === "desc" ? "asc" : "desc" }))}>Cash Out</Th>
                        <Th align="right">Running Balance</Th>
                        <Th>User</Th>
                        <Th>Status</Th>
                        <Th align="right">Actions</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.length === 0 && (
                        <tr>
                          <td colSpan={14} className="px-4 py-14 text-center text-gray-400">
                            No cashbook transactions yet. Record one on the left, or issue an invoice
                            payment — it appears here automatically.
                          </td>
                        </tr>
                      )}
                      {rows.map((r) => (
                        <tr key={r.id} className="hover:bg-gray-50/70">
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{fmtDateShort(r.date)}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-medium text-gray-900">
                            {r.documentNumber}
                            {r.source === "Auto" && (
                              <span className="ml-1.5 text-[9px] uppercase tracking-wide text-blue-600">auto</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span className={r.direction === "in" ? "text-emerald-600" : "text-red-600"}>
                              {r.transactionType}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">
                            {r.linkedModule}
                            {r.linkedRecordNumber ? (
                              <span className="text-gray-400"> · {r.linkedRecordNumber}</span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-900">{r.counterparty}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-500">{r.reference || "-"}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{r.category}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{r.paymentMethod}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-emerald-600">
                            {r.cashIn ? fmtNumber(r.cashIn) : "-"}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-red-600">
                            {r.cashOut ? fmtNumber(r.cashOut) : "-"}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-medium text-gray-900">
                            {fmtNumber(r.runningBalance)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-500">{r.user}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-medium ${badge(r.status)}`}>
                              {r.status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-1.5">
                              {r.entryId ? (
                                <>
                                  <button
                                    title="View document"
                                    onClick={() => openPdf(r.entryId)}
                                    className="text-gray-400 hover:text-blue-600"
                                  >
                                    <Eye size={14} />
                                  </button>
                                  <button
                                    title="Print"
                                    onClick={() => openPdf(r.entryId, true)}
                                    className="text-gray-400 hover:text-blue-600"
                                  >
                                    <Printer size={14} />
                                  </button>
                                  <button
                                    title="Edit"
                                    onClick={() => loadForEdit(r)}
                                    className="text-gray-400 hover:text-violet-600"
                                  >
                                    <FileText size={14} />
                                  </button>
                                  <button
                                    title="Delete"
                                    onClick={() => {
                                      if (confirm(`Delete ${r.documentNumber}? This cannot be undone.`))
                                        deleteEntry.mutate(r.entryId!);
                                    }}
                                    className="text-gray-400 hover:text-red-600"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[10px] text-gray-300">source module</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200">
                  <span className="text-[11px] text-gray-400">
                    {journalQuery.data?.totalRows ?? 0} transactions · page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="p-1.5 border border-gray-200 rounded-lg text-gray-500 disabled:opacity-40 hover:bg-gray-50"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="p-1.5 border border-gray-200 rounded-lg text-gray-500 disabled:opacity-40 hover:bg-gray-50"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ------------------------------------ tab: receipt register */}
            {tab === "receipts" && (
              <RegisterTable
                columns={[
                  { key: "receiptNo", label: "Receipt No." },
                  { key: "date", label: "Date", date: true },
                  { key: "customer", label: "Customer" },
                  { key: "linkedInvoice", label: "Linked Invoice" },
                  { key: "paymentMethod", label: "Payment Method" },
                  { key: "amount", label: "Amount", money: true },
                  { key: "user", label: "User" },
                  { key: "status", label: "Status", status: true },
                ]}
                rows={receiptRegQuery.data?.rows ?? []}
                footer={`${receiptRegQuery.data?.summary.count ?? 0} receipts · Total received ${fmtMoney(receiptRegQuery.data?.summary.total ?? 0)}`}
                empty="No receipts recorded yet."
              />
            )}

            {/* ------------------------------------ tab: voucher register */}
            {tab === "vouchers" && (
              <RegisterTable
                columns={[
                  { key: "voucherNo", label: "Voucher No." },
                  { key: "date", label: "Date", date: true },
                  { key: "supplier", label: "Supplier" },
                  { key: "linkedPo", label: "Linked Purchase Order" },
                  { key: "paymentMethod", label: "Payment Method" },
                  { key: "amount", label: "Amount", money: true },
                  { key: "user", label: "User" },
                  { key: "status", label: "Status", status: true },
                ]}
                rows={voucherRegQuery.data?.rows ?? []}
                footer={`${voucherRegQuery.data?.summary.count ?? 0} vouchers · Total paid ${fmtMoney(voucherRegQuery.data?.summary.total ?? 0)}`}
                empty="No payment vouchers recorded yet."
              />
            )}

            {/* --------------------------------------- tab: credit ledger */}
            {tab === "credit" && (
              <RegisterTable
                columns={[
                  { key: "receiptNo", label: "Receipt No." },
                  { key: "customer", label: "Customer" },
                  { key: "creditCreated", label: "Credit Created", money: true },
                  { key: "creditUsed", label: "Credit Used", money: true },
                  { key: "remainingCredit", label: "Remaining Credit", money: true },
                  { key: "date", label: "Date", date: true },
                  { key: "user", label: "User" },
                  { key: "status", label: "Status", status: true },
                ]}
                rows={creditQuery.data?.rows ?? []}
                footer={`Credit created ${fmtMoney(creditQuery.data?.summary.created ?? 0)} · used ${fmtMoney(creditQuery.data?.summary.used ?? 0)} · remaining ${fmtMoney(creditQuery.data?.summary.remaining ?? 0)}`}
                empty="No customer credit yet. Credit is created automatically when a customer overpays."
              />
            )}
          </div>
        </div>
      </div>

      {/* -------------------------------------------------- report modal */}
      {reportOpen && (
        <div className="fixed inset-0 z-50 bg-gray-900/30 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="w-[560px] bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">Export Report</h3>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Current filters are applied to every export. Currency LKR.
                </p>
              </div>
              <button onClick={() => setReportOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X size={16} />
              </button>
            </div>
            <div className="divide-y divide-gray-100">
              <div className="flex items-center justify-between px-5 py-3 bg-blue-50/50">
                <div>
                  <span className="text-xs font-semibold text-gray-900">Full Statement (all sections)</span>
                  <p className="text-[10px] text-gray-500 mt-0.5">
                    Daily cash flow, cashbook journal, receipts, vouchers, credit ledger and bank reconciliation in one
                    file.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => openInNewTab(statementUrl("pdf"))}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-white rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-95"
                  >
                    <FileText size={12} /> PDF
                  </button>
                  <button
                    onClick={() => downloadFile(statementUrl("excel"), "Full-Cashbook-Statement.xlsx")}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-white"
                  >
                    <FileSpreadsheet size={12} /> Excel
                  </button>
                </div>
              </div>
              {REPORTS.map((r) => (
                <div key={r.kind} className="flex items-center justify-between px-5 py-3">
                  <span className="text-xs font-medium text-gray-800">{r.label}</span>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={exportUrl(r.kind, "pdf")}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                    >
                      <FileText size={12} /> PDF
                    </a>
                    <a
                      href={exportUrl(r.kind, "excel")}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                    >
                      <FileSpreadsheet size={12} /> Excel
                    </a>
                    <button
                      onClick={() => {
                        const win = window.open(exportUrl(r.kind, "pdf"), "_blank");
                        if (win)
                          setTimeout(() => {
                            try {
                              win.focus();
                              win.print();
                            } catch {
                              /* viewer handles it */
                            }
                          }, 1400);
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                    >
                      <Printer size={12} /> Print
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {bulkOpen && (
        <BulkCustomerPaymentModal
          onClose={() => setBulkOpen(false)}
          onSaved={(msg) => {
            setBulkOpen(false);
            setNotice(msg);
            refreshAll();
          }}
        />
      )}
    </Layout>
  );
}

/* --------------------------------------------------------- register table */

function RegisterTable({
  columns,
  rows,
  footer,
  empty,
}: {
  columns: { key: string; label: string; money?: boolean; date?: boolean; status?: boolean }[];
  rows: any[];
  footer: string;
  empty: string;
}) {
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-900">
            <tr>
              {columns.map((c) => (
                <Th key={c.key} align={c.money ? "right" : "left"}>
                  {c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-14 text-center text-gray-400">
                  {empty}
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={i} className="hover:bg-gray-50/70">
                {columns.map((c) => {
                  const v = r[c.key];
                  if (c.money)
                    return (
                      <td key={c.key} className="px-3 py-2.5 text-right tabular-nums text-gray-900">
                        {fmtNumber(Number(v) || 0)}
                      </td>
                    );
                  if (c.status)
                    return (
                      <td key={c.key} className="px-3 py-2.5 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-medium ${badge(String(v))}`}>
                          {v}
                        </span>
                      </td>
                    );
                  return (
                    <td key={c.key} className="px-3 py-2.5 whitespace-nowrap text-gray-700">
                      {c.date ? fmtDateShort(String(v)) : (v ?? "-")}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-3 border-t border-gray-200 text-[11px] text-gray-500">{footer}</div>
    </>
  );
}
