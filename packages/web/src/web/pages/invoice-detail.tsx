import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { InvoicePreview } from "../components/invoice-preview";
import {
  Download,
  Printer,
  Mail,
  MessageCircle,
  Pencil,
  Eye,
  Link2,
  ArrowDownLeft,
  History,
} from "lucide-react";
import { fmtMoney, fmtNumber, fmtDateShort } from "../lib/format";
import { Link as WLink } from "wouter";

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const [toast, setToast] = useState<string | null>(null);
  const queryClient = useQueryClient();
  // Cache-busting key so the embedded PDF preview reloads after a toggle.
  const [pdfNonce, setPdfNonce] = useState(0);

  const invoiceQuery = useQuery({
    queryKey: ["invoice", params.id],
    queryFn: async () => (await api.invoices[":id"].$get({ param: { id: params.id } })).json(),
  });

  const toggleBroughtForward = useMutation({
    mutationFn: async (show: boolean) => {
      const res = await fetch(`/api/invoices/${params.id}/brought-forward`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ show }),
      });
      if (!res.ok) throw new Error("Could not save the Balance Brought Forward setting.");
      return res.json();
    },
    onSuccess: async (_data, show) => {
      await queryClient.invalidateQueries({ queryKey: ["invoice", params.id] });
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
      setPdfNonce((n) => n + 1);
      showToast(
        show
          ? "Balance Brought Forward is now shown on this invoice."
          : "Balance Brought Forward is now hidden from this invoice."
      );
    },
    onError: (err: any) => showToast(err?.message ?? "Save failed."),
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const handleDownload = () => {
    window.open(`/api/invoices/${params.id}/pdf?v=${pdfNonce}`, "_blank");
  };

  const handlePrint = () => {
    const printContents = document.getElementById("invoice-print-area")?.outerHTML;
    if (!printContents) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`<html><head><title>Invoice</title>
      <style>
        @page { size: A4; margin: 0; }
        body { margin: 0; font-family: Helvetica, Arial, sans-serif; }
      </style>
    </head><body>${printContents}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
    }, 400);
  };

  if (invoiceQuery.isLoading) {
    return (
      <Layout>
        <PageHeader title="Invoice" />
        <div className="p-8 text-sm text-gray-400">Loading...</div>
      </Layout>
    );
  }

  if (!invoiceQuery.data || (invoiceQuery.data as any).error) {
    return (
      <Layout>
        <PageHeader title="Invoice" />
        <div className="p-8 text-sm text-gray-400">Invoice not found.</div>
      </Layout>
    );
  }

  const data = invoiceQuery.data as any;

  return (
    <Layout>
      <PageHeader
        title={data.invoice.invoiceNumber}
        subtitle={`Issued ${data.invoice.issueDate} · Due ${data.invoice.dueDate}`}
        actions={
          <div className="flex items-center gap-2">
            <Link
              to={`/invoices/${params.id}/edit`}
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-3.5 py-2 rounded-lg"
            >
              <Pencil size={15} /> Edit
            </Link>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-3.5 py-2 rounded-lg"
            >
              <Printer size={15} /> Print
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-sm font-medium px-3.5 py-2 rounded-lg"
            >
              <Download size={15} /> Download PDF
            </button>
            <button
              onClick={() => showToast("Email sending coming soon — connect an email provider to enable this.")}
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-3.5 py-2 rounded-lg"
            >
              <Mail size={15} /> Email
            </button>
            <button
              onClick={() => showToast("WhatsApp sending coming soon — connect WhatsApp Business API to enable this.")}
              className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-700 text-sm font-medium px-3.5 py-2 rounded-lg"
            >
              <MessageCircle size={15} /> WhatsApp
            </button>
          </div>
        }
      />
      <div className="p-8 bg-[#F0F1F4]">
        <div className="flex items-center gap-2 text-xs text-gray-400 mb-4">
          <Eye size={14} /> Preview — matches printed / downloaded PDF exactly
        </div>
        <BroughtForwardBar
          invoice={data.invoice}
          broughtForward={data.broughtForward}
          saving={toggleBroughtForward.isPending}
          onToggle={(show) => toggleBroughtForward.mutate(show)}
        />

        <InvoicePreview
          key={`preview-${pdfNonce}`}
          invoice={data.invoice}
          broughtForward={data.broughtForward}
          ticketItems={data.ticketItems}
          baggageItems={data.baggageItems}
          serviceItems={data.serviceItems}
          payments={data.payments}
          linkedPayments={data.linkedPayments}
          bankAccounts={data.bankAccounts}
        />

        <PaymentsReceivedLedger
          rows={data.linkedPayments ?? []}
          total={data.invoice.paymentsReceivedTotal}
          balanceDue={data.invoice.balanceDue}
        />
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 bg-gray-900 text-white text-sm px-4 py-3 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </Layout>
  );
}

/**
 * BALANCE BROUGHT FORWARD control bar — sits directly above the invoice/PDF preview
 * and flips invoices.show_brought_forward for this invoice only.
 */
function BroughtForwardBar({
  invoice,
  broughtForward,
  saving,
  onToggle,
}: {
  invoice: any;
  broughtForward?: { rows: any[]; total: number; count: number };
  saving: boolean;
  onToggle: (show: boolean) => void;
}) {
  const count = broughtForward?.count ?? 0;
  const total = broughtForward?.total ?? 0;
  const shown = invoice.showBroughtForward === true;
  const effective = shown && count > 0;

  return (
    <div className="max-w-[210mm] mx-auto mb-4 bg-white border border-gray-200 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-6">
      <div className="flex items-center gap-2.5 min-w-0">
        <History size={15} className="text-blue-600 shrink-0" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-600">
            Balance Brought Forward
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5 truncate">
            {count === 0 ? (
              "No earlier unpaid invoices for this client — nothing to carry forward."
            ) : (
              <>
                {count} earlier unpaid {count === 1 ? "invoice" : "invoices"} ·{" "}
                <span className="font-semibold text-gray-900">{fmtMoney(total)}</span>{" "}
                {effective ? "included in Total Balance Due" : "excluded from this invoice"}
              </>
            )}
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={() => onToggle(!shown)}
        title={shown ? "Hide the brought-forward block on this invoice" : "Show the brought-forward block on this invoice"}
        className="flex items-center gap-2.5 shrink-0 disabled:opacity-50"
      >
        <span
          className={`text-[10px] font-semibold uppercase tracking-[0.09em] ${
            shown ? "text-blue-700" : "text-gray-400"
          }`}
        >
          {saving ? "Saving…" : shown ? "Shown" : "Hidden"}
        </span>
        <span
          className={`relative w-11 h-6 rounded-full transition-colors ${
            shown ? "bg-gradient-to-r from-blue-600 to-violet-600" : "bg-gray-200"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
              shown ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </span>
      </button>
    </div>
  );
}

