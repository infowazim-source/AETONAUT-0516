import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layout, PageHeader } from "../components/layout";
import { Field, TextInput, NumberInput, SelectInput, DateInput, Section, GhostButton, AccentButton } from "../components/po/po-fields";
import { SearchableSelect } from "../components/po/searchable-select";
import { RefundRecordModal } from "../components/refund-record-modal";
import { fmtDateShort, fmtNumber, todayIso } from "../lib/format";
import {
  BadgeCheck,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  Eraser,
  Eye,
  FileSpreadsheet,
  FileText,
  Hourglass,
  Landmark,
  Pencil,
  Plane,
  Plus,
  Printer,
  RefreshCcw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Undo2,
  Upload,
  UserRound,
  X,
  XCircle,
} from "lucide-react";

/* ------------------------------------------------------------------ constants */

const REFUND_TYPES = [
  "Flight Cancellation",
  "Schedule Change",
  "Medical",
  "Visa Refusal",
  "Passenger Request",
  "Duplicate Booking",
  "Airline Operational",
  "Ticket Void",
  "Other",
];

const REFUND_METHODS = ["Credit Note", "Cash Refund", "Bank Transfer", "BSP Refund", "Airline Credit Shell"];
const UTILIZATION = ["Fully Utilized", "Partially Utilized", "Not Utilized"];
const CLASSES = ["Economy", "Premium Economy", "Business", "First"];
const PAYMENT_METHODS = ["Cash", "Bank Transfer", "Cheque", "Credit Card", "Debit Card", "Online Payment", "Credit Note", "Other"];

const DOC_CATEGORIES = [
  "Original E-Ticket",
  "Airline Cancellation Notice",
  "PNR History",
  "Waiver Letter",
  "Refund Approval",
  "BSP Report",
  "Other",
];

export const STAGES: { key: string; label: string; icon: any; color: string }[] = [
  { key: "Draft", label: "Draft", icon: Pencil, color: "gray" },
  { key: "Pending Documents", label: "Pending Documents", icon: Upload, color: "amber" },
  { key: "Under Review", label: "Under Review", icon: Search, color: "blue" },
  { key: "Manager Approved", label: "Manager Approved", icon: BadgeCheck, color: "violet" },
  { key: "Submitted to Airline", label: "Submitted to Airline", icon: Plane, color: "sky" },
  { key: "Awaiting Refund", label: "Awaiting Refund", icon: Hourglass, color: "orange" },
  { key: "Refund Received", label: "Refund Received", icon: Banknote, color: "teal" },
  { key: "Credit Note Issued", label: "Credit Note Issued", icon: FileText, color: "indigo" },
  { key: "Completed", label: "Completed", icon: CheckCircle2, color: "emerald" },
];

const ACCOUNTING_TARGETS = [
  "Customer Ledger",
  "Supplier Ledger",
  "Bank Ledger",
  "Daily Cash Flow",
  "Financial Audit Summary",
  "Master Ledger",
  "Reports Center",
];

const ALLOWED_TYPES = [".pdf", ".jpg", ".jpeg", ".png", ".doc", ".docx"];

/* ------------------------------------------------------------------ types */

type TaxLine = { taxCode: string; amount: string };
export type DocLine = { id?: number; name: string; size: number; mimeType?: string | null; category: string; data?: string | null };

export type Refund = {
  id: number;
  refundNo: string;
  status: string;
  requestDate: string;
  customerId: number | null;
  customerName: string | null;
  customerType: string | null;
  servicingAgent: string | null;
  contactNumber: string | null;
  email: string | null;
  ticketIssueDate: string | null;
  outboundDate: string | null;
  sector: string | null;
  cos: string | null;
  ticketUtilization: string | null;
  validatingAirline: string | null;
  gdsPnr: string | null;
  airlinePnr: string | null;
  passengerName: string | null;
  ticketNumber: string | null;
  couponsToRefund: string | null;
  conjunctionTickets: string | null;
  refundType: string | null;
  filingChannel: string | null;
  filingSupplierId: number | null;
  refundMethod: string | null;
  expectedRefund: number;
  refundReason: string | null;
  internalRemarks: string | null;
  originalBaseFare: number;
  originalTax: number;
  originalTicketValue: number;
  usedBaseFare: number;
  usedTax: number;
  usedTicketValue: number;
  airlinePenalty: number;
  serviceFee: number;
  adminCharge: number;
  bspFee: number;
  refundBaseFare: number;
  refundTax: number;
  deductions: number;
  totalRefund: number;
  actualRefund: number;
  approvalManager: string | null;
  approvalStatus: string;
  approvalDate: string | null;
  approvalComments: string | null;
  approvedBy: string | null;
  creditNoteNumber: string | null;
  refundVoucherNumber: string | null;
  journalNumber: string | null;
  bankReference: string | null;
  refundDate: string | null;
  paymentMethod: string | null;
  postedToAccounts: boolean;
  dispatchedAt: string | null;
  preparedBy: string;
  originalTaxes?: { id: number; taxCode: string; amount: number }[];
  usedTaxes?: { id: number; taxCode: string; amount: number }[];
  documents?: DocLine[];
  timeline?: { id: number; stage: string; staff: string; note: string | null; createdAt: string }[];
  audit?: { id: number; action: string; detail: string | null; performedBy: string; ipAddress: string | null; createdAt: string }[];
};

type Kpis = {
  totalRequests: number;
  pendingApproval: number;
  submittedToAirline: number;
  awaitingRefund: number;
  completed: number;
  rejected: number;
  totalValue: number;
  avgProcessingDays: number;
};

const emptyForm = {
  customerId: null as number | null,
  customerName: "",
  customerType: "Individual",
  servicingAgent: "",
  contactNumber: "",
  email: "",
  requestDate: todayIso(),
  ticketIssueDate: "",
  outboundDate: "",
  sector: "",
  cos: "Economy",
  ticketUtilization: "Not Utilized",
  validatingAirline: "",
  gdsPnr: "",
  airlinePnr: "",
  passengerName: "",
  ticketNumber: "",
  couponsToRefund: "",
  refundType: "Passenger Request",
  filingChannel: "",
  filingSupplierId: null as number | null,
  refundMethod: "Bank Transfer",
  expectedRefund: "",
  refundReason: "",
  internalRemarks: "",
  originalBaseFare: "",
  usedBaseFare: "",
  airlinePenalty: "",
  serviceFee: "",
  adminCharge: "",
  bspFee: "",
  approvalManager: "",
  approvalComments: "",
  bankReference: "",
  refundDate: "",
  paymentMethod: "",
  actualRefund: "",
};

type FormState = typeof emptyForm;

const n = (v: string | number | null | undefined) => (v === "" || v === null || v === undefined ? 0 : Number(v) || 0);
const money = (v: number) => `LKR ${fmtNumber(v)}`;
/** DDMMMYY caption under a date picker — e.g. 12AUG26 */
const dateHint = (v: string) => (v ? <span className="font-mono text-gray-600">{fmtDateShort(v)}</span> : undefined);

