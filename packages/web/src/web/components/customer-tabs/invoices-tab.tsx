import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { fmtMoney, statusColor } from "../../lib/format";
import { Download, FileText, Loader2, X } from "lucide-react";

export function InvoicesTab({ customerId }: { customerId: number }) {
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [downloading, setDownloading] = useState(false);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (dateFrom) p.set("dateFrom", dateFrom);
    if (dateTo) p.set("dateTo", dateTo);
    const s = p.toString();
    return s ? `?${s}` : "";
  }, [dateFrom, dateTo]);

  // Same live, date-filtered source as the Statement tab so status and totals agree.
  const query = useQuery({
    queryKey: ["customer-invoices", customerId, qs],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customerId}/invoice-statement${qs}`);
      if (!res.ok) throw new Error("Failed to load invoices");
      return res.json() as Promise<{ rows: any[] }>;
    },
  });

  const list = query.data?.rows ?? [];
  const visibleIds = useMemo(() => list.map((i: any) => Number(i.id)), [list]);
  const selectedVisible = useMemo(() => visibleIds.filter((id) => selected.includes(id)), [visibleIds, selected]);
  const allSelected = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;

  const toggleOne = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  const toggleAll = () => setSelected(allSelected ? [] : visibleIds);

  const downloadSelected = async () => {
    if (selectedVisible.length === 0 || downloading) return;
    setDownloading(true);
    try {
      const res = await fetch(`/api/invoices/bulk-pdf?ids=${selectedVisible.join(",")}`);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
      const single = list.find((i: any) => Number(i.id) === selectedVisible[0]);
      const fallback =
        selectedVisible.length === 1
          ? `Invoice_${single?.invoiceNumber ?? selectedVisible[0]}.pdf`
          : "Selected_Invoices.zip";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = match?.[1] ? decodeURIComponent(match[1]) : fallback;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const filtered = !!(dateFrom || dateTo);
  const inputCls = "border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs";

  return (
    <div className="space-y-3">
      <div className="bg-white border border-gray-200 rounded-2xl p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 tracking-wide mb-1">ISSUED FROM</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-gray-400 tracking-wide mb-1">ISSUED TO</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputCls} />
        </div>
        {filtered && (
          <button
            onClick={() => {
              setDateFrom("");
              setDateTo("");
            }}
            className="border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-medium px-3 py-2 rounded-lg"
          >
            Clear
          </button>
        )}
        <div className="flex-1" />
        <div className="text-[11px] text-gray-400">
          {list.length} invoice{list.length === 1 ? "" : "s"}
          {filtered ? " in range" : ""}
        </div>
      </div>

      {selectedVisible.length > 0 && (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-blue-200 bg-white px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-gradient-to-r from-blue-600 to-violet-600 px-2 text-[11px] font-semibold text-white tabular-nums">
              {selectedVisible.length}
            </span>
            <span className="text-xs font-medium text-gray-700">
              invoice{selectedVisible.length > 1 ? "s" : ""} selected
            </span>
            <span className="text-[11px] text-gray-400">
              {selectedVisible.length === 1
                ? "Downloads as Invoice_<No>.pdf"
                : "Each invoice downloads as its own PDF, bundled in Selected_Invoices.zip"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelected([])}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-500 hover:bg-gray-50"
            >
              <X size={13} /> Clear
            </button>
            <button
              onClick={downloadSelected}
              disabled={downloading}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              {downloading
                ? "Preparing…"
                : `Download ${selectedVisible.length} PDF${selectedVisible.length > 1 ? "s (ZIP)" : ""}`}
            </button>
          </div>
        </div>
      )}

      {query.isLoading && !query.data ? (
        <div className="p-8 text-sm text-gray-400">Loading...</div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={FileText}
          text={filtered ? "No invoices in this date range." : "No invoices linked to this customer yet."}
        />
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] text-gray-400 uppercase tracking-wide border-b border-gray-100">
                <th className="font-medium pl-5 pr-2 py-3 w-8">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    title={allSelected ? "Clear selection" : "Select all shown invoices"}
                    className="w-3.5 h-3.5 rounded border-gray-300 accent-blue-600 cursor-pointer"
                  />
                </th>
                <th className="font-medium px-5 py-3">Invoice No.</th>
                <th className="font-medium px-5 py-3">Issue Date</th>
                <th className="font-medium px-5 py-3">Due Date</th>
                <th className="font-medium px-5 py-3 text-right">Amount</th>
                <th className="font-medium px-5 py-3 text-right">Paid</th>
                <th className="font-medium px-5 py-3 text-right">Balance</th>
                <th className="font-medium px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.map((inv: any) => {
                const checked = selected.includes(Number(inv.id));
                return (
                  <tr key={inv.id} className={`border-b border-gray-50 hover:bg-gray-50 ${checked ? "bg-blue-50/60" : ""}`}>
                    <td className="pl-5 pr-2 py-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOne(Number(inv.id))}
                        className="w-3.5 h-3.5 rounded border-gray-300 accent-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <Link to={`/invoices/${inv.id}`} className="font-medium text-gray-900">
                        {inv.invoiceNumber}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-gray-600">{inv.issueDate}</td>
                    <td className="px-5 py-3 text-gray-600">{inv.dueDate}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{fmtMoney(inv.invoiceTotal)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{fmtMoney(inv.paymentsReceivedTotal)}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{fmtMoney(inv.balanceDue)}</td>
                    <td className="px-5 py-3">
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${statusColor(inv.status)}`}>
                        {inv.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, text }: { icon: any; text: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-10 flex flex-col items-center gap-3 text-sm text-gray-400">
      <Icon size={26} className="text-gray-300" />
      {text}
    </div>
  );
}