type LinkedPaymentRow = {
  key: string;
  paymentNumber: string | null;
  documentNumber: string | null;
  date: string;
  method: string;
  bank: string | null;
  reference: string | null;
  amount: number;
  source: string;
  sourceLabel: string;
  receiptId: number | null;
  cashbookEntryId: number | null;
};

const sourceTone: Record<string, string> = {
  Receipt: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Cash Register": "bg-blue-50 text-blue-700 border-blue-200",
  Invoice: "bg-violet-50 text-violet-700 border-violet-200",
  "Purchase Order": "bg-gray-100 text-gray-600 border-gray-200",
};

/**
 * Every credit against this invoice, wherever it was captured: the invoice
 * itself, the purchase order, Payments & Receipts set-offs, or the Daily Cash
 * Flow register.
 */
function PaymentsReceivedLedger({
  rows,
  total,
  balanceDue,
}: {
  rows: LinkedPaymentRow[];
  total: number;
  balanceDue: number;
}) {
  return (
    <div className="max-w-[210mm] mx-auto mt-6 bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-blue-50 to-violet-50 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <Link2 size={15} className="text-blue-600" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-600">
            Payments Received — Linked Records
          </span>
        </div>
        <div className="flex items-center gap-5 text-[11px]">
          <span className="text-gray-500">
            Received <span className="font-semibold text-emerald-700">{fmtMoney(total)}</span>
          </span>
          <span className="text-gray-500">
            Balance Due <span className="font-semibold text-red-600">{fmtMoney(balanceDue)}</span>
          </span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-gray-400">
          No payments linked to this invoice yet. Record one in Payments &amp; Receipts or the Daily Cash
          Flow register and it will appear here automatically.
        </div>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-900 text-white text-left">
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide">Payment No.</th>
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide">Document</th>
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide">Date</th>
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide">Method</th>
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide">Bank / Account</th>
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide">Reference</th>
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide">Source</th>
              <th className="px-4 py-2.5 text-[9px] font-semibold uppercase tracking-wide text-right">
                Amount (LKR)
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-gray-100">
                <td className="px-4 py-2.5 font-mono font-semibold text-gray-900">
                  {r.receiptId && r.paymentNumber ? (
                    <WLink
                      href={`/receipts?receipt=${r.receiptId}`}
                      title="Open the complete payment record"
                      className="text-blue-600 hover:text-violet-600 hover:underline"
                    >
                      {r.paymentNumber}
                    </WLink>
                  ) : (
                    r.paymentNumber || "-"
                  )}
                </td>
                <td className="px-4 py-2.5 font-mono text-gray-600">
                  {r.receiptId ? (
                    <WLink
                      href={`/receipts?receipt=${r.receiptId}`}
                      className="text-blue-600 hover:text-violet-600 hover:underline"
                    >
                      {r.documentNumber}
                    </WLink>
                  ) : r.cashbookEntryId ? (
                    <WLink href="/cash-flow" className="text-blue-600 hover:text-violet-600 hover:underline">
                      {r.documentNumber}
                    </WLink>
                  ) : (
                    r.documentNumber || "-"
                  )}
                </td>
                <td className="px-4 py-2.5 font-mono">{fmtDateShort(r.date)}</td>
                <td className="px-4 py-2.5 uppercase">{r.method}</td>
                <td className="px-4 py-2.5 text-gray-600">{r.bank || "-"}</td>
                <td className="px-4 py-2.5 font-mono text-gray-500">{r.reference || "-"}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`inline-block border px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      sourceTone[r.source] ?? "bg-gray-100 text-gray-600 border-gray-200"
                    }`}
                    title={r.sourceLabel}
                  >
                    {r.source}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-emerald-700">
                  <span className="inline-flex items-center gap-1">
                    <ArrowDownLeft size={12} className="text-emerald-600" />
                    {fmtNumber(r.amount)}
                  </span>
                </td>
              </tr>
            ))}
            <tr className="bg-gray-50 border-t-2 border-gray-900">
              <td className="px-4 py-2.5 font-bold text-gray-900" colSpan={7}>
                TOTAL PAYMENTS RECEIVED
              </td>
              <td className="px-4 py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                {fmtNumber(total)}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
