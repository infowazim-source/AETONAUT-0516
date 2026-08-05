import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Check } from "lucide-react";
import { fmtMoney, fmtDateShort, todayIso } from "../../lib/format";
import { Panel, DataTable, Pill, statusTone, InfoGrid, KpiCard } from "./hub-ui";
import { Field, TextInput, NumberInput, SelectInput, DateInput, AccentButton } from "../po/po-fields";
import {
  LEDGER_DOCUMENT_TYPES,
  REFUND_STATUSES,
  BSP_EVENT_TYPES,
  BSP_EVENT_STATUSES,
  DOCUMENT_CATEGORIES,
  SUPPLIER_PAYMENT_METHODS,
} from "../../types/supplier";

/* eslint-disable @typescript-eslint/no-explicit-any */

function useChildMutation(supplierId: number, path: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["supplier", supplierId] });
    qc.invalidateQueries({ queryKey: ["suppliers"] });
  };
  const create = useMutation({
    mutationFn: async (body: any) => {
      const res = await fetch(`/api/suppliers/${supplierId}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (rowId: number) => {
      await fetch(`/api/suppliers/${supplierId}/${path}/${rowId}`, { method: "DELETE" });
    },
    onSuccess: invalidate,
  });
  const patch = useMutation({
    mutationFn: async ({ rowId, body }: { rowId: number; body: any }) => {
      const res = await fetch(`/api/suppliers/${supplierId}/${path}/${rowId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return res.json();
    },
    onSuccess: invalidate,
  });
  return { create, remove, patch };
}

function DeleteBtn({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-gray-300 hover:text-red-600 p-1" title="Delete">
      <Trash2 size={14} />
    </button>
  );
}

/* ---------------- 1-3 Profile ---------------- */
export function ProfileTab({ data }: { data: any }) {
  const s = data.supplier;
  return (
    <div className="space-y-5">
      <Panel title="1. Basic Information">
        <InfoGrid
          items={[
            { label: "Supplier Name", value: s.name },
            { label: "Supplier Code", value: <span className="font-mono">{s.supplierCode}</span> },
            { label: "Supplier Type", value: s.supplierType },
            { label: "IATA / Airline Code", value: <span className="font-mono">{s.iataCode}</span> },
            { label: "Country", value: s.country },
            { label: "Currency", value: s.currency },
            { label: "Payment Terms", value: s.paymentTerms },
            { label: "Credit Days", value: `${s.creditDays} days` },
            { label: "Status", value: <Pill label={s.status} tone={statusTone(s.status)} /> },
          ]}
        />
      </Panel>
      <Panel title="2. Contact Information">
        <InfoGrid
          items={[
            { label: "Contact Person", value: s.contactPerson },
            { label: "Department", value: s.department },
            { label: "Mobile", value: s.mobile },
            { label: "Office Number", value: s.officeNumber },
            { label: "Email", value: s.email },
            { label: "Website", value: s.website },
            { label: "Emergency Contact", value: s.emergencyContact },
            { label: "Address", value: s.address },
          ]}
        />
      </Panel>
      <Panel title="3. Banking Information">
        <InfoGrid
          items={[
            { label: "Bank", value: s.bankName },
            { label: "Account Name", value: s.accountName },
            { label: "Account Number", value: <span className="font-mono">{s.accountNumber}</span> },
            { label: "Branch", value: s.branch },
            { label: "SWIFT", value: <span className="font-mono">{s.swift}</span> },
            { label: "IBAN", value: <span className="font-mono">{s.iban}</span> },
            { label: "Currency", value: s.bankCurrency },
            { label: "Payment Method", value: s.paymentMethod },
          ]}
        />
      </Panel>
    </div>
  );
}

/* ---------------- 6 Carrier Ledger ---------------- */
export function CarrierLedgerTab({ data, supplierId }: { data: any; supplierId: number }) {
  const { create, remove } = useChildMutation(supplierId, "ledger");
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState({
    date: todayIso(),
    documentType: "Adjustment",
    documentNumber: "",
    description: "",
    airline: "",
    debit: 0,
    credit: 0,
    status: "Posted",
  });

  const rows = data.carrierLedger as any[];
  const totalDebit = rows.reduce((a, r) => a + r.debit, 0);
  const totalCredit = rows.reduce((a, r) => a + r.credit, 0);

  return (
    <Panel
      title="6. Carrier Ledger"
      subtitle="Purchase orders, supplier bills, credit notes, refunds, payments, adjustments, debit notes, BSP settlement, ADM & ACM"
      actions={
        <AccentButton onClick={() => setOpen((o) => !o)}>
          <Plus size={14} /> Post Entry
        </AccentButton>
      }
    >
      {open && (
        <div className="border border-gray-200 rounded-xl p-4 mb-4 bg-gray-50/60">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Field label="Date">
              <DateInput value={row.date} onChange={(v) => setRow({ ...row, date: v })} />
            </Field>
            <Field label="Document">
              <SelectInput
                value={row.documentType}
                onChange={(v) => setRow({ ...row, documentType: v })}
                options={LEDGER_DOCUMENT_TYPES}
              />
            </Field>
            <Field label="Document No">
              <TextInput value={row.documentNumber} onChange={(v) => setRow({ ...row, documentNumber: v })} mono />
            </Field>
            <Field label="Airline">
              <TextInput value={row.airline} onChange={(v) => setRow({ ...row, airline: v })} />
            </Field>
            <Field label="Description" className="md:col-span-2">
              <TextInput value={row.description} onChange={(v) => setRow({ ...row, description: v })} />
            </Field>
            <Field label="Debit (LKR)">
              <NumberInput value={row.debit} onChange={(v) => setRow({ ...row, debit: Number(v) || 0 })} />
            </Field>
            <Field label="Credit (LKR)">
              <NumberInput value={row.credit} onChange={(v) => setRow({ ...row, credit: Number(v) || 0 })} />
            </Field>
          </div>
          <div className="flex justify-end mt-3">
            <AccentButton
              onClick={() => {
                create.mutate(row);
                setRow({ ...row, documentNumber: "", description: "", debit: 0, credit: 0 });
                setOpen(false);
              }}
            >
              <Check size={14} /> Post to Ledger
            </AccentButton>
          </div>
        </div>
      )}

      <DataTable
        rows={rows.length}
        empty="No ledger movements yet."
        columns={[
          { key: "date", label: "Date" },
          { key: "doc", label: "Document" },
          { key: "no", label: "Doc No" },
          { key: "desc", label: "Description" },
          { key: "air", label: "Airline" },
          { key: "debit", label: "Debit", align: "right" },
          { key: "credit", label: "Credit", align: "right" },
          { key: "bal", label: "Balance", align: "right" },
          { key: "status", label: "Status" },
          { key: "act", label: "" },
        ]}
      >
        {rows.map((r, i) => (
          <tr key={i} className="hover:bg-gray-50">
            <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[12px]">{fmtDateShort(r.date)}</td>
            <td className="px-3 py-2.5 whitespace-nowrap">{r.document}</td>
            <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[12px] text-gray-500">{r.documentNumber}</td>
            <td className="px-3 py-2.5 text-gray-600 max-w-[280px] truncate">{r.description}</td>
            <td className="px-3 py-2.5 whitespace-nowrap text-gray-500">{r.airline}</td>
            <td className="px-3 py-2.5 text-right tabular-nums">{r.debit ? r.debit.toLocaleString() : "—"}</td>
            <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
              {r.credit ? r.credit.toLocaleString() : "—"}
            </td>
            <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{r.balance.toLocaleString()}</td>
            <td className="px-3 py-2.5">
              <Pill label={r.status} tone={statusTone(r.status)} />
            </td>
            <td className="px-3 py-2.5 text-right">
              {String(r.source).startsWith("manual:") && (
                <DeleteBtn onClick={() => remove.mutate(Number(String(r.source).split(":")[1]))} />
              )}
            </td>
          </tr>
        ))}
      </DataTable>

      <div className="grid grid-cols-3 gap-4 mt-5 bg-gray-900 rounded-xl px-6 py-4">
        {[
          { l: "Total Debit", v: fmtMoney(totalDebit), c: "text-white" },
          { l: "Total Credit", v: fmtMoney(totalCredit), c: "text-emerald-400" },
          { l: "Closing Balance", v: fmtMoney(totalDebit - totalCredit), c: "text-amber-400" },
        ].map((x) => (
          <div key={x.l} className="text-center">
            <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-400 uppercase">{x.l}</p>
            <p className={`text-[13px] font-semibold font-mono mt-1 ${x.c}`}>{x.v}</p>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* ---------------- 7 Purchase History ---------------- */
export function PurchaseHistoryTab({ data }: { data: any }) {
  const rows = data.purchaseHistory as any[];
  return (
    <Panel title="7. Purchase History" subtitle="Purchase orders automatically matched to this supplier">
      <DataTable
        rows={rows.length}
        empty="No purchase orders raised against this supplier yet."
        columns={[
          { key: "po", label: "PO No" },
          { key: "inv", label: "Invoice" },
          { key: "date", label: "Date" },
          { key: "svc", label: "Service" },
          { key: "amt", label: "Amount", align: "right" },
          { key: "st", label: "Status" },
        ]}
      >
        {rows.map((r) => (
          <tr key={r.id} className="hover:bg-gray-50">
            <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-gray-900">{r.poNumber}</td>
            <td className="px-3 py-2.5 font-mono text-[12px] text-gray-500">{r.invoice}</td>
            <td className="px-3 py-2.5 font-mono text-[12px]">{fmtDateShort(r.date)}</td>
            <td className="px-3 py-2.5">{r.service}</td>
            <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtMoney(r.amount)}</td>
            <td className="px-3 py-2.5">
              <Pill label={r.status} tone={statusTone(r.status)} />
            </td>
          </tr>
        ))}
      </DataTable>
    </Panel>
  );
}

/* ---------------- 8 Payment History ---------------- */
export function PaymentsTab({ data, supplierId }: { data: any; supplierId: number }) {
  const { create, remove } = useChildMutation(supplierId, "payments");
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState({
    paymentDate: todayIso(),
    method: "Bank Transfer",
    bank: "",
    reference: "",
    amount: 0,
    remark: "",
  });
  const rows = data.payments as any[];
  return (
    <Panel
      title="8. Payment History"
      actions={
        <AccentButton onClick={() => setOpen((o) => !o)}>
          <Plus size={14} /> Record Payment
        </AccentButton>
      }
    >
      {open && (
        <div className="border border-gray-200 rounded-xl p-4 mb-4 bg-gray-50/60">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <Field label="Payment Date">
              <DateInput value={row.paymentDate} onChange={(v) => setRow({ ...row, paymentDate: v })} />
            </Field>
            <Field label="Method">
              <SelectInput
                value={row.method}
                onChange={(v) => setRow({ ...row, method: v })}
                options={SUPPLIER_PAYMENT_METHODS}
              />
            </Field>
            <Field label="Bank">
              <TextInput value={row.bank} onChange={(v) => setRow({ ...row, bank: v })} />
            </Field>
            <Field label="Reference">
              <TextInput value={row.reference} onChange={(v) => setRow({ ...row, reference: v })} mono />
            </Field>
            <Field label="Amount (LKR)">
              <NumberInput value={row.amount} onChange={(v) => setRow({ ...row, amount: Number(v) || 0 })} />
            </Field>
            <Field label="Remark">
              <TextInput value={row.remark} onChange={(v) => setRow({ ...row, remark: v })} />
            </Field>
          </div>
          <div className="flex justify-end mt-3">
            <AccentButton
              onClick={() => {
                create.mutate(row);
                setRow({ ...row, reference: "", amount: 0, remark: "" });
                setOpen(false);
              }}
            >
              <Check size={14} /> Save Payment
            </AccentButton>
          </div>
        </div>
      )}
      <DataTable
        rows={rows.length}
        empty="No payments recorded."
        columns={[
          { key: "d", label: "Payment Date" },
          { key: "m", label: "Method" },
          { key: "b", label: "Bank" },
          { key: "r", label: "Reference" },
          { key: "a", label: "Amount", align: "right" },
          { key: "x", label: "" },
        ]}
      >
        {rows.map((r) => (
          <tr key={r.id} className="hover:bg-gray-50">
            <td className="px-3 py-2.5 font-mono text-[12px]">{fmtDateShort(r.paymentDate)}</td>
            <td className="px-3 py-2.5">{r.method}</td>
            <td className="px-3 py-2.5 text-gray-500">{r.bank || "—"}</td>
            <td className="px-3 py-2.5 font-mono text-[12px] text-gray-500">{r.reference || "—"}</td>
            <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700">{fmtMoney(r.amount)}</td>
            <td className="px-3 py-2.5 text-right">
              <DeleteBtn onClick={() => remove.mutate(r.id)} />
            </td>
          </tr>
        ))}
      </DataTable>
    </Panel>
  );
}

/* ---------------- 9 Refund Ledger ---------------- */
export function RefundsTab({ data, supplierId }: { data: any; supplierId: number }) {
  const { create, remove, patch } = useChildMutation(supplierId, "refunds");
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState({
    refundNo: "",
    refundDate: todayIso(),
    ticketNumber: "",
    passenger: "",
    airline: "",
    amount: 0,
    status: "Filed",
  });
  const rows = data.refunds as any[];
  return (
    <Panel
      title="9. Refund Ledger"
      actions={
        <AccentButton onClick={() => setOpen((o) => !o)}>
          <Plus size={14} /> File Refund
        </AccentButton>
      }
    >
      {open && (
        <div className="border border-gray-200 rounded-xl p-4 mb-4 bg-gray-50/60">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Field label="Refund No">
              <TextInput value={row.refundNo} onChange={(v) => setRow({ ...row, refundNo: v })} upper mono />
            </Field>
            <Field label="Refund Date">
              <DateInput value={row.refundDate} onChange={(v) => setRow({ ...row, refundDate: v })} />
            </Field>
            <Field label="Ticket">
              <TextInput value={row.ticketNumber} onChange={(v) => setRow({ ...row, ticketNumber: v })} mono />
            </Field>
            <Field label="Passenger">
              <TextInput value={row.passenger} onChange={(v) => setRow({ ...row, passenger: v })} upper />
            </Field>
            <Field label="Airline">
              <TextInput value={row.airline} onChange={(v) => setRow({ ...row, airline: v })} />
            </Field>
            <Field label="Amount (LKR)">
              <NumberInput value={row.amount} onChange={(v) => setRow({ ...row, amount: Number(v) || 0 })} />
            </Field>
            <Field label="Status">
              <SelectInput value={row.status} onChange={(v) => setRow({ ...row, status: v })} options={REFUND_STATUSES} />
            </Field>
          </div>
          <div className="flex justify-end mt-3">
            <AccentButton
              onClick={() => {
                create.mutate(row);
                setRow({ ...row, refundNo: "", ticketNumber: "", passenger: "", amount: 0 });
                setOpen(false);
              }}
            >
              <Check size={14} /> Save Refund
            </AccentButton>
          </div>
        </div>
      )}
      <DataTable
        rows={rows.length}
        empty="No refunds filed."
        columns={[
          { key: "n", label: "Refund No" },
          { key: "t", label: "Ticket" },
          { key: "p", label: "Passenger" },
          { key: "a", label: "Airline" },
          { key: "amt", label: "Amount", align: "right" },
          { key: "s", label: "Status" },
          { key: "x", label: "" },
        ]}
      >
        {rows.map((r) => (
          <tr key={r.id} className="hover:bg-gray-50">
            <td className="px-3 py-2.5 font-mono text-[12px] font-semibold">{r.refundNo}</td>
            <td className="px-3 py-2.5 font-mono text-[12px]">{r.ticketNumber || "—"}</td>
            <td className="px-3 py-2.5">{r.passenger || "—"}</td>
            <td className="px-3 py-2.5 text-gray-500">{r.airline || "—"}</td>
            <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtMoney(r.amount)}</td>
            <td className="px-3 py-2.5">
              <select
                value={r.status}
                onChange={(e) => patch.mutate({ rowId: r.id, body: { status: e.target.value } })}
                className="border border-gray-200 rounded-lg px-2 py-1 text-[12px]"
              >
                {REFUND_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </td>
            <td className="px-3 py-2.5 text-right">
              <DeleteBtn onClick={() => remove.mutate(r.id)} />
            </td>
          </tr>
        ))}
      </DataTable>
    </Panel>
  );
}

/* ---------------- 10 Credit Notes ---------------- */
export function CreditNotesTab({ data, supplierId }: { data: any; supplierId: number }) {
  const { create, remove } = useChildMutation(supplierId, "credit-notes");
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState({ cnNumber: "", date: todayIso(), amount: 0, appliedTo: "", balance: 0 });
  const rows = data.creditNotes as any[];
  return (
    <Panel
      title="10. Credit Notes"
      actions={
        <AccentButton onClick={() => setOpen((o) => !o)}>
          <Plus size={14} /> Add Credit Note
        </AccentButton>
      }
    >
      {open && (
        <div className="border border-gray-200 rounded-xl p-4 mb-4 bg-gray-50/60">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Field label="CN Number">
              <TextInput value={row.cnNumber} onChange={(v) => setRow({ ...row, cnNumber: v })} upper mono />
            </Field>
            <Field label="Date">
              <DateInput value={row.date} onChange={(v) => setRow({ ...row, date: v })} />
            </Field>
            <Field label="Amount (LKR)">
              <NumberInput value={row.amount} onChange={(v) => setRow({ ...row, amount: Number(v) || 0 })} />
            </Field>
            <Field label="Applied To">
              <TextInput value={row.appliedTo} onChange={(v) => setRow({ ...row, appliedTo: v })} />
            </Field>
            <Field label="Balance (LKR)">
              <NumberInput value={row.balance} onChange={(v) => setRow({ ...row, balance: Number(v) || 0 })} />
            </Field>
          </div>
          <div className="flex justify-end mt-3">
            <AccentButton
              onClick={() => {
                create.mutate(row);
                setRow({ ...row, cnNumber: "", amount: 0, appliedTo: "", balance: 0 });
                setOpen(false);
              }}
            >
              <Check size={14} /> Save Credit Note
            </AccentButton>
          </div>
        </div>
      )}
      <DataTable
        rows={rows.length}
        empty="No credit notes."
        columns={[
          { key: "n", label: "CN Number" },
          { key: "d", label: "Date" },
          { key: "a", label: "Amount", align: "right" },
          { key: "ap", label: "Applied To" },
          { key: "b", label: "Balance", align: "right" },
          { key: "x", label: "" },
        ]}
      >
        {rows.map((r) => (
          <tr key={r.id} className="hover:bg-gray-50">
            <td className="px-3 py-2.5 font-mono text-[12px] font-semibold">{r.cnNumber}</td>
            <td className="px-3 py-2.5 font-mono text-[12px]">{fmtDateShort(r.date)}</td>
            <td className="px-3 py-2.5 text-right tabular-nums">{fmtMoney(r.amount)}</td>
            <td className="px-3 py-2.5 text-gray-500">{r.appliedTo || "—"}</td>
            <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtMoney(r.balance)}</td>
            <td className="px-3 py-2.5 text-right">
              <DeleteBtn onClick={() => remove.mutate(r.id)} />
            </td>
          </tr>
        ))}
      </DataTable>
    </Panel>
  );
}

/* ---------------- 11 BSP / Airline Summary ---------------- */
export function BspTab({ data, supplierId }: { data: any; supplierId: number }) {
  const { create, remove, patch } = useChildMutation(supplierId, "bsp-events");
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState({ eventType: "ADM", reference: "", date: todayIso(), amount: 0, status: "Due", note: "" });
  const s = data.bspSummary;
  const rows = data.bspEvents as any[];
  const cards = [
    { l: "Tickets Issued", v: String(s.ticketsIssued) },
    { l: "Refunds Filed", v: String(s.refundsFiled) },
    { l: "Refund Approved", v: String(s.refundApproved) },
    { l: "Refund Pending", v: String(s.refundPending) },
    { l: "ADMs", v: `${s.adms} · ${fmtMoney(s.admAmount)}` },
    { l: "ACMs", v: `${s.acms} · ${fmtMoney(s.acmAmount)}` },
    { l: "Settlement Due", v: fmtMoney(s.settlementDue) },
    { l: "Settlement Paid", v: fmtMoney(s.settlementPaid) },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {cards.map((c) => (
          <KpiCard key={c.l} label={c.l} value={c.v} />
        ))}
      </div>
      <Panel
        title="11. BSP / Airline Events"
        subtitle="ADM, ACM and settlement records posted to the carrier ledger"
        actions={
          <AccentButton onClick={() => setOpen((o) => !o)}>
            <Plus size={14} /> Add Event
          </AccentButton>
        }
      >
        {open && (
          <div className="border border-gray-200 rounded-xl p-4 mb-4 bg-gray-50/60">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Field label="Event Type">
                <SelectInput
                  value={row.eventType}
                  onChange={(v) => setRow({ ...row, eventType: v })}
                  options={BSP_EVENT_TYPES}
                />
              </Field>
              <Field label="Reference">
                <TextInput value={row.reference} onChange={(v) => setRow({ ...row, reference: v })} upper mono />
              </Field>
              <Field label="Date">
                <DateInput value={row.date} onChange={(v) => setRow({ ...row, date: v })} />
              </Field>
              <Field label="Amount (LKR)">
                <NumberInput value={row.amount} onChange={(v) => setRow({ ...row, amount: Number(v) || 0 })} />
              </Field>
              <Field label="Status">
                <SelectInput
                  value={row.status}
                  onChange={(v) => setRow({ ...row, status: v })}
                  options={BSP_EVENT_STATUSES}
                />
              </Field>
              <Field label="Note" className="md:col-span-3">
                <TextInput value={row.note} onChange={(v) => setRow({ ...row, note: v })} />
              </Field>
            </div>
            <div className="flex justify-end mt-3">
              <AccentButton
                onClick={() => {
                  create.mutate(row);
                  setRow({ ...row, reference: "", amount: 0, note: "" });
                  setOpen(false);
                }}
              >
                <Check size={14} /> Save Event
              </AccentButton>
            </div>
          </div>
        )}
        <DataTable
          rows={rows.length}
          empty="No BSP events."
          columns={[
            { key: "t", label: "Type" },
            { key: "r", label: "Reference" },
            { key: "d", label: "Date" },
            { key: "a", label: "Amount", align: "right" },
            { key: "s", label: "Status" },
            { key: "n", label: "Note" },
            { key: "x", label: "" },
          ]}
        >
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-gray-50">
              <td className="px-3 py-2.5">
                <Pill label={r.eventType} tone={r.eventType === "ADM" ? "red" : r.eventType === "ACM" ? "green" : "blue"} />
              </td>
              <td className="px-3 py-2.5 font-mono text-[12px]">{r.reference || "—"}</td>
              <td className="px-3 py-2.5 font-mono text-[12px]">{fmtDateShort(r.date)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtMoney(r.amount)}</td>
              <td className="px-3 py-2.5">
                <select
                  value={r.status}
                  onChange={(e) => patch.mutate({ rowId: r.id, body: { status: e.target.value } })}
                  className="border border-gray-200 rounded-lg px-2 py-1 text-[12px]"
                >
                  {BSP_EVENT_STATUSES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </td>
              <td className="px-3 py-2.5 text-gray-500 max-w-[220px] truncate">{r.note || "—"}</td>
              <td className="px-3 py-2.5 text-right">
                <DeleteBtn onClick={() => remove.mutate(r.id)} />
              </td>
            </tr>
          ))}
        </DataTable>
      </Panel>
    </div>
  );
}

/* ---------------- 12 Attachments ---------------- */
export function AttachmentsTab({ data, supplierId }: { data: any; supplierId: number }) {
  const { create, remove } = useChildMutation(supplierId, "documents");
  const [category, setCategory] = useState(DOCUMENT_CATEGORIES[0]);
  const [fileName, setFileName] = useState("");
  const rows = data.documents as any[];
  return (
    <Panel title="12. Attachments" subtitle="Supplier agreement, credit agreement, bank details, tax certificate, contract, IATA approval">
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-5">
        {DOCUMENT_CATEGORIES.map((c) => {
          const has = rows.some((r) => r.category === c);
          return (
            <div
              key={c}
              className={`rounded-xl border px-3 py-3 text-center ${has ? "border-emerald-200 bg-emerald-50/60" : "border-dashed border-gray-200"}`}
            >
              <p className="text-[11px] font-medium text-gray-700 leading-snug">{c}</p>
              <p className={`text-[10px] mt-1 ${has ? "text-emerald-700" : "text-gray-400"}`}>
                {has ? "On file" : "Missing"}
              </p>
            </div>
          );
        })}
      </div>
      <div className="border border-gray-200 rounded-xl p-4 mb-4 bg-gray-50/60 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
        <Field label="Category">
          <SelectInput value={category} onChange={setCategory} options={DOCUMENT_CATEGORIES} />
        </Field>
        <Field label="File Name / Reference">
          <TextInput value={fileName} onChange={setFileName} placeholder="agreement-2026.pdf" />
        </Field>
        <AccentButton
          onClick={() => {
            if (!fileName.trim()) return;
            create.mutate({ category, fileName, fileKey: `manual/${Date.now()}-${fileName}` });
            setFileName("");
          }}
          className="py-2.5 justify-center"
        >
          <Plus size={14} /> Register Document
        </AccentButton>
      </div>
      <DataTable
        rows={rows.length}
        empty="No documents registered."
        columns={[
          { key: "c", label: "Category" },
          { key: "f", label: "File" },
          { key: "u", label: "Uploaded" },
          { key: "x", label: "" },
        ]}
      >
        {rows.map((r) => (
          <tr key={r.id} className="hover:bg-gray-50">
            <td className="px-3 py-2.5">{r.category}</td>
            <td className="px-3 py-2.5 text-gray-600">{r.fileName}</td>
            <td className="px-3 py-2.5 font-mono text-[12px] text-gray-500">
              {fmtDateShort(new Date(r.uploadedAt).toISOString().slice(0, 10))}
            </td>
            <td className="px-3 py-2.5 text-right">
              <DeleteBtn onClick={() => remove.mutate(r.id)} />
            </td>
          </tr>
        ))}
      </DataTable>
    </Panel>
  );
}

/* ---------------- 13 Notes ---------------- */
export function NotesTab({ data, supplierId }: { data: any; supplierId: number }) {
  const { create, remove } = useChildMutation(supplierId, "notes");
  const [text, setText] = useState("");
  const rows = data.notes as any[];
  const notes = rows.filter((r) => r.kind === "Note");
  const audit = rows.filter((r) => r.kind !== "Note");
  return (
    <div className="space-y-5">
      <Panel title="13. Internal Remarks">
        <div className="flex items-end gap-3 mb-4">
          <Field label="Add Note" className="flex-1">
            <TextInput value={text} onChange={setText} placeholder="Rate agreement renewed for 2026…" />
          </Field>
          <AccentButton
            onClick={() => {
              if (!text.trim()) return;
              create.mutate({ kind: "Note", actor: "Staff", content: text });
              setText("");
            }}
            className="py-2.5"
          >
            <Plus size={14} /> Add
          </AccentButton>
        </div>
        {notes.length === 0 ? (
          <p className="text-[13px] text-gray-400 py-6 text-center">No internal remarks yet.</p>
        ) : (
          <ul className="space-y-2">
            {notes.map((n) => (
              <li key={n.id} className="flex items-start justify-between gap-3 border border-gray-100 rounded-xl px-4 py-3">
                <div>
                  <p className="text-[13px] text-gray-800">{n.content}</p>
                  <p className="text-[10px] text-gray-400 mt-1">
                    {n.actor} · {fmtDateShort(new Date(n.createdAt).toISOString().slice(0, 10))}
                  </p>
                </div>
                <DeleteBtn onClick={() => remove.mutate(n.id)} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Audit Trail & Activity Log">
        {audit.length === 0 ? (
          <p className="text-[13px] text-gray-400 py-6 text-center">No activity recorded.</p>
        ) : (
          <ul className="space-y-2">
            {audit.map((n) => (
              <li key={n.id} className="flex items-center gap-3 text-[12px] text-gray-600 border-b border-gray-50 pb-2">
                <Pill label={n.kind} tone={n.kind === "Audit" ? "violet" : "gray"} />
                <span className="flex-1">{n.content}</span>
                <span className="font-mono text-[11px] text-gray-400">
                  {fmtDateShort(new Date(n.createdAt).toISOString().slice(0, 10))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

