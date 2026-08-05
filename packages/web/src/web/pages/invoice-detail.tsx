import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { InvoicePreview } from "../components/invoice-preview";
import { Download, Printer, Mail, MessageCircle, Pencil, Eye } from "lucide-react";

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const [toast, setToast] = useState<string | null>(null);

  const invoiceQuery = useQuery({
    queryKey: ["invoice", params.id],
    queryFn: async () => (await api.invoices[":id"].$get({ param: { id: params.id } })).json(),
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const handleDownload = () => {
    window.open(`/api/invoices/${params.id}/pdf`, "_blank");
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
        <InvoicePreview
          invoice={data.invoice}
          ticketItems={data.ticketItems}
          serviceItems={data.serviceItems}
          payments={data.payments}
          bankAccounts={data.bankAccounts}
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
