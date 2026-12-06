import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  Banknote,
  Clock,
  Download,
  FileText,
  Landmark,
  Pencil,
  Plane,
  Printer,
  Receipt,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { fmtDateShort, fmtMoney, fmtNumber } from "../lib/format";
import { STAGES, statusChip, type Refund } from "../pages/refund-center";

/**
 * COMPLETE REFUND CASE RECORD
 * ---------------------------------------------------------------------------
 * The drill-down target for every clickable Refund No. in the Refund
 * Register. Unlike the compact edit form, this is a read-only, full-case
 * view: every field captured on the refund, its fare breakdown, documents,
 * stage timeline and audit trail — everything needed to review the case
 * without pulling it into the editor.
 */

function openInNewTab(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function RefundRecordModal({
  refundId,
  onClose,
  onEdit,
}: {
  refundId: number;
  onClose: () => void;
  onEdit?: (r: { id: number; refundNo: string }) => void;
}) {
  const query = useQuery({
    queryKey: ["refund-record", refundId],
    queryFn: async () => {
      const res = await fetch(`/api/refunds/${refundId}`);
      if (!res.ok) throw new Error("Refund not found");
      return res.json() as Promise<Refund>;
    },
  });

  const r = query.data;

  const print = () => {
    const win = window.open(`/api/refunds/${refundId}/pdf?doc=form`, "_blank");
    if (win)
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          /* the PDF viewer handles printing */
        }
      }, 1400);
  };

  const stageIdx = r ? STAGES.findIndex((s) => s.key === r.status) : -1;

  return (
    <div className="fixed inset-0 z-50 bg-gray-900/40 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-6">
      <div className="bg-white w-full max-w-6xl rounded-2xl border border-gray-200 shadow-xl my-4">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-gray-100 sticky top-0 bg-white rounded-t-2xl z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
              <Receipt size={18} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-gray-900 leading-tight font-mono">{r ? r.refundNo : "Refund Record"}</h2>
                {r && <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusChip(r.status)}`}>{r.status}</span>}
              </div>
              <p className="text-[11px] text-gray-400">
                {r ? `${r.passengerName ?? "—"} · ${r.ticketNumber ?? "—"} · complete refund case record` : "Loading refund case..."}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <X size={18} />
          </button>
        </div>

        {query.isLoading ? (
          <div className="p-12 text-center text-sm text-gray-400">Loading refund case...</div>
        ) : !r ? (
          <div className="p-12 text-center text-sm text-gray-400">This refund no longer exists — it may have been deleted.</div>
        ) : (
          <>
            <div className="p-6 space-y-5">
              {/* Money position */}
              <div className="grid grid-cols-4 gap-4">
                <Money label="Expected Refund" value={fmtMoney(r.expectedRefund)} />
                <Money label="Total Refund" value={fmtMoney(r.totalRefund)} tone="text-blue-600" />
                <Money label="Deductions" value={fmtMoney(r.deductions)} tone={r.deductions > 0.009 ? "text-red-600" : "text-gray-400"} />
                <Money
                  label="Actual Refund"
                  value={fmtMoney(r.actualRefund)}
                  tone={r.status === "Completed" ? "text-emerald-600" : "text-gray-400"}
                />
              </div>

              {/* Stage timeline */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                  <Clock size={13} className="text-gray-400" />
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Stage Timeline</span>
                </div>
                <div className="px-5 py-4 overflow-x-auto">
                  <div className="flex items-center min-w-max">
                    {STAGES.map((s, i) => {
                      const Icon = s.icon;
                      const done = i <= stageIdx;
                      const stamp = [...(r.timeline ?? [])].reverse().find((t) => t.stage === s.key);
                      return (
                        <div key={s.key} className="flex items-center">
                          <div className="flex flex-col items-center gap-1 w-24">
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center border ${
                                done ? "bg-gradient-to-br from-blue-600 to-violet-600 border-transparent text-white" : "bg-gray-50 border-gray-200 text-gray-300"
                              }`}
                            >
                              <Icon size={13} />
                            </div>
                            <span className={`text-[9px] text-center leading-tight ${done ? "text-gray-700 font-medium" : "text-gray-300"}`}>{s.label}</span>
                            {stamp && <span className="text-[8px] text-gray-400">{fmtDateShort(stamp.createdAt)}</span>}
                          </div>
                          {i < STAGES.length - 1 && <div className={`h-[2px] w-8 -mt-4 ${i < stageIdx ? "bg-blue-400" : "bg-gray-200"}`} />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-5">
                {/* Customer & contact */}
                <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                    <User size={13} className="text-gray-400" />
                    <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Customer &amp; Contact</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4">
                    <Detail label="Customer" value={r.customerName ?? "—"} strong />
                    <Detail label="Customer Type" value={r.customerType ?? "—"} />
                    <Detail label="Servicing Agent" value={r.servicingAgent ?? "—"} />
                    <Detail label="Contact Number" value={r.contactNumber ?? "—"} />
                    <Detail label="Email" value={r.email ?? "—"} />
                    <Detail label="Prepared By" value={r.preparedBy ?? "—"} />
                  </div>
                  {r.customerId && (
                    <div className="px-5 py-3 border-t border-gray-100 text-right">
                      <Link
                        href={`/customers?customer=${r.customerId}`}
                        className="text-[11px] font-medium text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
                      >
                        Open customer profile →
                      </Link>
                    </div>
                  )}
                </div>

                {/* Ticket & booking */}
                <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                    <Plane size={13} className="text-gray-400" />
                    <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Ticket &amp; Booking</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4">
                    <Detail label="Passenger" value={r.passengerName ?? "—"} strong />
                    <Detail label="Ticket Number" value={r.ticketNumber ?? "—"} mono />
                    <Detail label="Validating Airline" value={r.validatingAirline ?? "—"} />
                    <Detail label="Sector" value={r.sector ?? "—"} />
                    <Detail label="Class of Service" value={r.cos ?? "—"} />
                    <Detail label="Ticket Utilization" value={r.ticketUtilization ?? "—"} />
                    <Detail label="GDS PNR" value={r.gdsPnr ?? "—"} mono />
                    <Detail label="Airline PNR" value={r.airlinePnr ?? "—"} mono />
                    <Detail label="Ticket Issue Date" value={r.ticketIssueDate ? fmtDateShort(r.ticketIssueDate) : "—"} />
                    <Detail label="Outbound Date" value={r.outboundDate ? fmtDateShort(r.outboundDate) : "—"} />
                    <Detail label="Coupons to Refund" value={r.couponsToRefund ?? "—"} />
                    <Detail label="Conjunction Tickets" value={r.conjunctionTickets ?? "—"} />
                  </div>
                </div>

                {/* Refund request */}
                <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                    <FileText size={13} className="text-gray-400" />
                    <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Refund Request</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4">
                    <Detail label="Request Date" value={fmtDateShort(r.requestDate)} />
                    <Detail label="Refund Type" value={r.refundType ?? "—"} />
                    <Detail label="Filing Channel" value={r.filingChannel ?? "—"} />
                    <Detail label="Refund Method" value={r.refundMethod ?? "—"} />
                    <div className="col-span-2">
                      <Detail label="Refund Reason" value={r.refundReason ?? "—"} />
                    </div>
                    <div className="col-span-2">
                      <Detail label="Internal Remarks" value={r.internalRemarks ?? "—"} />
                    </div>
                  </div>
                </div>

                {/* Approval */}
                <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                    <ShieldCheck size={13} className="text-gray-400" />
                    <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Approval</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4">
                    <Detail label="Approval Manager" value={r.approvalManager ?? "—"} />
                    <Detail label="Approval Status" value={r.approvalStatus ?? "—"} />
                    <Detail label="Approval Date" value={r.approvalDate ? fmtDateShort(r.approvalDate) : "—"} />
                    <Detail label="Approved By" value={r.approvedBy ?? "—"} />
                    <div className="col-span-2">
                      <Detail label="Approval Comments" value={r.approvalComments ?? "—"} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Fare breakdown */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                  <Banknote size={13} className="text-gray-400" />
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Fare Breakdown &amp; BSP</span>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] text-gray-400 uppercase tracking-wide bg-gray-50/60 border-b border-gray-100">
                      <th className="font-medium px-5 py-2.5"> </th>
                      <th className="font-medium px-5 py-2.5 text-right">Original</th>
                      <th className="font-medium px-5 py-2.5 text-right">Used</th>
                      <th className="font-medium px-5 py-2.5 text-right">Refundable</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-gray-50">
                      <td className="px-5 py-2.5 text-gray-500">Base Fare</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{fmtNumber(r.originalBaseFare)}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{fmtNumber(r.usedBaseFare)}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums font-medium text-blue-600">{fmtNumber(r.refundBaseFare)}</td>
                    </tr>
                    <tr className="border-b border-gray-50">
                      <td className="px-5 py-2.5 text-gray-500">Tax</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{fmtNumber(r.originalTax)}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{fmtNumber(r.usedTax)}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums font-medium text-blue-600">{fmtNumber(r.refundTax)}</td>
                    </tr>
                    <tr className="border-b border-gray-100 bg-gray-50/40">
                      <td className="px-5 py-2.5 font-medium text-gray-900">Ticket Value</td>
                      <td className="px-5 py-2.5 text-right tabular-nums font-medium">{fmtNumber(r.originalTicketValue)}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums font-medium">{fmtNumber(r.usedTicketValue)}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums font-semibold text-blue-600">{fmtNumber(r.refundBaseFare + r.refundTax)}</td>
                    </tr>
                  </tbody>
                </table>
                {r.originalTaxes && r.originalTaxes.length > 0 && (
                  <div className="px-5 py-3 border-t border-gray-100 grid grid-cols-2 gap-6">
                    <div>
                      <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1.5">Original Tax Lines</div>
                      {r.originalTaxes.map((t) => (
                        <div key={t.id} className="flex items-center justify-between text-[11px] py-0.5">
                          <span className="text-gray-500">{t.taxCode}</span>
                          <span className="tabular-nums text-gray-700">{fmtNumber(t.amount)}</span>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1.5">Used Tax Lines</div>
                      {(r.usedTaxes ?? []).map((t) => (
                        <div key={t.id} className="flex items-center justify-between text-[11px] py-0.5">
                          <span className="text-gray-500">{t.taxCode}</span>
                          <span className="tabular-nums text-gray-700">{fmtNumber(t.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="px-5 py-4 border-t border-gray-100 grid grid-cols-4 gap-x-6 gap-y-3">
                  <Detail label="Airline Penalty" value={fmtNumber(r.airlinePenalty)} mono />
                  <Detail label="Service Fee" value={fmtNumber(r.serviceFee)} mono />
                  <Detail label="Admin Charge" value={fmtNumber(r.adminCharge)} mono />
                  <Detail label="BSP Fee" value={fmtNumber(r.bspFee)} mono />
                </div>
                <div className="px-5 py-3 border-t border-gray-900 bg-gray-50 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Total Refund</span>
                  <span className="text-sm font-semibold tabular-nums text-blue-700">{fmtMoney(r.totalRefund)}</span>
                </div>
              </div>

              {/* Accounting / posting */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                  <Landmark size={13} className="text-gray-400" />
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Accounting &amp; Posting</span>
                </div>
                <div className="grid grid-cols-4 gap-x-6 gap-y-4 px-5 py-4">
                  <Detail label="Credit Note No." value={r.creditNoteNumber ?? "—"} mono />
                  <Detail label="Refund Voucher No." value={r.refundVoucherNumber ?? "—"} mono />
                  <Detail label="Journal No." value={r.journalNumber ?? "—"} mono />
                  <Detail label="Bank Reference" value={r.bankReference ?? "—"} mono />
                  <Detail label="Refund Date" value={r.refundDate ? fmtDateShort(r.refundDate) : "—"} />
                  <Detail label="Payment Method" value={r.paymentMethod ?? "—"} />
                  <Detail label="Actual Refund" value={fmtMoney(r.actualRefund)} strong />
                  <Detail label="Posted to Accounts" value={r.postedToAccounts ? "Yes" : "No"} strong />
                </div>
              </div>

              {/* Documents */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                  <FileText size={13} className="text-gray-400" />
                  <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Documents ({r.documents?.length ?? 0})</span>
                </div>
                {!r.documents || r.documents.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-gray-400">No documents attached to this refund case.</div>
                ) : (
                  <div className="divide-y divide-gray-50">
                    {r.documents.map((d) => (
                      <div key={d.id} className="flex items-center justify-between px-5 py-2.5">
                        <div>
                          <div className="text-xs font-medium text-gray-900">{d.name}</div>
                          <div className="text-[10px] text-gray-400">
                            {d.category} · {((d.size ?? 0) / 1024).toFixed(0)} KB
                          </div>
                        </div>
                        {d.id && (
                          <button
                            onClick={() => openInNewTab(`/api/refunds/${refundId}/documents/${d.id}`)}
                            className="text-[11px] font-medium text-blue-600 hover:text-violet-600 hover:underline underline-offset-2"
                          >
                            View / Download
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Audit trail */}
              {r.audit && r.audit.length > 0 && (
                <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2">
                    <Clock size={13} className="text-gray-400" />
                    <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide">Audit Trail</span>
                  </div>
                  <div className="px-5 py-3 space-y-2 max-h-56 overflow-y-auto">
                    {r.audit.map((a) => (
                      <div key={a.id} className="flex items-start gap-3 text-[11px] border-b border-gray-50 pb-2 last:border-0">
                        <span className="text-gray-400 w-36 shrink-0">{new Date(a.createdAt).toLocaleString()}</span>
                        <span className="font-medium text-gray-900 w-40 shrink-0">{a.action}</span>
                        <span className="text-gray-600 flex-1">{a.detail}</span>
                        <span className="text-gray-400 shrink-0">
                          {a.performedBy}
                          {a.ipAddress ? ` · ${a.ipAddress}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between sticky bottom-0 bg-white rounded-b-2xl">
              <div className="flex items-center gap-2">
                {onEdit && (
                  <button
                    onClick={() => onEdit({ id: r.id, refundNo: r.refundNo })}
                    className="flex items-center gap-1.5 border border-violet-200 text-violet-600 hover:bg-violet-50 text-xs font-medium px-3 py-2 rounded-xl"
                  >
                    <Pencil size={13} /> Edit Refund
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={print}
                  className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-600 text-xs font-medium px-3 py-2 rounded-xl"
                >
                  <Printer size={13} /> Print
                </button>
                <a
                  href={`/api/refunds/${refundId}/pdf?doc=form`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-red-600 text-xs font-medium px-3 py-2 rounded-xl"
                >
                  <Download size={13} /> PDF
                </a>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Money({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4">
      <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1.5">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone ?? "text-gray-900"}`}>{value}</div>
    </div>
  );
}

function Detail({ label, value, strong, mono }: { label: string; value: string; strong?: boolean; mono?: boolean }) {
  return (
    <div>
      <div className="text-[10px] font-medium text-gray-400 uppercase tracking-wide mb-1">{label}</div>
      <div className={`text-xs ${strong ? "font-semibold text-gray-900" : "text-gray-700"} ${mono ? "font-mono" : ""}`}>{value || "—"}</div>
    </div>
  );
}
