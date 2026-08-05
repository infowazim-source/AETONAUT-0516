import { fmtMoney, fmtNumber } from "../lib/format";
import type { TicketItem, ServiceItem, PaymentEntry } from "../types";

type BankAccount = {
  bankName: string;
  accountNumber: string;
  branch: string | null;
  swift: string | null;
};

export type PreviewInvoice = {
  invoiceNumber: string;
  poNumber: string | null;
  pnr: string | null;
  issueDate: string;
  dueDate: string;
  customerName: string;
  customerCompany?: string | null;
  ticketSubtotal: number;
  otherServicesTotal: number;
  invoiceTotal: number;
  paymentsReceivedTotal: number;
  balanceDue: number;
  cardSurchargeNote?: string | null;
};

function CardBadges() {
  return (
    <div className="flex items-center gap-1.5">
      <div className="w-9 h-6 rounded bg-[#1A1F71] flex items-center justify-center">
        <span className="text-white text-[7px] font-bold italic tracking-tight">VISA</span>
      </div>
      <div className="w-9 h-6 rounded bg-[#16171C] flex items-center justify-center relative">
        <span className="w-3 h-3 rounded-full bg-[#EB001B] -mr-1.5" />
        <span className="w-3 h-3 rounded-full bg-[#F79E1B] opacity-90" />
      </div>
      <div className="w-9 h-6 rounded bg-[#2E77BB] flex items-center justify-center">
        <span className="text-white text-[6.5px] font-bold tracking-tight">AMEX</span>
      </div>
    </div>
  );
}

