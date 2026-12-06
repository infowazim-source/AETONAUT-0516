import { useEffect, useState } from "react";
import { Plus, X, Trash2, ChevronDown } from "lucide-react";
import {
  Field,
  NumberInput,
  SelectInput,
  TextInput,
  Section,
  CheckPill,
  AccentButton,
  GhostButton,
  DarkStat,
} from "./po-fields";
import { calcTicket, countSegments, n } from "../../lib/po-calc";
import { fmtNumber } from "../../lib/format";
import { COS_OPTIONS } from "../../types/index";
import {
  OTHER_OPTION,
  isOtherOption,
  PAX_TYPES,
  TICKET_STATUSES,
  emptyTaxLine,
  emptyTicket,
  type PoTicketItem,
} from "../../types/po";

const cellInput =
  "w-full border border-gray-200 rounded-md px-2 py-1.5 text-[12px] focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500";

/**
 * Dropdown that keeps its free-text escape hatch inside the very same cell —
 * picking "Other" swaps in an inline input, no extra column is created.
 */
function ComboCell({
  value,
  options,
  onChange,
  placeholder,
  mono,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
}) {
  const real = options.filter((o) => !isOtherOption(o));
  const otherLabel = options.find(isOtherOption) ?? OTHER_OPTION;
  const listed = real.includes(value);
  const [custom, setCustom] = useState(!listed && value !== "");

  useEffect(() => {
    if (listed) setCustom(false);
  }, [listed]);

  // Custom mode swaps the dropdown for a text box in the very same cell.
  if (custom || (!listed && value !== "")) {
    return (
      <div className="relative">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? "Type here..."}
          autoFocus={custom && value === ""}
          className={`${cellInput} ${mono ? "font-mono" : ""} border-blue-300 bg-blue-50/40 pr-6`}
        />
        <button
          type="button"
          title="Back to list"
          onClick={() => {
            onChange("");
            setCustom(false);
          }}
          className="absolute right-0.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-blue-500 hover:bg-blue-100"
        >
          <ChevronDown size={12} />
        </button>
      </div>
    );
  }

  return (
    <select
      value={listed ? value : ""}
      onChange={(e) => {
        if (e.target.value === "__other__") {
          onChange("");
          setCustom(true);
        } else {
          onChange(e.target.value);
        }
      }}
      className={cellInput}
    >
      {real.length === 0 && <option value="">—</option>}
      {real.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
      <option value="__other__">{otherLabel}</option>
    </select>
  );
}

/**
 * Commission amount is displayed with the SAME sign as the commission
 * percentage: +7% on 10,000 -> "+ 700.00", -1% -> "- 100.00".
 */
function signedMoney(v: number): string {
  if (v === 0) return "0.00";
  return `${v < 0 ? "-" : "+"} ${fmtNumber(Math.abs(v))}`;
}

/**
 * Airport-code sector mask: uppercases, strips non-letters and inserts a hyphen
 * after every third character. "cmbmaacmb" -> "CMB-MAA-CMB".
 */