export function statusChip(status: string) {
  switch (status) {
    case "Completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Rejected":
    case "Cancelled":
      return "bg-red-50 text-red-700 border-red-200";
    case "Manager Approved":
      return "bg-violet-50 text-violet-700 border-violet-200";
    case "Under Review":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Pending Documents":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Awaiting Refund":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "Submitted to Airline":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "Refund Received":
      return "bg-teal-50 text-teal-700 border-teal-200";
    case "Credit Note Issued":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

function KpiCard({ label, value, icon: Icon, tone = "default" }: { label: string; value: string; icon: any; tone?: "default" | "good" | "warn" | "bad" | "accent" }) {
  const toneClass =
    tone === "good" ? "text-emerald-600" : tone === "warn" ? "text-amber-600" : tone === "bad" ? "text-red-600" : tone === "accent" ? "text-blue-700" : "text-gray-900";
  return (
    <div className="bg-white border border-gray-200 rounded-2xl px-4 py-3">
      <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.09em] text-gray-400">
        <Icon size={12} /> {label}
      </div>
      <div className={`mt-1.5 text-[17px] font-semibold tabular-nums ${toneClass}`}>{value}</div>
    </div>
  );
}

function Th({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <th className={`px-3 py-2.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-300 whitespace-nowrap ${align === "right" ? "text-right" : "text-left"}`}>
      {children}
    </th>
  );
}

function SummaryLine({ label, value, tone = "default", bold }: { label: string; value: string; tone?: "default" | "good" | "bad"; bold?: boolean }) {
  const toneClass = tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-red-600" : "text-gray-900";
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-gray-100 last:border-0">
      <span className="text-[12px] text-gray-500">{label}</span>
      <span className={`text-[13px] font-mono tabular-nums ${bold ? "font-semibold" : "font-medium"} ${toneClass}`}>{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ page */

export default function RefundCenterPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState>({ ...emptyForm });
  const [originalTaxes, setOriginalTaxes] = useState<TaxLine[]>([{ taxCode: "", amount: "" }]);
  const [usedTaxes, setUsedTaxes] = useState<TaxLine[]>([{ taxCode: "", amount: "" }]);
  const [conjunctions, setConjunctions] = useState<string[]>([]);
  const [documents, setDocuments] = useState<DocLine[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: "", status: "All", refundType: "All", method: "All", dateFrom: "", dateTo: "" });
  const fileRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  /* -------------------------------------------------------------- queries */

  const optionsQuery = useQuery({
    queryKey: ["refund-options"],
    queryFn: async () =>
      (await fetch("/api/refunds/options")).json() as Promise<{
        customers: { id: number; name: string; customerType: string; phone: string | null; email: string | null; company: string | null }[];
        suppliers: { id: number; name: string; type: string | null }[];
        agents: { id: number; name: string }[];
        bankAccounts: { id: number; label: string }[];
      }>,
  });

  const registerQs = useMemo(() => {
    const p = new URLSearchParams();
    if (filters.q) p.set("q", filters.q);
    if (filters.status !== "All") p.set("status", filters.status);
    if (filters.refundType !== "All") p.set("refundType", filters.refundType);
    if (filters.method !== "All") p.set("method", filters.method);
    if (filters.dateFrom) p.set("dateFrom", filters.dateFrom);
    if (filters.dateTo) p.set("dateTo", filters.dateTo);
    p.set("page", String(page));
    p.set("pageSize", "10");
    return p.toString();
  }, [filters, page]);

  const registerQuery = useQuery({
    queryKey: ["refund-register", registerQs],
    queryFn: async () =>
      (await fetch(`/api/refunds?${registerQs}`)).json() as Promise<{
        rows: Refund[];
        total: number;
        page: number;
        pageCount: number;
        kpis: Kpis;
      }>,
  });

  const nextNumberQuery = useQuery({
    queryKey: ["refund-next-number"],
    queryFn: async () => (await fetch("/api/refunds/next-number")).json() as Promise<{ refundNo: string }>,
  });

  const currentQuery = useQuery({
    queryKey: ["refund", editingId],
    enabled: editingId !== null,
    queryFn: async () => (await fetch(`/api/refunds/${editingId}`)).json() as Promise<Refund>,
  });

  const ticketQuery = useQuery({
    queryKey: ["refund-ticket-lookup"],
    queryFn: async () =>
      (await fetch("/api/refunds/lookup/tickets")).json() as Promise<{
        tickets: {
          id: number;
          ticketNumber: string | null;
          passengerName: string | null;
          sector: string | null;
          airline: string | null;
          cos: string | null;
          pnr: string | null;
          baseFare: number;
          tax: number;
          invoiceNumber: string | null;
          invoiceDate: string | null;
          customerId: number | null;
          customerName: string | null;
        }[];
      }>,
  });

  const current = currentQuery.data && currentQuery.data.id ? currentQuery.data : null;
  const kpis = registerQuery.data?.kpis;

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["refund-register"] });
    qc.invalidateQueries({ queryKey: ["refund-next-number"] });
    qc.invalidateQueries({ queryKey: ["refund"] });
    qc.invalidateQueries({ queryKey: ["cashbook-journal"] });
    qc.invalidateQueries({ queryKey: ["cashbook-voucher-register"] });
    qc.invalidateQueries({ queryKey: ["ledger"] });
  };

  /* ------------------------------------------------------------ live totals */

  const totals = useMemo(() => {
    const originalBaseFare = n(form.originalBaseFare);
    const usedBaseFare = n(form.usedBaseFare);
    const originalTax = originalTaxes.reduce((s, t) => s + n(t.amount), 0);
    const usedTax = usedTaxes.reduce((s, t) => s + n(t.amount), 0);
    const airlinePenalty = n(form.airlinePenalty);
    const serviceFee = n(form.serviceFee);
    const adminCharge = n(form.adminCharge);
    const bspFee = n(form.bspFee);
    const refundBaseFare = originalBaseFare - usedBaseFare;
    const refundTax = originalTax - usedTax;
    const deductions = airlinePenalty + serviceFee + adminCharge + bspFee;
    return {
      originalBaseFare,
      originalTax,
      originalTicketValue: originalBaseFare + originalTax,
      usedBaseFare,
      usedTax,
      usedTicketValue: usedBaseFare + usedTax,
      airlinePenalty,
      serviceFee,
      adminCharge,
      bspFee,
      refundBaseFare,
      refundTax,
      deductions,
      totalRefund: refundBaseFare + refundTax - deductions,
    };
  }, [form, originalTaxes, usedTaxes]);

  /* ------------------------------------------------------------ load / reset */

  useEffect(() => {
    if (!current) return;
    setForm({
      customerId: current.customerId,
      customerName: current.customerName ?? "",
      customerType: current.customerType ?? "Individual",
      servicingAgent: current.servicingAgent ?? "",
      contactNumber: current.contactNumber ?? "",
      email: current.email ?? "",
      requestDate: current.requestDate,
      ticketIssueDate: current.ticketIssueDate ?? "",
      outboundDate: current.outboundDate ?? "",
      sector: current.sector ?? "",
      cos: current.cos ?? "Economy",
      ticketUtilization: current.ticketUtilization ?? "Not Utilized",
      validatingAirline: current.validatingAirline ?? "",
      gdsPnr: current.gdsPnr ?? "",
      airlinePnr: current.airlinePnr ?? "",
      passengerName: current.passengerName ?? "",
      ticketNumber: current.ticketNumber ?? "",
      couponsToRefund: current.couponsToRefund ?? "",
      refundType: current.refundType ?? "Passenger Request",
      filingChannel: current.filingChannel ?? "",
      filingSupplierId: current.filingSupplierId,
      refundMethod: current.refundMethod ?? "Bank Transfer",
      expectedRefund: current.expectedRefund ? String(current.expectedRefund) : "",
      refundReason: current.refundReason ?? "",
      internalRemarks: current.internalRemarks ?? "",
      originalBaseFare: current.originalBaseFare ? String(current.originalBaseFare) : "",
      usedBaseFare: current.usedBaseFare ? String(current.usedBaseFare) : "",
      airlinePenalty: current.airlinePenalty ? String(current.airlinePenalty) : "",
      serviceFee: current.serviceFee ? String(current.serviceFee) : "",
      adminCharge: current.adminCharge ? String(current.adminCharge) : "",
      bspFee: current.bspFee ? String(current.bspFee) : "",
      approvalManager: current.approvalManager ?? "",
      approvalComments: current.approvalComments ?? "",
      bankReference: current.bankReference ?? "",
      refundDate: current.refundDate ?? "",
      paymentMethod: current.paymentMethod ?? "",
      actualRefund: current.actualRefund ? String(current.actualRefund) : "",
    });
    setOriginalTaxes(
      current.originalTaxes?.length ? current.originalTaxes.map((t) => ({ taxCode: t.taxCode, amount: String(t.amount) })) : [{ taxCode: "", amount: "" }],
    );
    setUsedTaxes(current.usedTaxes?.length ? current.usedTaxes.map((t) => ({ taxCode: t.taxCode, amount: String(t.amount) })) : [{ taxCode: "", amount: "" }]);
    setConjunctions(current.conjunctionTickets ? current.conjunctionTickets.split(",").map((s) => s.trim()).filter(Boolean) : []);
    setDocuments(current.documents ?? []);
  }, [current?.id, current?.updatedBy, current?.status, current?.documents?.length]);

  const clearForm = () => {
    setEditingId(null);
    setForm({ ...emptyForm });
    setOriginalTaxes([{ taxCode: "", amount: "" }]);
    setUsedTaxes([{ taxCode: "", amount: "" }]);
    setConjunctions([]);
    setDocuments([]);
    setError(null);
    setNotice(null);
    qc.invalidateQueries({ queryKey: ["refund-next-number"] });
  };

  /* ------------------------------------------------------------- mutations */

  const payload = (status?: string) => ({
    ...form,
    expectedRefund: n(form.expectedRefund),
    originalBaseFare: n(form.originalBaseFare),
    usedBaseFare: n(form.usedBaseFare),
    airlinePenalty: n(form.airlinePenalty),
    serviceFee: n(form.serviceFee),
    adminCharge: n(form.adminCharge),
    bspFee: n(form.bspFee),
    actualRefund: form.actualRefund === "" ? undefined : n(form.actualRefund),
    conjunctionTickets: conjunctions,
    originalTaxes: originalTaxes.filter((t) => t.taxCode || t.amount).map((t) => ({ taxCode: t.taxCode, amount: n(t.amount) })),
    usedTaxes: usedTaxes.filter((t) => t.taxCode || t.amount).map((t) => ({ taxCode: t.taxCode, amount: n(t.amount) })),
    documents,
    status,
    user: "Admin User",
  });

  const save = useMutation({
    mutationFn: async (status?: string) => {
      const res = await fetch(editingId ? `/api/refunds/${editingId}` : "/api/refunds", {
        method: editingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload(status)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      return data as Refund;
    },
    onSuccess: (data) => {
      setError(null);
      setEditingId(data.id);
      setNotice(`Refund ${data.refundNo} saved.`);
      refreshAll();
    },
    onError: (e: any) => setError(e.message),
  });

  const action = useMutation({
    mutationFn: async ({ path, body, id }: { path: string; body?: any; id?: number }) => {
      const target = id ?? editingId;
      const res = await fetch(`/api/refunds/${target}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user: "Admin User", ...(body ?? {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      return data as Refund;
    },
    onSuccess: (data) => {
      setError(null);
      setNotice(`Refund ${data.refundNo} — status ${data.status}.`);
      refreshAll();
    },
    onError: (e: any) => setError(e.message),
  });

  const removeRefund = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/refunds/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      return id;
    },
    onSuccess: (id) => {
      if (editingId === id) clearForm();
      setNotice("Refund deleted.");
      refreshAll();
    },
    onError: (e: any) => setError(e.message),
  });

  const requireSaved = (label: string) => {
    if (!editingId) {
      setError(`Save the refund first — ${label} needs a stored refund record.`);
      return false;
    }
    return true;
  };

  /**
   * Customer, Passenger and Ticket Number identify the refund in the register —
   * nothing may be saved or posted without all three.
   */
  const missingCoreFields = () => {
    const missing: string[] = [];
    if (!form.customerName.trim()) missing.push("Customer Name");
    if (!form.passengerName.trim()) missing.push("Passenger Name");
    if (!form.ticketNumber.trim()) missing.push("Ticket Number");
    return missing;
  };
  const coreMissing = missingCoreFields();

  const requireCoreFields = () => {
    const missing = missingCoreFields();
    if (missing.length) {
      setNotice(null);
      setError(`${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} required before the refund can go on the register.`);
      document.getElementById("refund-core-fields")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    return true;
  };

  /**
   * Complete & Post — the entire case on screen (every field, fare breakdown,
   * tax lines and document) is saved first, whether this is a brand-new
   * refund or one that was already on the register with unsaved edits, so
   * nothing typed since the last "Save Draft" is ever lost when completing.
   */
  const completeAndPost = async () => {
    if (!requireCoreFields()) return;
    try {
      const saved = await save.mutateAsync(undefined);
      await action.mutateAsync({
        id: saved.id,
        path: "complete",
        body: {
          refundDate: form.refundDate || undefined,
          bankReference: form.bankReference || undefined,
          paymentMethod: form.paymentMethod || undefined,
          actualRefund: form.actualRefund === "" ? undefined : n(form.actualRefund),
        },
      });
      setNotice("Refund case saved and completed — posted to the Refund Register.");
    } catch {
      /* both mutations surface their own error */
    }
  };

  /* ------------------------------------------------------------- populate */

  const populateCustomer = (id: string) => {
    const c = optionsQuery.data?.customers.find((x) => String(x.id) === id);
    if (!c) return;
    setForm((f) => ({
      ...f,
      customerId: c.id,
      customerName: c.name,
      customerType: c.customerType || "Individual",
      contactNumber: c.phone ?? f.contactNumber,
      email: c.email ?? f.email,
    }));
  };

  const populateTicket = (id: string) => {
    const t = ticketQuery.data?.tickets.find((x) => String(x.id) === id);
    if (!t) return;
    setForm((f) => ({
      ...f,
      ticketNumber: t.ticketNumber ?? f.ticketNumber,
      passengerName: t.passengerName ?? f.passengerName,
      sector: t.sector ?? f.sector,
      validatingAirline: t.airline ?? f.validatingAirline,
      cos: t.cos || f.cos,
      gdsPnr: t.pnr ?? f.gdsPnr,
      ticketIssueDate: t.invoiceDate ?? f.ticketIssueDate,
      customerId: t.customerId ?? f.customerId,
      customerName: t.customerName ?? f.customerName,
      originalBaseFare: t.baseFare ? String(t.baseFare) : f.originalBaseFare,
    }));
    if (t.tax) setOriginalTaxes([{ taxCode: "TOTAL TAX", amount: String(t.tax) }]);
  };

  /* ------------------------------------------------------------ documents */

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const accepted: DocLine[] = [];
    for (const file of Array.from(files)) {
      const ext = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;
      if (!ALLOWED_TYPES.includes(ext)) {
        setError(`${file.name} is not an allowed type (${ALLOWED_TYPES.join(", ")}).`);
        continue;
      }
      const data = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(file);
      });
      accepted.push({ name: file.name, size: file.size, mimeType: file.type, category: "Supporting Document", data });
    }
    if (accepted.length) {
      setDocuments((d) => [...d, ...accepted]);
      setError(null);
    }
  };

  /* ------------------------------------------------- document open helpers */

  const scrollToTop = () => {
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.documentElement.scrollTo({ top: 0, behavior: "smooth" });
    document.body.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Anchor-click instead of window.open — reliable inside the platform's preview iframe.
  const openInNewTab = (url: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const downloadFile = async (url: string, filename: string) => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Could not generate the PDF.");
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 4000);
      setError(null);
      setNotice(`${filename} downloaded.`);
    } catch (e: any) {
      setError(e.message || "Download failed.");
    }
  };

  const printFile = async (url: string, label: string) => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Could not generate the PDF.");
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const frame = document.createElement("iframe");
      frame.style.position = "fixed";
      frame.style.right = "0";
      frame.style.bottom = "0";
      frame.style.width = "0";
      frame.style.height = "0";
      frame.style.border = "0";
      frame.src = href;
      frame.onload = () => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } catch {
          openInNewTab(href);
        }
      };
      document.body.appendChild(frame);
      setTimeout(() => {
        frame.remove();
        URL.revokeObjectURL(href);
      }, 60000);
      setError(null);
      setNotice(`${label} sent to the print dialog.`);
    } catch (e: any) {
      setError(e.message || "Print failed.");
    }
  };

  const openPdf = (doc: "form" | "credit-note" | "acknowledgment" | "acknowledgment-customer", print = false) => {
    if (!editingId) {
      setError("Save the refund first to generate a PDF.");
      return;
    }
    const url = `/api/refunds/${editingId}/pdf?doc=${doc}`;
    const label = `${current?.refundNo ?? "Refund"} — ${doc.replace(/-/g, " ")}`;
    if (print) {
      void printFile(url, label);
      return;
    }
    openInNewTab(url);
    setError(null);
    setNotice(`Opened ${label} in a new tab.`);
  };

  /* -------------------------------------------------------- row operations */

  const loadRefund = (row: { id: number; refundNo: string }) => {
    setEditingId(row.id);
    setError(null);
    setNotice(`Now editing ${row.refundNo} — details loaded into the form above.`);
    scrollToTop();
  };

  const rowAction = useMutation({
    mutationFn: async ({ id, path }: { id: number; path: "dispatch" | "cancel"; refundNo: string }) => {
      const res = await fetch(`/api/refunds/${id}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user: "Admin User" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Action failed");
      return data as Refund;
    },
    onSuccess: (data, vars) => {
      setError(null);
      setNotice(
        vars.path === "dispatch"
          ? `Acknowledgment dispatched for ${vars.refundNo} — status ${data.status}.`
          : `${vars.refundNo} cancelled — status ${data.status}.`,
      );
      refreshAll();
    },
    onError: (e: any) => setError(e.message || "Action failed."),
  });

  const stageIdx = STAGES.findIndex((s) => s.key === (current?.status ?? "Draft"));
  const timelineStamp = (stage: string) => {
    const hit = [...(current?.timeline ?? [])].reverse().find((t) => t.stage === stage);
    return hit ? { at: new Date(hit.createdAt), staff: hit.staff } : null;
  };

  /* ------------------------------------------------------------------ view */

  return (
    <Layout>
      <div ref={topRef} />
      <PageHeader
        title="Refund Management Center"
        subtitle="Ticket refunds, airline filing, approvals, credit notes and refund accounting — all in LKR"
        actions={
          <>
            <button onClick={clearForm} className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
              <Plus size={14} /> New Refund
            </button>
            <button
              onClick={() => openInNewTab(`/api/refunds/reports/register/pdf?${registerQs}`)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <FileText size={14} /> Register PDF
            </button>
            <button
              onClick={() => openInNewTab(`/api/refunds/reports/register/excel?${registerQs}`)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              <FileSpreadsheet size={14} /> Export Excel
            </button>
            <button onClick={refreshAll} className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
              <RefreshCcw size={14} /> Refresh
            </button>
          </>
        }
      />

      <div className="p-8 space-y-5">
        {/* ------------------------------------------------------ KPI cards */}
        <div className="grid grid-cols-4 gap-3">
          <KpiCard label="Total Refund Requests" value={String(kpis?.totalRequests ?? 0)} icon={ClipboardList} />
          <KpiCard label="Pending Approval" value={String(kpis?.pendingApproval ?? 0)} icon={Clock} tone="warn" />
          <KpiCard label="Submitted to Airline" value={String(kpis?.submittedToAirline ?? 0)} icon={Plane} tone="accent" />
          <KpiCard label="Awaiting Refund" value={String(kpis?.awaitingRefund ?? 0)} icon={Hourglass} tone="warn" />
          <KpiCard label="Completed Refunds" value={String(kpis?.completed ?? 0)} icon={CheckCircle2} tone="good" />
          <KpiCard label="Rejected Refunds" value={String(kpis?.rejected ?? 0)} icon={XCircle} tone="bad" />
          <KpiCard label="Total Refund Value" value={money(kpis?.totalValue ?? 0)} icon={Banknote} tone="accent" />
          <KpiCard label="Avg Processing Time" value={`${kpis?.avgProcessingDays ?? 0} days`} icon={Clock} />
        </div>

        {(error || notice) && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-[12px] ${
              error ? "bg-red-50 border-red-200 text-red-700" : "bg-emerald-50 border-emerald-200 text-emerald-700"
            }`}
          >
            <span>{error ?? notice}</span>
            <button onClick={() => (error ? setError(null) : setNotice(null))}>
              <X size={14} />
            </button>
          </div>
        )}

        {/* ------------------------------------------------- working header */}
        <div className="bg-gray-900 rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <div>
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase">Refund No.</p>
              <p className="text-white text-lg font-semibold font-mono">{current?.refundNo ?? nextNumberQuery.data?.refundNo ?? "RF-…"}</p>
            </div>
            <div>
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase">Status</p>
              <p className="text-white text-sm font-semibold mt-1">{current?.status ?? "Draft (unsaved)"}</p>
            </div>
            <div>
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase">Total Refund</p>
              <p className="text-emerald-400 text-lg font-semibold font-mono tabular-nums">{money(totals.totalRefund)}</p>
            </div>
            <div>
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase">Prepared By</p>
              <p className="text-gray-300 text-sm mt-1">{current?.preparedBy ?? "Admin User"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => requireCoreFields() && save.mutate(undefined)} className="flex items-center gap-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-medium px-3 py-2 rounded-lg">
              <RotateCcw size={13} /> {save.isPending ? "Saving..." : "Save Draft"}
            </button>
            <button
              onClick={() => requireCoreFields() && (editingId ? action.mutate({ path: "submit" }) : save.mutate("Under Review"))}
              className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
            >
              <Send size={13} /> Submit for Approval
            </button>
          </div>
        </div>

        {/* ----------------------------------------- 1 customer information */}
        <Section
          index="1"
          title="Customer Information"
          subtitle="Quick-populate from the client directory or type the details manually"
          icon={<UserRound size={16} />}
        >
          <div className="grid grid-cols-3 gap-4">
            <Field label="Quick Populate Client Profile" className="col-span-3">
              <SearchableSelect
                value={form.customerId ? String(form.customerId) : ""}
                onChange={populateCustomer}
                options={(optionsQuery.data?.customers ?? []).map((c) => ({
                  value: String(c.id),
                  label: c.name,
                  hint: [c.company, c.customerType, c.phone].filter(Boolean).join(" · "),
                }))}
                placeholder="-- Search client directory --"
              />
            </Field>
            <Field label="Customer Name *" hint={!form.customerName.trim() ? <span className="text-red-600">Required for the Refund Register</span> : undefined}>
              <div id="refund-core-fields" className={!form.customerName.trim() ? "rounded-lg ring-2 ring-red-300" : undefined}>
                <TextInput value={form.customerName} onChange={(v) => set("customerName", v)} placeholder="Customer / company name" />
              </div>
            </Field>
            <Field label="Customer Type">
              <SelectInput value={form.customerType} onChange={(v) => set("customerType", v)} options={["Individual", "Corporate", "Agent", "Walk-in"]} />
            </Field>
            <Field label="Servicing Agent / Prepared By">
              <TextInput value={form.servicingAgent} onChange={(v) => set("servicingAgent", v)} placeholder="Staff name" />
            </Field>
            <Field label="Contact Number">
              <TextInput value={form.contactNumber} onChange={(v) => set("contactNumber", v)} placeholder="+94 …" />
            </Field>
            <Field label="Email Address" className="col-span-2">
              <TextInput value={form.email} onChange={(v) => set("email", v)} placeholder="name@email.com" />
            </Field>
          </div>
        </Section>

        {/* ------------------------------------------ 2 ticket & GDS section */}
        <Section index="2" title="Ticket & GDS Information" subtitle="Pull an issued ticket or key the coupon details" icon={<Plane size={16} />}>
          <div className="grid grid-cols-4 gap-4">
            <Field label="Quick Populate From Issued Ticket" className="col-span-4">
              <SearchableSelect
                value=""
                onChange={populateTicket}
                options={(ticketQuery.data?.tickets ?? []).map((t) => ({
                  value: String(t.id),
                  label: `${t.ticketNumber ?? "—"} · ${t.passengerName ?? "—"}`,
                  hint: [t.sector, t.airline, t.invoiceNumber].filter(Boolean).join(" · "),
                }))}
                placeholder="-- Search issued tickets --"
              />
            </Field>
            <Field label="Refund Request Date" hint={dateHint(form.requestDate)}>
              <DateInput value={form.requestDate} onChange={(v) => set("requestDate", v)} />
            </Field>
            <Field label="Ticket Issue Date" hint={dateHint(form.ticketIssueDate)}>
              <DateInput value={form.ticketIssueDate} onChange={(v) => set("ticketIssueDate", v)} />
            </Field>
            <Field label="Outbound Travel Date" hint={dateHint(form.outboundDate)}>
              <DateInput value={form.outboundDate} onChange={(v) => set("outboundDate", v)} />
            </Field>
            <Field label="Sector">
              <TextInput value={form.sector} onChange={(v) => set("sector", v)} placeholder="CMB-DXB-CMB" upper mono />
            </Field>
            <Field label="Class of Service (COS)">
              <SelectInput value={form.cos} onChange={(v) => set("cos", v)} options={CLASSES} />
            </Field>
            <Field label="Ticket Utilization">
              <SelectInput value={form.ticketUtilization} onChange={(v) => set("ticketUtilization", v)} options={UTILIZATION} />
            </Field>
            <Field label="Validating Airline">
              <TextInput value={form.validatingAirline} onChange={(v) => set("validatingAirline", v)} placeholder="Emirates" />
            </Field>
            <Field label="PNR Record Code (GDS)">
              <TextInput value={form.gdsPnr} onChange={(v) => set("gdsPnr", v)} upper mono placeholder="ABC123" />
            </Field>
            <Field label="Airline PNR">
              <TextInput value={form.airlinePnr} onChange={(v) => set("airlinePnr", v)} upper mono placeholder="XYZ789" />
            </Field>
            <Field label="Passenger Name *" hint={!form.passengerName.trim() ? <span className="text-red-600">Required for the Refund Register</span> : undefined}>
              <div className={!form.passengerName.trim() ? "rounded-lg ring-2 ring-red-300" : undefined}>
                <TextInput value={form.passengerName} onChange={(v) => set("passengerName", v)} upper placeholder="SURNAME/GIVENNAME MR" />
              </div>
            </Field>
            <Field label="Ticket Number *" hint={!form.ticketNumber.trim() ? <span className="text-red-600">Required for the Refund Register</span> : undefined}>
              <div className={!form.ticketNumber.trim() ? "rounded-lg ring-2 ring-red-300" : undefined}>
                <TextInput value={form.ticketNumber} onChange={(v) => set("ticketNumber", v)} mono placeholder="176-1234567890" />
              </div>
            </Field>
            <Field label="Coupons to Refund">
              <TextInput value={form.couponsToRefund} onChange={(v) => set("couponsToRefund", v)} placeholder="1, 2 / All coupons" />
            </Field>
          </div>

          <div className="mt-4 border-t border-gray-100 pt-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-gray-400">Conjunction Tickets</p>
              <GhostButton onClick={() => setConjunctions((c) => [...c, ""])}>
                <Plus size={13} /> Add Conjunction Ticket
              </GhostButton>
            </div>
            {conjunctions.length === 0 ? (
              <p className="text-[12px] text-gray-400">No conjunction tickets added.</p>
            ) : (
              <div className="grid grid-cols-4 gap-3">
                {conjunctions.map((t, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <TextInput value={t} onChange={(v) => setConjunctions((c) => c.map((x, j) => (j === i ? v : x)))} mono placeholder="176-1234567891" />
                    <button onClick={() => setConjunctions((c) => c.filter((_, j) => j !== i))} className="p-2 text-gray-400 hover:text-red-600">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Section>

        {/* --------------------------------------------- 3 classification */}
        <Section index="3" title="Refund Classification" subtitle="Why the ticket is being refunded and how it will be filed" icon={<ClipboardList size={16} />}>
          <div className="grid grid-cols-4 gap-4">
            <Field label="Refund Type">
              <SelectInput value={form.refundType} onChange={(v) => set("refundType", v)} options={REFUND_TYPES} />
            </Field>
            <Field label="Filing Channel / Supplier">
              <SelectInput
                value={form.filingSupplierId ? String(form.filingSupplierId) : ""}
                onChange={(v) => {
                  const s = optionsQuery.data?.suppliers.find((x) => String(x.id) === v);
                  setForm((f) => ({ ...f, filingSupplierId: v ? Number(v) : null, filingChannel: s?.name ?? "" }));
                }}
                options={(optionsQuery.data?.suppliers ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
                placeholder="-- BSP / supplier --"
              />
            </Field>
            <Field label="Refund Re-Issue Method">
              <SelectInput value={form.refundMethod} onChange={(v) => set("refundMethod", v)} options={REFUND_METHODS} />
            </Field>
            <Field label="Expected Refund Amount (LKR)">
              <NumberInput value={form.expectedRefund} onChange={(v) => set("expectedRefund", v)} />
            </Field>
            <Field label="Refund Reason" className="col-span-2">
              <TextInput value={form.refundReason} onChange={(v) => set("refundReason", v)} placeholder="Airline cancelled EK649 on 12MAY26" />
            </Field>
            <Field label="Internal Remarks" className="col-span-2">
              <TextInput value={form.internalRemarks} onChange={(v) => set("internalRemarks", v)} placeholder="Waiver code WV1234 obtained" />
            </Field>
          </div>
        </Section>

        {/* --------------------------------------------- 4 calculation */}
        <Section index="4" title="Refund Calculation" subtitle="Original fare against used fare — refund recalculates instantly" icon={<Banknote size={16} />}>
          <div className="grid grid-cols-2 gap-5">
            {/* Original card */}
            <div className="border border-gray-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-gray-900 uppercase">Original Fare</p>
                <span className="text-[9px] font-semibold uppercase tracking-wide text-blue-700 bg-blue-50 border border-blue-200 px-2 py-1 rounded-md">As Issued</span>
              </div>
              <Field label="Original Base Fare">
                <NumberInput value={form.originalBaseFare} onChange={(v) => set("originalBaseFare", v)} />
              </Field>
              <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.09em] text-gray-400">Tax Breakdown</p>
                  <GhostButton onClick={() => setOriginalTaxes((t) => [...t, { taxCode: "", amount: "" }])}>
                    <Plus size={13} /> Add Tax
                  </GhostButton>
                </div>
                <div className="grid grid-cols-[1fr_140px_28px] gap-2 mb-1">
                  <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400">Tax Code</span>
                  <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400 text-right">Amount</span>
                  <span />
                </div>
                {originalTaxes.map((t, i) => (
                  <div key={i} className="grid grid-cols-[1fr_140px_28px] gap-2 mb-2 items-center">
                    <TextInput value={t.taxCode} onChange={(v) => setOriginalTaxes((r) => r.map((x, j) => (j === i ? { ...x, taxCode: v } : x)))} upper placeholder="YQ" />
                    <NumberInput value={t.amount} onChange={(v) => setOriginalTaxes((r) => r.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
                    <button onClick={() => setOriginalTaxes((r) => (r.length === 1 ? [{ taxCode: "", amount: "" }] : r.filter((_, j) => j !== i)))} className="p-1.5 text-gray-400 hover:text-red-600">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-3 border-t border-gray-100 pt-3">
                <SummaryLine label="Original Total Tax" value={fmtNumber(totals.originalTax)} />
                <SummaryLine label="Original Ticket Value" value={fmtNumber(totals.originalTicketValue)} bold />
              </div>
            </div>

            {/* Used card */}
            <div className="border border-gray-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-gray-900 uppercase">Used Fare</p>
                <span className="text-[9px] font-semibold uppercase tracking-wide text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-md">Flown / Utilized</span>
              </div>
              <Field label="Used Base Fare">
                <NumberInput value={form.usedBaseFare} onChange={(v) => set("usedBaseFare", v)} />
              </Field>
              <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.09em] text-gray-400">Tax Breakdown</p>
                  <GhostButton onClick={() => setUsedTaxes((t) => [...t, { taxCode: "", amount: "" }])}>
                    <Plus size={13} /> Add Tax
                  </GhostButton>
                </div>
                <div className="grid grid-cols-[1fr_140px_28px] gap-2 mb-1">
                  <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400">Tax Code</span>
                  <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400 text-right">Amount</span>
                  <span />
                </div>
                {usedTaxes.map((t, i) => (
                  <div key={i} className="grid grid-cols-[1fr_140px_28px] gap-2 mb-2 items-center">
                    <TextInput value={t.taxCode} onChange={(v) => setUsedTaxes((r) => r.map((x, j) => (j === i ? { ...x, taxCode: v } : x)))} upper placeholder="YQ" />
                    <NumberInput value={t.amount} onChange={(v) => setUsedTaxes((r) => r.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
                    <button onClick={() => setUsedTaxes((r) => (r.length === 1 ? [{ taxCode: "", amount: "" }] : r.filter((_, j) => j !== i)))} className="p-1.5 text-gray-400 hover:text-red-600">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-3 border-t border-gray-100 pt-3">
                <SummaryLine label="Used Total Tax" value={fmtNumber(totals.usedTax)} />
                <SummaryLine label="Used Ticket Value" value={fmtNumber(totals.usedTicketValue)} bold />
              </div>
            </div>
          </div>

          {/* Calculation summary */}
          <div className="mt-5 grid grid-cols-[1.2fr_1fr] gap-5 items-start">
            <div className="grid grid-cols-4 gap-4">
              <Field label="Airline Penalty">
                <NumberInput value={form.airlinePenalty} onChange={(v) => set("airlinePenalty", v)} />
              </Field>
              <Field label="Refund Service Fee">
                <NumberInput value={form.serviceFee} onChange={(v) => set("serviceFee", v)} />
              </Field>
              <Field label="Admin Charge">
                <NumberInput value={form.adminCharge} onChange={(v) => set("adminCharge", v)} />
              </Field>
              <Field label="BSP Refund Fee">
                <NumberInput value={form.bspFee} onChange={(v) => set("bspFee", v)} />
              </Field>
            </div>
            <div className="bg-gray-900 rounded-2xl p-5">
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase mb-3">Refund Calculation Summary</p>
              <div className="flex items-center justify-between py-[5px] border-b border-white/5">
                <span className="text-[11px] text-gray-400">Refund Base Fare</span>
                <span className="text-[12px] font-semibold font-mono text-white">LKR {fmtNumber(totals.refundBaseFare)}</span>
              </div>
              <div className="flex items-center justify-between py-[5px] border-b border-white/5">
                <span className="text-[11px] text-gray-400">Refund Tax</span>
                <span className="text-[12px] font-semibold font-mono text-white">LKR {fmtNumber(totals.refundTax)}</span>
              </div>
              <div className="flex items-center justify-between py-[5px] border-b border-white/5">
                <span className="text-[11px] text-gray-400">Total Deductions</span>
                <span className="text-[12px] font-semibold font-mono text-red-400">LKR {fmtNumber(totals.deductions)}</span>
              </div>
              <div className="border-t border-white/10 mt-3 pt-4">
                <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase">Total Refund</p>
                <p className="text-2xl font-semibold text-emerald-400 mt-1 tabular-nums">LKR {fmtNumber(totals.totalRefund)}</p>
                <p className="text-[11px] text-gray-400 mt-1">
                  Expected LKR {fmtNumber(n(form.expectedRefund))} · variance {fmtNumber(totals.totalRefund - n(form.expectedRefund))}
                </p>
              </div>
            </div>
          </div>
        </Section>

        {/* --------------------------------------------- 5 documents */}
        <Section index="5" title="Supporting Documents" subtitle="PDF, JPG, PNG, DOC, DOCX — e-ticket, cancellation notice, PNR history, waiver, approvals, BSP report" icon={<Upload size={16} />}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => fileRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl px-6 py-9 text-center cursor-pointer transition-colors ${
              dragOver ? "border-blue-400 bg-blue-50/60" : "border-gray-200 hover:border-blue-300 hover:bg-gray-50"
            }`}
          >
            <Upload size={22} className="mx-auto text-gray-400 mb-2" />
            <p className="text-[13px] font-medium text-gray-700">Drag &amp; drop documents here, or click to browse</p>
            <p className="text-[11px] text-gray-400 mt-1">Allowed: PDF · JPG · PNG · DOC · DOCX</p>
            <div className="flex items-center justify-center flex-wrap gap-1.5 mt-3">
              {DOC_CATEGORIES.slice(0, 6).map((c) => (
                <span key={c} className="text-[10px] text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-md">
                  {c}
                </span>
              ))}
            </div>
          </div>
          <input ref={fileRef} type="file" multiple accept={ALLOWED_TYPES.join(",")} className="hidden" onChange={(e) => addFiles(e.target.files)} />

          {documents.length > 0 && (
            <div className="mt-4 space-y-2">
              {documents.map((d, i) => (
                <div key={d.id ?? `new-${i}`} className="flex items-center gap-3 border border-gray-200 rounded-xl px-3.5 py-2.5">
                  <FileText size={15} className="text-gray-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-medium text-gray-900 truncate">{d.name}</p>
                    <p className="text-[10px] text-gray-400">{Math.max(1, Math.round(d.size / 1024))} KB</p>
                  </div>
                  <SelectInput
                    value={d.category}
                    onChange={(v) => setDocuments((docs) => docs.map((x, j) => (j === i ? { ...x, category: v } : x)))}
                    options={["Supporting Document", ...DOC_CATEGORIES]}
                    className="w-56"
                  />
                  {d.id && editingId ? (
                    <button onClick={() => openInNewTab(`/api/refunds/${editingId}/documents/${d.id}`)} className="p-1.5 text-gray-400 hover:text-blue-600" title="View">
                      <Eye size={15} />
                    </button>
                  ) : null}
                  <button onClick={() => setDocuments((docs) => docs.filter((_, j) => j !== i))} className="p-1.5 text-gray-400 hover:text-red-600" title="Delete">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>

        {/* --------------------------------------------- timeline */}
        <Section index="6" title="Refund Status Timeline" subtitle="Every stage stamped with time and responsible staff" icon={<Clock size={16} />}>
          <div className="overflow-x-auto pb-1">
            <div className="flex items-stretch gap-2 min-w-max">
              {STAGES.map((s, i) => {
                const stamp = timelineStamp(s.key);
                const done = stageIdx >= 0 && i <= stageIdx;
                const Icon = s.icon;
                return (
                  <div key={s.key} className="flex items-stretch gap-2">
                    <div className={`w-[150px] rounded-xl border px-3 py-3 ${done ? "border-blue-200 bg-gradient-to-b from-blue-50 to-violet-50" : "border-gray-200 bg-white"}`}>
                      <div className={`flex items-center gap-1.5 ${done ? "text-blue-700" : "text-gray-400"}`}>
                        <Icon size={14} />
                        <span className="text-[10px] font-semibold uppercase tracking-[0.06em] leading-tight">{s.label}</span>
                      </div>
                      <p className={`text-[10px] mt-2 ${done ? "text-gray-600" : "text-gray-300"}`}>
                        {stamp ? `${fmtDateShort(stamp.at.toISOString().slice(0, 10))} ${String(stamp.at.getHours()).padStart(2, "0")}:${String(stamp.at.getMinutes()).padStart(2, "0")}` : "Pending"}
                      </p>
                      <p className={`text-[10px] ${done ? "text-gray-500" : "text-gray-300"}`}>{stamp?.staff ?? "—"}</p>
                      {editingId && !done && (
                        <button onClick={() => action.mutate({ path: "status", body: { stage: s.key } })} className="mt-2 text-[10px] font-semibold text-blue-600 hover:text-blue-800">
                          Move here →
                        </button>
                      )}
                    </div>
                    {i < STAGES.length - 1 && <div className="self-center text-gray-300">→</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </Section>

        {/* --------------------------------------------- approval + finance */}
        <div className="grid grid-cols-2 gap-5">
          <Section index="7" title="Approval Panel" subtitle="Manager sign-off before the refund is filed" icon={<BadgeCheck size={16} />}>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Manager">
                <TextInput value={form.approvalManager} onChange={(v) => set("approvalManager", v)} placeholder="Manager name" />
              </Field>
              <Field label="Approval Status">
                <div className={`px-3 py-2 rounded-lg border text-[13px] font-medium ${statusChip(current?.approvalStatus === "Approved" ? "Manager Approved" : current?.approvalStatus === "Rejected" ? "Rejected" : "Pending Documents")}`}>
                  {current?.approvalStatus ?? "Pending"}
                </div>
              </Field>
              <Field label="Approval Date">
                <TextInput value={current?.approvalDate ? fmtDateShort(current.approvalDate) : "—"} onChange={() => {}} disabled />
              </Field>
              <Field label="Approved By">
                <TextInput value={current?.approvedBy ?? "—"} onChange={() => {}} disabled />
              </Field>
              <Field label="Comments" className="col-span-2">
                <TextInput value={form.approvalComments} onChange={(v) => set("approvalComments", v)} placeholder="Manager comments" />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4">
              <button
                onClick={() => requireSaved("approval") && action.mutate({ path: "approve", body: { manager: form.approvalManager || "Admin User", comments: form.approvalComments } })}
                className="flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold py-2.5 rounded-lg"
              >
                <CheckCircle2 size={14} /> Approve
              </button>
              <button
                onClick={() => requireSaved("rejection") && action.mutate({ path: "reject", body: { manager: form.approvalManager || "Admin User", comments: form.approvalComments } })}
                className="flex items-center justify-center gap-1.5 bg-red-500 hover:bg-red-600 text-white text-xs font-semibold py-2.5 rounded-lg"
              >
                <XCircle size={14} /> Reject
              </button>
              <button
                onClick={() => requireSaved("return") && action.mutate({ path: "return", body: { comments: form.approvalComments } })}
                className="flex items-center justify-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-semibold py-2.5 rounded-lg"
              >
                <Undo2 size={14} /> Return
              </button>
            </div>
          </Section>

          <Section index="8" title="Finance Section" subtitle="Numbers are generated automatically when the refund is issued and completed" icon={<Landmark size={16} />}>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Credit Note Number">
                <TextInput value={current?.creditNoteNumber ?? "Auto on issue"} onChange={() => {}} disabled mono />
              </Field>
              <Field label="Refund Voucher Number">
                <TextInput value={current?.refundVoucherNumber ?? "Auto on completion"} onChange={() => {}} disabled mono />
              </Field>
              <Field label="Journal Number">
                <TextInput value={current?.journalNumber ?? "Auto on posting"} onChange={() => {}} disabled mono />
              </Field>
              <Field label="Bank Reference">
                <TextInput value={form.bankReference} onChange={(v) => set("bankReference", v)} placeholder="Bank / BSP reference" mono />
              </Field>
              <Field label="Refund Date">
                <DateInput value={form.refundDate} onChange={(v) => set("refundDate", v)} />
              </Field>
              <Field label="Payment Method">
                <SelectInput value={form.paymentMethod} onChange={(v) => set("paymentMethod", v)} options={PAYMENT_METHODS} placeholder="-- Same as refund method --" />
              </Field>
              <Field label="Actual Refund Received (LKR)" className="col-span-2">
                <NumberInput value={form.actualRefund} onChange={(v) => set("actualRefund", v)} placeholder={fmtNumber(totals.totalRefund)} />
              </Field>
            </div>

            <div className="mt-4 border-t border-gray-100 pt-4">
              <p className="text-[9px] font-semibold uppercase tracking-[0.09em] text-gray-400 mb-2">Accounting Integration on Completion</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {ACCOUNTING_TARGETS.map((t) => (
                  <div key={t} className="flex items-center gap-1.5 text-[12px]">
                    <CheckCircle2 size={13} className={current?.postedToAccounts ? "text-emerald-500" : "text-gray-300"} />
                    <span className={current?.postedToAccounts ? "text-gray-700" : "text-gray-400"}>{t}</span>
                  </div>
                ))}
              </div>
              {current?.postedToAccounts ? (
                <p className="text-[11px] text-emerald-600 mt-2">Posted — voucher {current.refundVoucherNumber}, journal {current.journalNumber}.</p>
              ) : (
                <p className="text-[11px] text-gray-400 mt-2">Ledgers post automatically the moment the refund is marked Completed.</p>
              )}
            </div>
          </Section>
        </div>

        {/* --------------------------------------------- action bar */}
        <div className="sticky bottom-4 z-10 bg-white border border-gray-200 rounded-2xl px-4 py-3 flex items-center gap-2 flex-wrap shadow-[0_2px_14px_rgba(15,23,42,0.06)]">
          <GhostButton onClick={() => requireCoreFields() && save.mutate(undefined)}>
            <RotateCcw size={13} /> Save Draft
          </GhostButton>
          <GhostButton onClick={() => requireCoreFields() && (editingId ? action.mutate({ path: "submit" }) : save.mutate("Under Review"))}>
            <Send size={13} /> Submit for Approval
          </GhostButton>
          <GhostButton onClick={() => requireSaved("approval") && action.mutate({ path: "approve", body: { manager: form.approvalManager || "Admin User", comments: form.approvalComments } })}>
            <CheckCircle2 size={13} /> Approve Refund
          </GhostButton>
          <GhostButton onClick={() => requireSaved("rejection") && action.mutate({ path: "reject", body: { comments: form.approvalComments } })}>
            <XCircle size={13} /> Reject
          </GhostButton>
          <GhostButton onClick={() => requireSaved("credit note") && action.mutate({ path: "credit-note" })}>
            <FileText size={13} /> Generate Credit Note
          </GhostButton>
          <GhostButton onClick={() => openPdf("form", true)}>
            <Printer size={13} /> Print Refund Form
          </GhostButton>
          <GhostButton onClick={() => openPdf("form")}>
            <Download size={13} /> Download PDF
          </GhostButton>
          <GhostButton onClick={() => requireSaved("dispatch") && action.mutate({ path: "dispatch" })}>
            <Send size={13} /> Dispatch ACK
          </GhostButton>
          <GhostButton onClick={() => openPdf("acknowledgment")}>
            <Eye size={13} /> View Acknowledgment
          </GhostButton>
          <GhostButton onClick={() => openPdf("acknowledgment-customer")}>
            <Eye size={13} /> Acknowledgment (Customer Copy)
          </GhostButton>
          <GhostButton onClick={() => openPdf("acknowledgment-customer", true)}>
            <Printer size={13} /> Print Customer Copy
          </GhostButton>
          <GhostButton onClick={() => openPdf("credit-note")}>
            <Eye size={13} /> View Credit Note
          </GhostButton>
          <GhostButton onClick={() => openPdf("credit-note", true)}>
            <Printer size={13} /> Print Credit Note
          </GhostButton>
          <GhostButton onClick={clearForm}>
            <Eraser size={13} /> Clear Form
          </GhostButton>
          <div className="flex-1" />
          <AccentButton onClick={() => void completeAndPost()}>
            <CheckCircle2 size={14} /> Complete &amp; Post Refund
          </AccentButton>
        </div>

        {/* --------------------------------------------- register */}
        <section className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-gray-100">
            <div>
              <h2 className="text-[15px] font-semibold text-gray-900 tracking-tight">Refund Register</h2>
              <p className="text-[11px] text-gray-400 mt-0.5">{registerQuery.data?.total ?? 0} refund request(s)</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={filters.q}
                  onChange={(e) => {
                    setPage(1);
                    setFilters((f) => ({ ...f, q: e.target.value }));
                  }}
                  placeholder="Search refund, customer, ticket, PNR..."
                  className="w-72 border border-gray-200 rounded-lg pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <SelectInput
                value={filters.status}
                onChange={(v) => {
                  setPage(1);
                  setFilters((f) => ({ ...f, status: v }));
                }}
                options={["All", ...STAGES.map((s) => s.key), "Rejected", "Cancelled"]}
                className="w-44"
              />
              <SelectInput
                value={filters.refundType}
                onChange={(v) => {
                  setPage(1);
                  setFilters((f) => ({ ...f, refundType: v }));
                }}
                options={["All", ...REFUND_TYPES]}
                className="w-44"
              />
              <SelectInput
                value={filters.method}
                onChange={(v) => {
                  setPage(1);
                  setFilters((f) => ({ ...f, method: v }));
                }}
                options={["All", ...REFUND_METHODS]}
                className="w-40"
              />
              <DateInput value={filters.dateFrom} onChange={(v) => setFilters((f) => ({ ...f, dateFrom: v }))} className="w-36" />
              <DateInput value={filters.dateTo} onChange={(v) => setFilters((f) => ({ ...f, dateTo: v }))} className="w-36" />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-900">
                <tr>
                  <Th>Refund No</Th>
                  <Th>Request Date</Th>
                  <Th>Customer</Th>
                  <Th>Passenger</Th>
                  <Th>Ticket Number</Th>
                  <Th>Airline</Th>
                  <Th>Refund Type</Th>
                  <Th align="right">Expected Refund</Th>
                  <Th align="right">Actual Refund</Th>
                  <Th>Status</Th>
                  <Th>Prepared By</Th>
                  <Th>Approved By</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(registerQuery.data?.rows ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-5 py-10 text-center text-[12px] text-gray-400">
                      No refund requests yet. Fill the form above and save a draft.
                    </td>
                  </tr>
                ) : (
                  registerQuery.data!.rows.map((r) => (
                    <tr key={r.id} className={`hover:bg-gray-50 ${editingId === r.id ? "bg-blue-50/40" : ""}`}>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          title={`Open the complete record for ${r.refundNo}`}
                          onClick={() => setDetailId(r.id)}
                          className="font-mono text-[11px] font-semibold text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
                        >
                          {r.refundNo}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{fmtDateShort(r.requestDate)}</td>
                      <td className="px-3 py-2.5 text-gray-900">{r.customerName ?? "—"}</td>
                      <td className="px-3 py-2.5 text-gray-600">{r.passengerName ?? "—"}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-gray-600">{r.ticketNumber ?? "—"}</td>
                      <td className="px-3 py-2.5 text-gray-600">{r.validatingAirline ?? "—"}</td>
                      <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{r.refundType ?? "—"}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-gray-600">{fmtNumber(r.expectedRefund)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-600">{fmtNumber(r.actualRefund)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={`text-[10px] font-semibold px-2 py-1 rounded-md border ${statusChip(r.status)}`}>{r.status}</span>
                      </td>
                      <td className="px-3 py-2.5 text-gray-500">{r.preparedBy}</td>
                      <td className="px-3 py-2.5 text-gray-500">{r.approvedBy ?? "—"}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button title="View / Edit" onClick={() => loadRefund(r)} className="p-1.5 text-gray-400 hover:text-blue-600">
                            <Pencil size={14} />
                          </button>
                          <button
                            title="View PDF"
                            onClick={() => {
                              openInNewTab(`/api/refunds/${r.id}/pdf?doc=form`);
                              setError(null);
                              setNotice(`Opened ${r.refundNo} refund form PDF in a new tab.`);
                            }}
                            className="p-1.5 text-gray-400 hover:text-blue-600"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            title="Print"
                            onClick={() => void printFile(`/api/refunds/${r.id}/pdf?doc=form`, `${r.refundNo} refund form`)}
                            className="p-1.5 text-gray-400 hover:text-blue-600"
                          >
                            <Printer size={14} />
                          </button>
                          <button
                            title="Download PDF"
                            onClick={() => void downloadFile(`/api/refunds/${r.id}/pdf?doc=form`, `${r.refundNo}.pdf`)}
                            className="p-1.5 text-gray-400 hover:text-blue-600"
                          >
                            <Download size={14} />
                          </button>
                          <button
                            title="Dispatch acknowledgment"
                            disabled={rowAction.isPending}
                            onClick={() => {
                              if (!window.confirm(`Dispatch the refund acknowledgment for ${r.refundNo}?`)) return;
                              rowAction.mutate({ id: r.id, path: "dispatch", refundNo: r.refundNo });
                            }}
                            className="p-1.5 text-gray-400 hover:text-blue-600 disabled:opacity-40"
                          >
                            <Send size={14} />
                          </button>
                          <button
                            title="Cancel refund"
                            disabled={rowAction.isPending}
                            onClick={() => {
                              if (!window.confirm(`Cancel refund ${r.refundNo}? The record stays in the register with a Cancelled status.`)) return;
                              rowAction.mutate({ id: r.id, path: "cancel", refundNo: r.refundNo });
                            }}
                            className="p-1.5 text-gray-400 hover:text-amber-600 disabled:opacity-40"
                          >
                            <XCircle size={14} />
                          </button>
                          <button
                            title="Delete"
                            disabled={removeRefund.isPending}
                            onClick={() => {
                              if (!window.confirm(`Delete ${r.refundNo} permanently? This removes the refund and all its linked lines, documents and timeline entries. This action cannot be undone.`)) return;
                              removeRefund.mutate(r.id);
                            }}
                            className="p-1.5 text-gray-400 hover:text-red-600 disabled:opacity-40"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
            <p className="text-[11px] text-gray-400">
              Page {registerQuery.data?.page ?? 1} of {registerQuery.data?.pageCount ?? 1}
            </p>
            <div className="flex items-center gap-1.5">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={(registerQuery.data?.page ?? 1) <= 1} className="p-1.5 border border-gray-200 rounded-lg text-gray-500 disabled:opacity-40 hover:bg-gray-50">
                <ChevronLeft size={14} />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(registerQuery.data?.pageCount ?? 1, p + 1))}
                disabled={(registerQuery.data?.page ?? 1) >= (registerQuery.data?.pageCount ?? 1)}
                className="p-1.5 border border-gray-200 rounded-lg text-gray-500 disabled:opacity-40 hover:bg-gray-50"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </section>

        {/* --------------------------------------------- audit trail */}
        {current?.audit && current.audit.length > 0 && (
          <section className="bg-white border border-gray-200 rounded-2xl p-5">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-gray-900 uppercase mb-3">Audit Trail — {current.refundNo}</p>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {current.audit.map((a) => (
                <div key={a.id} className="flex items-start gap-3 text-[12px] border-b border-gray-100 pb-2 last:border-0">
                  <span className="text-gray-400 w-40 shrink-0">{new Date(a.createdAt).toLocaleString()}</span>
                  <span className="font-medium text-gray-900 w-44 shrink-0">{a.action}</span>
                  <span className="text-gray-600 flex-1">{a.detail}</span>
                  <span className="text-gray-400 shrink-0">
                    {a.performedBy}
                    {a.ipAddress ? ` · ${a.ipAddress}` : ""}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {detailId !== null && (
        <RefundRecordModal
          refundId={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(row) => {
            setDetailId(null);
            loadRefund(row);
          }}
        />
      )}
    </Layout>
  );
}