export function InvoicePreview({
  invoice,
  ticketItems,
  serviceItems,
  payments,
  bankAccounts,
}: {
  invoice: PreviewInvoice;
  ticketItems: TicketItem[];
  serviceItems: ServiceItem[];
  payments: PaymentEntry[];
  bankAccounts: BankAccount[];
}) {
  return (
    <div
      id="invoice-print-area"
      className="bg-white text-black mx-auto shadow-sm border border-gray-200"
      style={{ width: "210mm", minHeight: "297mm", padding: "14mm", fontSize: "8.5pt" }}
    >
      {/* Header */}
      <div className="flex justify-between items-start pb-3 border-b border-gray-200">
        <div>
          <div className="text-xl font-bold tracking-wide text-gray-900">AERONAUT TRAVELS</div>
          <div className="text-[8px] font-medium text-gray-500 tracking-widest mt-1">
            YOUR INTERNATIONAL TRAVEL PARTNER
          </div>
        </div>
        <div className="text-3xl font-bold text-gray-900 tracking-wide">INVOICE.</div>
      </div>

      {/* Info bar */}
      <div className="grid grid-cols-5 gap-2 py-3 border-b border-gray-200">
        {[
          ["INVOICE NO.", invoice.invoiceNumber],
          ["ISSUE DATE", invoice.issueDate],
          ["DUE DATE", invoice.dueDate],
          ["PO NUMBER", invoice.poNumber || "-"],
          ["PNR", invoice.pnr || "-"],
        ].map(([label, value]) => (
          <div key={label}>
            <div className="text-[6.5px] font-semibold text-gray-400 tracking-wide mb-0.5">{label}</div>
            <div className="text-[9px] font-bold text-gray-900">{value}</div>
          </div>
        ))}
      </div>

      {/* Bill To / Balance Due */}
      <div className="flex justify-between items-start py-4">
        <div>
          <div className="text-[7px] font-semibold text-gray-400 tracking-wide mb-1">BILL TO</div>
          <div className="text-[11px] font-bold text-gray-900">{invoice.customerName}</div>
          {invoice.customerCompany && (
            <div className="text-[7.5px] text-gray-500 mt-0.5">{invoice.customerCompany}</div>
          )}
        </div>
        <div className="text-right">
          <div className="text-[7px] font-semibold text-gray-400 tracking-wide mb-1">BALANCE DUE</div>
          <div className="text-xl font-bold text-red-600">{fmtMoney(invoice.balanceDue)}</div>
        </div>
      </div>

      {/* Items table */}
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-gray-300">
            <th className="text-left font-semibold text-[6.8px] text-gray-500 tracking-wide py-2 px-1 w-[38%]">
              ITEM DESCRIPTION
            </th>
            <th className="text-left font-semibold text-[6.8px] text-gray-500 tracking-wide py-2 px-1 w-[24%]">
              PASSENGER / NAME
            </th>
            <th className="text-left font-semibold text-[6.8px] text-gray-500 tracking-wide py-2 px-1 w-[22%]">
              SECTOR / DETAILS
            </th>
            <th className="text-right font-semibold text-[6.8px] text-gray-500 tracking-wide py-2 px-1 w-[16%]">
              TOTAL (LKR)
            </th>
          </tr>
        </thead>
        <tbody>
          {ticketItems.map((item, idx) => (
            <tr key={`t-${idx}`} className="border-b border-gray-100">
              <td className="py-2.5 px-1 align-top">
                <div className="text-[8px] font-bold text-gray-900">
                  {item.pnr} {item.ticketNo ? `| ${item.ticketNo}` : ""}
                </div>
                <div className="text-[7px] text-gray-500 mt-0.5">
                  Airline: {item.airline || "-"} | COS: {item.cos || "-"}
                </div>
              </td>
              <td className="py-2.5 px-1 align-top text-[7.8px] text-gray-800">{item.passengerName}</td>
              <td className="py-2.5 px-1 align-top text-[7.8px] text-gray-800">{item.sector || "-"}</td>
              <td className="py-2.5 px-1 align-top text-right text-[8px] font-bold text-gray-900">
                {fmtNumber(item.total)}
              </td>
            </tr>
          ))}
          {serviceItems.map((item, idx) => (
            <tr key={`s-${idx}`} className="border-b border-gray-100">
              <td className="py-2.5 px-1 align-top">
                <div className="text-[8px] font-bold text-gray-900">
                  {item.serviceType} — {item.description}
                </div>
                {item.detail && <div className="text-[7px] text-gray-500 mt-0.5">{item.detail}</div>}
              </td>
              <td className="py-2.5 px-1 align-top text-[7.8px] text-gray-800">{item.passengerName || "-"}</td>
              <td className="py-2.5 px-1 align-top text-[7.8px] text-gray-800">{item.serviceType}</td>
              <td className="py-2.5 px-1 align-top text-right text-[8px] font-bold text-gray-900">
                {fmtNumber(item.total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex justify-end pt-2 mt-1">
        <div className="text-[8px] font-semibold text-gray-500 tracking-wide mr-4">SUBTOTAL</div>
        <div className="text-[9px] font-bold text-gray-900">{fmtNumber(invoice.invoiceTotal)}</div>
      </div>

      {/* Footer split */}
      <div className="flex justify-between mt-6 gap-8">
        <div className="w-[55%]">
          <div className="text-[8px] font-bold text-gray-900 mb-2">Payment Details</div>
          <CardBadges />
          <div className="text-[6.8px] text-gray-500 mt-2 mb-2 leading-relaxed">
            All credit card payments carry an additional charge:{" "}
            {invoice.cardSurchargeNote || "Visa & MasterCard +3.5% | AMEX +4% on the full amount."}
          </div>
          <div className="text-[6.8px] font-semibold text-gray-800 mb-3">
            All cheques should be drawn in favour of "Aeronaut Travels (Pvt) Ltd."
          </div>
          <div className="flex gap-2">
            {bankAccounts.map((bank, idx) => (
              <div key={idx} className="flex-1 border border-gray-300 rounded p-2">
                <div className="text-[7px] font-bold text-gray-900 mb-0.5">{bank.bankName}</div>
                <div className="text-[6.8px] text-gray-600">{bank.accountNumber}</div>
                <div className="text-[6.8px] text-gray-600">Branch: {bank.branch}</div>
                <div className="text-[6.8px] font-semibold text-gray-800">
                  {idx === 0 ? "Nations Trust Bank PLC" : "Commercial Bank"}
                </div>
                <div className="text-[6.8px] text-gray-600">SWIFT: {bank.swift}</div>
              </div>
            ))}
          </div>

          {payments.length > 0 && (
            <div className="mt-4">
              <div className="text-[7.5px] font-bold text-emerald-600 tracking-wide mb-1.5">PAYMENTS RECEIVED</div>
              {payments.map((p, idx) => (
                <div key={idx} className="text-[7px] mb-1 flex items-center gap-2">
                  <span className="font-bold text-gray-900">{p.method.toUpperCase()}</span>
                  <span className="font-semibold text-emerald-600">{fmtMoney(p.amount)}</span>
                  <span className="text-gray-400">on {p.date}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="w-[38%]">
          <div className="space-y-2">
            <TotalRow label="Ticket Subtotal" value={fmtMoney(invoice.ticketSubtotal)} />
            <TotalRow label="Other Services" value={fmtMoney(invoice.otherServicesTotal)} />
            <TotalRow label="Invoice Total" value={fmtMoney(invoice.invoiceTotal)} bold />
            <TotalRow
              label="Payments Received"
              value={`− ${fmtMoney(invoice.paymentsReceivedTotal)}`}
              valueClass="text-emerald-600"
            />
            <div className="border-t border-gray-300 pt-2 flex items-center justify-between">
              <span className="text-[8px] font-bold text-gray-900">Balance Due</span>
              <span className="text-[10px] font-bold text-red-600">{fmtMoney(invoice.balanceDue)}</span>
            </div>
          </div>

          <div className="mt-14 flex flex-col items-end">
            <div className="w-36 border-t border-gray-400 mb-1.5" />
            <div className="text-[7px] font-semibold text-gray-800">Authorised Signatory</div>
            <div className="text-[7px] text-gray-500">Aeronaut Travels (Pvt) Ltd</div>
          </div>
        </div>
      </div>

      <div className="text-center mt-10 mb-3">
        <div className="text-[8.5px] font-bold text-gray-900 tracking-[0.15em]">THANK YOU FOR YOUR BUSINESS</div>
      </div>

      <div className="grid grid-cols-4 gap-4 border-t border-gray-200 pt-2.5">
        {[
          ["ADDRESS", "759/1/1 Kanthi Mawatha, Hunupitiya, Wattala"],
          ["PHONE", "+94 114 27 37 27"],
          ["EMAIL", "aeronauttravels@gmail.com"],
          ["WEB", "www.aeronautravels.lk"],
        ].map(([label, value]) => (
          <div key={label}>
            <div className="text-[5.5px] font-semibold text-gray-400 tracking-wide mb-0.5">{label}</div>
            <div className="text-[6.8px] text-gray-800">{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TotalRow({
  label,
  value,
  bold,
  valueClass,
}: {
  label: string;
  value: string;
  bold?: boolean;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[7.5px] text-gray-600">{label}</span>
      <span className={`text-[8px] ${bold ? "font-bold text-gray-900" : "font-semibold text-gray-800"} ${valueClass ?? ""}`}>
        {value}
      </span>
    </div>
  );
}