function formatSector(raw: string): string {
  const letters = String(raw ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  return (letters.match(/.{1,3}/g) ?? []).join("-");
}

/**
 * Commission percentage cell: accepts a signed number and renders a live "%"
 * suffix inside the same box (7 -> "7 %", -5 -> "-5 %"). The stored value stays
 * a plain number so all downstream math is untouched.
 */
function PercentInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const clean = (raw: string) => raw.replace(/[^0-9.-]/g, "").replace(/(?!^)-/g, "");
  const negative = value.trim().startsWith("-");
  return (
    <div className="relative">
      <input
        value={value}
        onChange={(e) => onChange(clean(e.target.value))}
        placeholder="+/-"
        title="Commission percentage — accepts positive or negative values"
        className={`${cellInput} text-right tabular-nums pr-6 ${
          negative ? "text-red-600" : ""
        }`}
      />
      <span
        className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold ${
          value.trim() === "" ? "text-gray-300" : negative ? "text-red-500" : "text-gray-400"
        }`}
      >
        %
      </span>
    </div>
  );
}

export function TicketLedgerSection({
  tickets,
  setTickets,
  autoCopy,
  setAutoCopy,
  defaultGds,
}: {
  tickets: PoTicketItem[];
  setTickets: (v: PoTicketItem[]) => void;
  autoCopy: boolean;
  setAutoCopy: (v: boolean) => void;
  defaultGds?: string;
}) {
  const update = (i: number, patch: Partial<PoTicketItem>) =>
    setTickets(tickets.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));

  const addTicket = () => {
    const prev = tickets[tickets.length - 1];
    const base = emptyTicket();
    if (autoCopy && prev) {
      setTickets([
        ...tickets,
        {
          ...prev,
          passengerName: "",
          airline: "",
          documentNo: prev.documentNo ? String(Number(prev.documentNo) + 1) : "",
          taxLines: prev.taxLines.map((t) => ({ ...t })),
        },
      ]);
    } else {
      setTickets([
        ...tickets,
        // AL stays blank on every new row — entered manually per ticket.
        { ...base, airline: "", gds: defaultGds || "" },
      ]);
    }
  };

  const removeTicket = (i: number) => setTickets(tickets.filter((_, idx) => idx !== i));

  const calcs = tickets.map(calcTicket);
  const totals = {
    base: calcs.reduce((s, c) => s + c.baseFare, 0),
    comm: calcs.reduce((s, c) => s + c.commAmount, 0),
    net: calcs.reduce((s, c) => s + c.netFare, 0),
    tax: calcs.reduce((s, c) => s + c.tax, 0),
    markup: calcs.reduce((s, c) => s + c.markup, 0),
    total: calcs.reduce((s, c) => s + c.lineTotal, 0),
    segments: calcs.reduce((s, c) => s + c.segments, 0),
  };

  const grandTax = calcs.reduce((s, c) => s + c.taxLinesTotal, 0);
  const grandTaxComm = calcs.reduce((s, c) => s + c.taxCommTotal, 0);
  const grandNetTax = calcs.reduce((s, c) => s + c.netTaxTotal, 0);

  return (
    <>
      <Section
        index="3"
        title="Ticket Items Detailed Ledger"
        subtitle="Individual passenger ticketing and margin ledger allocation"
        actions={
          <>
            <CheckPill checked={autoCopy} onChange={setAutoCopy} label="Auto Copy Previous Row" />
            <GhostButton onClick={addTicket} className="border-blue-200 text-blue-700">
              <Plus size={13} /> Add Passenger Ticket
            </GhostButton>
          </>
        }
      >
        {tickets.length === 0 ? (
          <div className="text-center text-sm text-gray-400 py-10 border border-dashed border-gray-200 rounded-xl">
            No ticket rows yet — add the first passenger ticket.
          </div>
        ) : (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full text-[12px]" style={{ minWidth: 1570 }}>
              <thead>
                <tr className="text-left text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400 border-b border-gray-200">
                  <th className="py-2 pr-2 w-8">No.</th>
                  <th className="py-2 pr-2 w-24">Pax Type</th>
                  <th className="py-2 pr-2 w-16">AL Codes</th>
                  <th className="py-2 pr-2 w-32">Document No *</th>
                  <th className="py-2 pr-2 w-36">Sector</th>
                  <th className="py-2 pr-2 w-40">Passenger Name *</th>
                  <th className="py-2 pr-2 w-14">AL</th>
                  <th className="py-2 pr-2 w-28">COS</th>
                  <th className="py-2 pr-2 w-28 text-right">Base Fare</th>
                  <th className="py-2 pr-2 w-16 text-right">Com %</th>
                  <th className="py-2 pr-2 w-24 text-right">Com Amt</th>
                  <th className="py-2 pr-2 w-24 text-right">Net Fare</th>
                  <th className="py-2 pr-2 w-24 text-right">Tax (T/Tax)</th>
                  <th className="py-2 pr-2 w-28 text-right">Balance Payable</th>
                  <th className="py-2 pr-2 w-20 text-right">Void Fee</th>
                  <th className="py-2 pr-2 w-24 text-right">Markup</th>
                  <th className="py-2 pr-2 w-28 text-right">Total</th>
                  <th className="py-2 pr-2 w-24">Status</th>
                  <th className="py-2 w-10 text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t, i) => {
                  const c = calcs[i];
                  return (
                    <tr key={i} className="border-b border-gray-50">
                      <td className="py-2 pr-2 text-gray-500">{i + 1}</td>
                      <td className="py-2 pr-2">
                        <select
                          value={t.paxType}
                          onChange={(e) => update(i, { paxType: e.target.value })}
                          className={cellInput}
                        >
                          {PAX_TYPES.map((p) => (
                            <option key={p}>{p}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={t.alCode}
                          onChange={(e) => update(i, { alCode: e.target.value })}
                          className={`${cellInput} font-mono`}
                          placeholder="603"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={t.documentNo}
                          onChange={(e) => update(i, { documentNo: e.target.value })}
                          className={`${cellInput} font-mono`}
                          placeholder="0633213234"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={t.sector}
                          onChange={(e) => update(i, { sector: formatSector(e.target.value) })}
                          className={`${cellInput} font-mono text-blue-700`}
                          placeholder="CMB-DXB-CMB"
                          title={`${countSegments(t.sector)} flight segment${
                            countSegments(t.sector) === 1 ? "" : "s"
                          }`}
                        />
                      </td>

                      <td className="py-2 pr-2">
                        <input
                          value={t.passengerName}
                          onChange={(e) => update(i, { passengerName: e.target.value.toUpperCase() })}
                          className={cellInput}
                          placeholder="SURNAME/GIVEN"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={t.airline}
                          onChange={(e) =>
                            update(i, {
                              // AL code: up to 3 characters, letters and digits only.
                              airline: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3),
                            })
                          }
                          className={`${cellInput} font-mono uppercase`}
                          placeholder="UL"
                          maxLength={3}
                          inputMode="text"
                          pattern="[A-Za-z0-9]{1,3}"
                          title="Airline code — max 3 characters, letters and numbers only (e.g. UL, 6E, 603)"
                        />
                      </td>


                      <td className="py-2 pr-2">
                        <select
                          value={t.cos}
                          onChange={(e) => update(i, { cos: e.target.value })}
                          className={cellInput}
                        >
                          {COS_OPTIONS.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={String(t.baseFare ?? "")}
                          onChange={(e) => update(i, { baseFare: e.target.value.replace(/[^0-9.]/g, "") })}
                          className={`${cellInput} text-right tabular-nums`}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <PercentInput
                          value={String(t.commPercent ?? "")}
                          onChange={(v) => update(i, { commPercent: v })}
                        />
                      </td>
                      <td
                        className={`py-2 pr-2 text-right tabular-nums font-medium ${
                          c.commAmount < 0 ? "text-red-600" : "text-emerald-600"
                        }`}
                        title="Commission Amount = Base Fare × Commission %"
                      >
                        {signedMoney(c.commAmount)}
                      </td>
                      <td className="py-2 pr-2 text-right tabular-nums text-gray-900">{fmtNumber(c.netFare)}</td>
                      <td className="py-2 pr-2">
                        <input
                          value={c.taxLineCalcs.length > 0 ? fmtNumber(c.netTaxTotal) : String(t.tax ?? "")}
                          disabled={c.taxLineCalcs.length > 0}
                          onChange={(e) => update(i, { tax: e.target.value.replace(/[^0-9.]/g, "") })}
                          title={
                            c.taxLineCalcs.length > 0
                              ? `T/Tax Amount — tax lines ${fmtNumber(c.taxLinesTotal)} less Com % ${fmtNumber(c.taxCommTotal)}`
                              : "Total taxes & levies"
                          }
                          className={`${cellInput} text-right tabular-nums disabled:bg-gray-50 disabled:text-gray-500`}
                        />
                      </td>
                      <td className="py-2 pr-2 text-right tabular-nums text-gray-900">
                        {fmtNumber(c.balancePayable)}
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={String(t.voidFee ?? "")}
                          onChange={(e) => update(i, { voidFee: e.target.value.replace(/[^0-9.]/g, "") })}
                          className={`${cellInput} text-right tabular-nums text-red-600`}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          value={String(t.markup ?? "")}
                          onChange={(e) => {
                            // Markup may be negative (loss) — keep a single leading minus.
                            const raw = e.target.value.replace(/[^0-9.-]/g, "");
                            const neg = raw.trim().startsWith("-");
                            update(i, { markup: (neg ? "-" : "") + raw.replace(/-/g, "") });
                          }}
                          placeholder="+/-"
                          className={`${cellInput} text-right tabular-nums ${
                            Number(t.markup) < 0 ? "text-red-600" : "text-emerald-700"
                          }`}
                        />
                      </td>
                      <td className="py-2 pr-2 text-right tabular-nums font-semibold text-gray-900">
                        LKR {fmtNumber(c.lineTotal)}
                      </td>
                      <td className="py-2 pr-2">
                        <ComboCell
                          value={t.ticketStatus}
                          options={TICKET_STATUSES}
                          onChange={(v) => update(i, { ticketStatus: v })}
                          placeholder="Type status..."
                        />
                      </td>
                      <td className="py-2 text-center">
                        <button
                          onClick={() => removeTicket(i)}
                          className="text-gray-300 hover:text-red-600"
                          title="Remove ticket"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tickets.length > 0 && (
          <div className="mt-5 bg-gray-900 rounded-xl py-4 px-6 grid grid-cols-3 md:grid-cols-6 gap-4">
            <DarkStat label="Base Ticket Fare" value={`LKR ${fmtNumber(totals.base)}`} />
            <DarkStat
              label="Commission"
              value={`LKR ${signedMoney(totals.comm)}`}
              accent={totals.comm < 0 ? "text-red-400" : "text-emerald-400"}
            />
            <DarkStat label="Net Carrier Fare" value={`LKR ${fmtNumber(totals.net)}`} />
            <DarkStat label="Taxes Total" value={`LKR ${fmtNumber(totals.tax)}`} accent="text-violet-300" />
            <DarkStat
              label={totals.markup < 0 ? "Markup Loss" : "Markup Generated"}
              value={`${totals.markup < 0 ? "- " : "+ "}LKR ${fmtNumber(Math.abs(totals.markup))}`}
              accent={totals.markup < 0 ? "text-red-400" : "text-emerald-400"}
            />
            <DarkStat label="Segment Counter" value={`${totals.segments} SEG`} accent="text-blue-300" />
          </div>
        )}
      </Section>

      <Section
        index="4"
        title="Tax Lines breakdown"
        subtitle="Tax breakdown per passenger — each line's Com % is deducted from that tax to give its T/Tax Amount"
      >
        {tickets.length === 0 ? (
          <div className="text-center text-sm text-gray-400 py-8 border border-dashed border-gray-200 rounded-xl">
            Add a passenger ticket first to record its tax lines.
          </div>
        ) : (
          <div className="space-y-1">
            <div className="grid grid-cols-[100px_1fr_105px_65px_95px_95px_130px] gap-3 text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400 border-b border-gray-200 pb-2">
              <span>Pax #</span>
              <span>Tax Code</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Com%</span>
              <span className="text-right">Com/Amt</span>
              <span className="text-right">T/Tax Amt</span>
              <span className="text-right">Add Tax</span>
            </div>

            {tickets.map((t, ti) => {
              const c = calcs[ti];
              const addLine = () =>
                update(ti, { taxLines: [...(t.taxLines ?? []), emptyTaxLine()] });
              const updLine = (li: number, patch: any) =>
                update(ti, {
                  taxLines: t.taxLines.map((l, idx) => (idx === li ? { ...l, ...patch } : l)),
                });
              const delLine = (li: number) =>
                update(ti, { taxLines: t.taxLines.filter((_, idx) => idx !== li) });

              return (
                <div key={ti} className="py-3 border-b border-gray-100">
                  <div className="grid grid-cols-[100px_1fr_105px_65px_95px_95px_130px] gap-3 items-start">
                    <div>
                      <p className="text-[12px] font-semibold text-gray-900">#{ti + 1}</p>
                      <p className="text-[10px] text-gray-400 uppercase">
                        {t.passengerName || "TRAVELLER TBD"}
                      </p>
                    </div>
                    <div className="space-y-2">
                      {(t.taxLines ?? []).length === 0 ? (
                        <p className="text-[11px] text-gray-400 pt-1">No tax lines recorded.</p>
                      ) : (
                        t.taxLines.map((l, li) => (
                          <div key={li} className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-mono font-semibold px-2 py-1 rounded-md">
                              <input
                                value={l.taxCode}
                                onChange={(e) => updLine(li, { taxCode: e.target.value.toUpperCase() })}
                                placeholder="LK"
                                className="w-12 bg-transparent focus:outline-none uppercase"
                              />
                              <button onClick={() => delLine(li)} className="text-amber-500 hover:text-red-600">
                                <X size={11} />
                              </button>
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="space-y-2">
                      {t.taxLines.map((l, li) => (
                        <input
                          key={li}
                          value={String(l.amount ?? "")}
                          onChange={(e) => updLine(li, { amount: e.target.value.replace(/[^0-9.]/g, "") })}
                          className={`${cellInput} text-right tabular-nums`}
                        />
                      ))}
                      {t.taxLines.length > 0 && (
                        <p className="text-right text-[12px] font-semibold text-gray-900 border-t border-gray-200 pt-1.5">
                          {fmtNumber(c.taxLinesTotal)}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      {t.taxLines.map((l, li) => (
                        <PercentInput
                          key={li}
                          value={String(l.commPercent ?? "")}
                          onChange={(v) => updLine(li, { commPercent: v })}
                        />
                      ))}
                    </div>
                    <div className="space-y-2">
                      {t.taxLines.map((l, li) => (
                        <p
                          key={li}
                          className={`text-right text-[12px] py-1.5 tabular-nums font-medium ${
                            n(l.amount) * n(l.commPercent) < 0 ? "text-red-600" : "text-emerald-600"
                          }`}
                          title="Deducted from this tax line"
                        >
                          {signedMoney(c.taxLineCalcs[li]?.commAmount ?? 0)}
                        </p>
                      ))}
                    </div>
                    <div className="space-y-2">
                      {t.taxLines.map((l, li) => (
                        <p
                          key={li}
                          className="text-right text-[12px] py-1.5 tabular-nums font-medium text-gray-900"
                          title="T/Tax Amount = Tax − Com % on that tax line"
                        >
                          {fmtNumber(c.taxLineCalcs[li]?.netTax ?? 0)}
                        </p>
                      ))}
                      {t.taxLines.length > 0 && (
                        <p className="text-right text-[12px] font-semibold text-violet-700 border-t border-gray-200 pt-1.5 tabular-nums">
                          {fmtNumber(c.netTaxTotal)}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <AccentButton onClick={addLine}>
                        <Plus size={12} /> Add Tax Line
                      </AccentButton>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="grid grid-cols-[100px_1fr_105px_65px_95px_95px_130px] gap-3 bg-gray-50 rounded-lg px-3 py-3 mt-2">
              <span className="text-[11px] font-semibold text-gray-900 uppercase tracking-wide col-span-2">
                Grand Tax Total
              </span>
              <span className="text-right text-[12px] font-semibold tabular-nums">LKR {fmtNumber(grandTax)}</span>
              <span />
              <span className="text-right text-[12px] font-semibold tabular-nums text-emerald-600">
                LKR {fmtNumber(grandTaxComm)}
              </span>
              <span className="text-right text-[12px] font-semibold tabular-nums text-violet-700">
                LKR {fmtNumber(grandNetTax)}
              </span>
              <span />
            </div>
          </div>
        )}
      </Section>
    </>
  );
}
