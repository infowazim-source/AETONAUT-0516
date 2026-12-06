import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useParams, useSearch } from "wouter";
import { Layout, PageHeader } from "../components/layout";
import { api } from "../lib/api";
import { fmtMoney, todayIso, addDaysIso } from "../lib/format";
import { Plus, Trash2, Save, ChevronDown, ChevronUp } from "lucide-react";
import { GeneralCustomerPanel, isGeneralCustomer } from "../components/general-customer-panel";
import type { TicketItem, ServiceItem, PaymentEntry } from "../types";
import { SERVICE_TYPES, PAYMENT_METHODS, TICKET_TYPES, BSP_STATUSES, GDS_OPTIONS, COS_OPTIONS } from "../types";

const emptyTicket = (): TicketItem => ({
  pnr: "",
  alCode: "",
  ticketNo: "",
  passengerName: "",
  sector: "",
  airline: "",
  cos: "Economy",
  type: "Ticket",
  baseFare: 0,
  commPercent: 0,
  tax: 0,
  total: 0,
  bAddons: 0,
  otherServices: 0,
  voidFee: 0,
  markup: 0,
  bspStatus: "OPEN",
});
const emptyService = (): ServiceItem => ({
  serviceType: "Visa",
  description: "",
  passengerName: "",
  detail: "",
  total: 0,
});
const emptyPayment = (): PaymentEntry => ({
  date: todayIso(),
  bank: "",
  method: "Cash",
  reference: "",
  amount: 0,
  remark: "",
});

export default function InvoiceBuilderPage() {
  const params = useParams<{ id?: string }>();
  const search = useSearch();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const isEdit = Boolean(params.id);
  const poIdFromQuery = new URLSearchParams(search).get("poId");

  const [customerId, setCustomerId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [customerCompany, setCustomerCompany] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  // General Customer (walk-in) manual details
  const [contactName, setContactName] = useState("");
  const [customerRemark, setCustomerRemark] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [poId, setPoId] = useState<string>(poIdFromQuery || "");
  const [poNumber, setPoNumber] = useState("");
  const [pnr, setPnr] = useState("");
  const [gds, setGds] = useState("");
  const [agent, setAgent] = useState("Aeronaut Travels");
  const [bookingRef, setBookingRef] = useState("");
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(todayIso(), 2));
  const [ticketItems, setTicketItems] = useState<TicketItem[]>([emptyTicket()]);
  const [serviceItems, setServiceItems] = useState<ServiceItem[]>([]);
  const [payments, setPayments] = useState<PaymentEntry[]>([]);
  const [cardSurchargeNote, setCardSurchargeNote] = useState(
    "Visa & MasterCard +3.5% | AMEX +4% on the full amount."
  );
  // Hidden by default — tick it to print the client's earlier unpaid invoices and roll
  // them into the Total Balance Due.
  const [showBroughtForward, setShowBroughtForward] = useState(false);
  const [billToFields, setBillToFields] = useState<string[]>(["name", "company", "address"]);
  // Option 2 prints the company ahead of the full name.
  const [billToOption, setBillToOption] = useState<1 | 2>(1);
  const billToOrder = billToOption === 2 ? ["company", "name", "address"] : ["name", "company", "address"];

  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: async () => (await api.customers.$get()).json(),
  });
  const posQuery = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: async () => (await api["purchase-orders"].$get()).json(),
  });
  const invoiceQuery = useQuery({
    queryKey: ["invoice", params.id],
    queryFn: async () => (await api.invoices[":id"].$get({ param: { id: params.id! } })).json(),
    enabled: isEdit,
  });

  // Prefill from PO selection
  useEffect(() => {
    if (!poId) return;
    const po = posQuery.data?.purchaseOrders.find((p: any) => String(p.id) === poId);
    if (po) {
      setPoNumber(po.poNumber);
      setPnr(po.pnr || "");
      if (po.customerId) setCustomerId(String(po.customerId));
      const poCust = customersQuery.data?.customers.find((x: any) => x.id === po.customerId);
      if (isGeneralCustomer(poCust)) {
        setCustomerName(po.customerName || "");
        setCustomerPhone(po.customerPhone || "");
        setContactName(po.contactName || "");
        setCustomerRemark(po.customerRemark || "");
        setCustomerNotes(po.customerNotes || "");
      }
    }
  }, [poId, posQuery.data, customersQuery.data]);

  // Prefill customer fields when selecting existing customer
  useEffect(() => {
    if (!customerId) return;
    const c = customersQuery.data?.customers.find((x: any) => String(x.id) === customerId);
    if (isGeneralCustomer(c)) return; // walk-in: details are keyed in by hand
    if (c) {
      setCustomerName(c.name);
      setCustomerCompany(c.company || "");
      setCustomerAddress(c.address || "");
      setCustomerPhone(c.phone || "");
      setCustomerEmail(c.email || "");
    }
  }, [customerId, customersQuery.data]);

  // Prefill from existing invoice (edit mode)
  useEffect(() => {
    if (!invoiceQuery.data) return;
    const d: any = invoiceQuery.data;
    setCustomerId(d.invoice.customerId ? String(d.invoice.customerId) : "");
    setCustomerName(d.invoice.customerName);
    setCustomerCompany(d.invoice.customerCompany || "");
    setCustomerAddress(d.invoice.customerAddress || "");
    setCustomerPhone(d.invoice.customerPhone || "");
    setCustomerEmail(d.invoice.customerEmail || "");
    setContactName(d.invoice.contactName || "");
    setCustomerRemark(d.invoice.customerRemark || "");
    setCustomerNotes(d.invoice.customerNotes || "");
    setPoId(d.invoice.poId ? String(d.invoice.poId) : "");
    setPoNumber(d.invoice.poNumber || "");
    setPnr(d.invoice.pnr || "");
    setGds(d.invoice.gds || "");
    setAgent(d.invoice.agent || "Aeronaut Travels");
    setBookingRef(d.invoice.bookingRef || "");
    setIssueDate(d.invoice.issueDate);
    setDueDate(d.invoice.dueDate);
    setCardSurchargeNote(d.invoice.cardSurchargeNote || "");
    setShowBroughtForward(d.invoice.showBroughtForward === true);
    {
      const f = String(d.invoice.billToFields ?? "name,company").split(",").filter(Boolean);
      setBillToFields(f);
      setBillToOption(f.includes("company") && f.indexOf("company") < (f.includes("name") ? f.indexOf("name") : 99) ? 2 : 1);
    }
    setTicketItems(d.ticketItems.length ? d.ticketItems : [emptyTicket()]);
    setServiceItems(d.serviceItems);
    setPayments(d.payments);
  }, [invoiceQuery.data]);

  const ticketSubtotal = useMemo(
    () => ticketItems.reduce((sum, i) => sum + Number(i.total || 0), 0),
    [ticketItems]
  );
  const otherServicesTotal = useMemo(
    () => serviceItems.reduce((sum, i) => sum + Number(i.total || 0), 0),
    [serviceItems]
  );
  const invoiceTotal = ticketSubtotal + otherServicesTotal;
  const paymentsReceivedTotal = useMemo(
    () => payments.reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments]
  );
  const balanceDue = invoiceTotal - paymentsReceivedTotal;

  const selectedCustomer = (customersQuery.data?.customers ?? []).find((x: any) => String(x.id) === customerId);
  const isGeneral = isGeneralCustomer(selectedCustomer);

  const buildPayload = () => ({
    customerId: customerId ? Number(customerId) : null,
    customerName,
    customerCompany,
    customerAddress,
    customerPhone,
    customerEmail,
    contactName: isGeneral ? contactName : null,
    customerRemark: isGeneral ? customerRemark : null,
    customerNotes: isGeneral ? customerNotes : null,
    poId: poId ? Number(poId) : null,
    poNumber,
    pnr,
    gds,
    agent,
    bookingRef,
    issueDate,
    dueDate,
    cardSurchargeNote,
    showBroughtForward,
    billToFields: billToOrder.filter((k) => billToFields.includes(k)).join(",") || "name",
    ticketItems: ticketItems.filter((i) => i.passengerName.trim() !== ""),
    serviceItems: serviceItems.filter((i) => i.description.trim() !== ""),
    payments: payments.filter((p) => Number(p.amount) > 0),
  });

  const saveInvoice = useMutation({
    mutationFn: async () => {
      const payload = buildPayload();
      if (isEdit) {
        const res = await api.invoices[":id"].$put({ param: { id: params.id! }, json: payload });
        return res.json();
      }
      const res = await api.invoices.$post({ json: payload });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      navigate(`/invoices/${data.invoice.id}`);
    },
  });

  return (
    <Layout>
      <PageHeader
        title={isEdit ? "Edit Invoice" : "New Invoice"}
        subtitle="Ticket items, other services & payments"
        actions={
          <button
            onClick={() => saveInvoice.mutate()}
            disabled={saveInvoice.isPending || !customerName || ticketItems.every((i) => !i.passengerName)}
            className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
          >
            <Save size={16} /> {saveInvoice.isPending ? "Saving..." : "Save Invoice"}
          </button>
        }
      />
      <div className="p-8 space-y-6 pb-24">
        {/* Header info */}
        <Section title="Invoice Details">
          <div className="grid grid-cols-4 gap-4">
            <Field label="Purchase Order">
              <select
                value={poId}
                onChange={(e) => setPoId(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {(posQuery.data?.purchaseOrders ?? []).map((po: any) => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="PNR">
              <input
                value={pnr}
                onChange={(e) => setPnr(e.target.value.toUpperCase())}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm uppercase"
              />
            </Field>
            <Field label="Issue Date">
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Due Date">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
          </div>
          <div className="grid grid-cols-4 gap-4 mt-4">
            <Field label="GDS">
              <select
                value={gds}
                onChange={(e) => setGds(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Select GDS</option>
                {GDS_OPTIONS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </Field>
            <Field label="Agent">
              <input
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Booking Ref">
              <input
                value={bookingRef}
                onChange={(e) => setBookingRef(e.target.value.toUpperCase())}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm uppercase"
              />
            </Field>
          </div>
        </Section>

        {/* Customer */}
        <Section title="Bill To">
          <div className="grid grid-cols-3 gap-4">
            <Field label="Existing Customer">
              <select
                value={customerId}
                onChange={(e) => {
                  const next = e.target.value;
                  const nextCust = (customersQuery.data?.customers ?? []).find((x: any) => String(x.id) === next);
                  // Switching onto General Customer starts from a blank Bill To.
                  if (isGeneralCustomer(nextCust) && !isGeneral) {
                    setCustomerName("");
                    setCustomerCompany("");
                    setCustomerAddress("");
                    setCustomerPhone("");
                    setCustomerEmail("");
                  }
                  setCustomerId(next);
                }}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">New / Manual entry</option>
                {(customersQuery.data?.customers ?? []).map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {isGeneral ? (
            <div className="mt-4">
              <GeneralCustomerPanel
                value={{
                  billToName: customerName,
                  contactNo: customerPhone,
                  customerName: contactName,
                  remark: customerRemark,
                  notes: customerNotes,
                }}
                onChange={(p) => {
                  if (p.billToName !== undefined) setCustomerName(p.billToName);
                  if (p.contactNo !== undefined) setCustomerPhone(p.contactNo);
                  if (p.customerName !== undefined) setContactName(p.customerName);
                  if (p.remark !== undefined) setCustomerRemark(p.remark);
                  if (p.notes !== undefined) setCustomerNotes(p.notes);
                }}
              />
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-4 mt-4">
            <Field label="Customer Name *">
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Company">
              <input
                value={customerCompany}
                onChange={(e) => setCustomerCompany(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Phone">
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Email">
              <input
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Address">
              <input
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              />
            </Field>
            </div>
          )}
          {!isGeneral && (
            <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 space-y-3">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Bill To layout on invoice
              </span>
              <div className="grid grid-cols-2 gap-3">
                {([
                  [1, "Option 1 (default)", ["name", "company", "address"]],
                  [2, "Option 2", ["company", "name", "address"]],
                ] as const).map(([opt, title, order]) => {
                  const active = billToOption === opt;
                  return (
                    <label
                      key={opt}
                      className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${
                        active ? "border-blue-500 bg-blue-50" : "border-gray-200 bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="billToOption"
                          checked={active}
                          onChange={() => setBillToOption(opt)}
                        />
                        <span className="font-medium text-gray-900">{title}</span>
                      </div>
                      <div className="mt-1 pl-6 text-xs text-gray-500">
                        {order.map((k) => ({ name: "Full Name", company: "Company", address: "Address" }[k])).join(" → ")}
                      </div>
                    </label>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="text-xs text-gray-500">Show:</span>
                {([
                  ["name", "Full Name"],
                  ["company", "Company"],
                  ["address", "Address"],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={billToFields.includes(key)}
                      onChange={(e) =>
                        setBillToFields((cur) => (e.target.checked ? [...cur, key] : cur.filter((k) => k !== key)))
                      }
                      className="h-4 w-4 rounded border-gray-300"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          )}
        </Section>

        {/* Ticket items */}
        <Section
          title="Ticket Items"
          actions={
            <button
              onClick={() => setTicketItems((rows) => [...rows, emptyTicket()])}
              className="flex items-center gap-1 text-xs font-medium text-blue-600"
            >
              <Plus size={14} /> Add Ticket
            </button>
          }
        >
          <div className="space-y-2">
            {ticketItems.map((item, idx) => {
              const expanded = expandedRows.has(idx);
              const commAmount = (Number(item.baseFare || 0) * Number(item.commPercent || 0)) / 100;
              const netFare = Number(item.baseFare || 0) + commAmount;
              return (
                <div key={idx} className="bg-gray-50 rounded-lg p-2 space-y-2">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input
                      placeholder="PNR"
                      value={item.pnr}
                      onChange={(e) => updateRow(setTicketItems, idx, { pnr: e.target.value.toUpperCase() })}
                      className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs uppercase"
                    />
                    <input
                      placeholder="Ticket No"
                      value={item.ticketNo}
                      onChange={(e) => updateRow(setTicketItems, idx, { ticketNo: e.target.value })}
                      className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Passenger Name"
                      value={item.passengerName}
                      onChange={(e) => updateRow(setTicketItems, idx, { passengerName: e.target.value })}
                      className="col-span-3 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Sector e.g. CMB-KUL-CMB"
                      value={item.sector}
                      onChange={(e) => updateRow(setTicketItems, idx, { sector: e.target.value.toUpperCase() })}
                      className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs uppercase"
                    />
                    <input
                      placeholder="AL"
                      value={item.airline}
                      onChange={(e) =>
                        updateRow(setTicketItems, idx, {
                          // AL code: up to 3 characters, letters and digits only.
                          airline: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3),
                        })
                      }
                      maxLength={3}
                      pattern="[A-Za-z0-9]{1,3}"
                      title="Airline code — max 3 characters, letters and numbers only (e.g. UL, 6E, 603)"
                      className="col-span-1 border border-gray-200 rounded-md px-2 py-1.5 text-xs uppercase font-mono"
                    />
                    <select
                      value={item.cos}
                      onChange={(e) => updateRow(setTicketItems, idx, { cos: e.target.value })}
                      className="col-span-1 border border-gray-200 rounded-md px-1 py-1.5 text-xs"
                    >
                      {COS_OPTIONS.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      placeholder="Ticket Total"
                      value={item.total || ""}
                      onChange={(e) => updateRow(setTicketItems, idx, { total: Number(e.target.value) })}
                      className="col-span-1 border border-gray-200 rounded-md px-2 py-1.5 text-xs text-right"
                    />
                    <div className="col-span-12 flex justify-between items-center pt-1">
                      <button
                        onClick={() =>
                          setExpandedRows((s) => {
                            const next = new Set(s);
                            if (next.has(idx)) next.delete(idx);
                            else next.add(idx);
                            return next;
                          })
                        }
                        className="flex items-center gap-1 text-[11px] font-medium text-blue-600"
                      >
                        {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />} Fare Breakdown & BSP
                      </button>
                      <button
                        onClick={() => setTicketItems((rows) => rows.filter((_, i) => i !== idx))}
                        className="text-gray-300 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="grid grid-cols-10 gap-2 pt-1 border-t border-gray-200">
                      <MiniField label="AL Code">
                        <input
                          value={item.alCode ?? ""}
                          onChange={(e) =>
                            updateRow(setTicketItems, idx, {
                              // Airline numeric code printed before the document no. e.g. 603
                              alCode: e.target.value.replace(/[^0-9]/g, "").slice(0, 4),
                            })
                          }
                          placeholder="603"
                          maxLength={4}
                          title="Airline numeric code — printed as 603-2903674362"
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs font-mono"
                        />
                      </MiniField>
                      <MiniField label="Type">
                        <select
                          value={item.type}
                          onChange={(e) => updateRow(setTicketItems, idx, { type: e.target.value })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs"
                        >
                          {TICKET_TYPES.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </MiniField>
                      <MiniField label="Base Fare">
                        <input
                          type="number"
                          value={item.baseFare || ""}
                          onChange={(e) => updateRow(setTicketItems, idx, { baseFare: Number(e.target.value) })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs text-right"
                        />
                      </MiniField>
                      <MiniField label="Comm %">
                        <input
                          type="number"
                          value={item.commPercent || ""}
                          onChange={(e) => updateRow(setTicketItems, idx, { commPercent: Number(e.target.value) })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs text-right"
                        />
                      </MiniField>
                      <MiniField label="Comm Amt">
                        <div className="text-xs text-right py-1.5 px-1.5 text-gray-500">{commAmount.toFixed(2)}</div>
                      </MiniField>
                      <MiniField label="Net Fare">
                        <div className="text-xs text-right py-1.5 px-1.5 text-gray-500">{netFare.toFixed(2)}</div>
                      </MiniField>
                      <MiniField label="Tax">
                        <input
                          type="number"
                          value={item.tax || ""}
                          onChange={(e) => updateRow(setTicketItems, idx, { tax: Number(e.target.value) })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs text-right"
                        />
                      </MiniField>
                      <MiniField label="B & Add-ons">
                        <input
                          type="number"
                          value={item.bAddons || ""}
                          onChange={(e) => updateRow(setTicketItems, idx, { bAddons: Number(e.target.value) })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs text-right"
                        />
                      </MiniField>
                      <MiniField label="Other/S">
                        <input
                          type="number"
                          value={item.otherServices || ""}
                          onChange={(e) => updateRow(setTicketItems, idx, { otherServices: Number(e.target.value) })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs text-right"
                        />
                      </MiniField>
                      <MiniField label="Void Fee">
                        <input
                          type="number"
                          value={item.voidFee || ""}
                          onChange={(e) => updateRow(setTicketItems, idx, { voidFee: Number(e.target.value) })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs text-right"
                        />
                      </MiniField>
                      <MiniField label="Markup">
                        <input
                          type="number"
                          value={item.markup || ""}
                          onChange={(e) => updateRow(setTicketItems, idx, { markup: Number(e.target.value) })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs text-right"
                        />
                      </MiniField>
                      <MiniField label="BSP Status">
                        <select
                          value={item.bspStatus}
                          onChange={(e) => updateRow(setTicketItems, idx, { bspStatus: e.target.value })}
                          className="w-full border border-gray-200 rounded-md px-1.5 py-1.5 text-xs"
                        >
                          {BSP_STATUSES.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </MiniField>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Section>

        {/* Service items */}
        <Section
          title="Other Services"
          actions={
            <button
              onClick={() => setServiceItems((rows) => [...rows, emptyService()])}
              className="flex items-center gap-1 text-xs font-medium text-blue-600"
            >
              <Plus size={14} /> Add Service
            </button>
          }
        >
          {serviceItems.length === 0 ? (
            <div className="text-xs text-gray-400 py-2">No other services added.</div>
          ) : (
            <div className="space-y-2">
              {serviceItems.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-gray-50 rounded-lg p-2">
                  <select
                    value={item.serviceType}
                    onChange={(e) => updateRow(setServiceItems, idx, { serviceType: e.target.value })}
                    className="col-span-2 border border-gray-200 rounded-md px-1 py-1.5 text-xs"
                  >
                    {SERVICE_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <input
                    placeholder="Description"
                    value={item.description}
                    onChange={(e) => updateRow(setServiceItems, idx, { description: e.target.value })}
                    className="col-span-3 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                  />
                  <input
                    placeholder="Passenger Name"
                    value={item.passengerName}
                    onChange={(e) => updateRow(setServiceItems, idx, { passengerName: e.target.value })}
                    className="col-span-3 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                  />
                  <input
                    placeholder="Detail (e.g. Meal 6.50x8)"
                    value={item.detail}
                    onChange={(e) => updateRow(setServiceItems, idx, { detail: e.target.value })}
                    className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Total"
                    value={item.total || ""}
                    onChange={(e) => updateRow(setServiceItems, idx, { total: Number(e.target.value) })}
                    className="col-span-1 border border-gray-200 rounded-md px-2 py-1.5 text-xs text-right"
                  />
                  <button
                    onClick={() => setServiceItems((rows) => rows.filter((_, i) => i !== idx))}
                    className="text-gray-300 hover:text-red-600 justify-self-end"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>

        {/* Payments */}
        <Section
          title="Payments Received"
          actions={
            <button
              onClick={() => setPayments((rows) => [...rows, emptyPayment()])}
              className="flex items-center gap-1 text-xs font-medium text-blue-600"
            >
              <Plus size={14} /> Add Payment
            </button>
          }
        >
          {payments.length === 0 ? (
            <div className="text-xs text-gray-400 py-2">No payments recorded.</div>
          ) : (
            <div className="space-y-2">
              {payments.map((p, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-gray-50 rounded-lg p-2">
                  <input
                    type="date"
                    value={p.date}
                    onChange={(e) => updateRow(setPayments, idx, { date: e.target.value })}
                    className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                  />
                  <input
                    placeholder="Bank"
                    value={p.bank}
                    onChange={(e) => updateRow(setPayments, idx, { bank: e.target.value })}
                    className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                  />
                  <select
                    value={p.method}
                    onChange={(e) => updateRow(setPayments, idx, { method: e.target.value })}
                    className="col-span-2 border border-gray-200 rounded-md px-1 py-1.5 text-xs"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                  <input
                    placeholder="Bank Reference"
                    value={p.reference}
                    onChange={(e) => updateRow(setPayments, idx, { reference: e.target.value })}
                    className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Amount"
                    value={p.amount || ""}
                    onChange={(e) => updateRow(setPayments, idx, { amount: Number(e.target.value) })}
                    className="col-span-2 border border-gray-200 rounded-md px-2 py-1.5 text-xs text-right"
                  />
                  <input
                    placeholder="Remark"
                    value={p.remark}
                    onChange={(e) => updateRow(setPayments, idx, { remark: e.target.value })}
                    className="col-span-11 border border-gray-200 rounded-md px-2 py-1.5 text-xs"
                  />
                  <button
                    onClick={() => setPayments((rows) => rows.filter((_, i) => i !== idx))}
                    className="text-gray-300 hover:text-red-600 justify-self-end"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Totals & Notes">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.09em] text-gray-500 mb-1.5">
            Card Surcharge Note
          </label>
          <input
            value={cardSurchargeNote}
            onChange={(e) => setCardSurchargeNote(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
          />

          <label className="flex items-start gap-2.5 mt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={showBroughtForward}
              onChange={(e) => setShowBroughtForward(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-blue-600"
            />
            <span>
              <span className="block text-sm font-medium text-gray-900">Show Balance Brought Forward</span>
              <span className="block text-[11px] text-gray-500 mt-0.5">
                Prints this client's earlier unpaid invoices on the document and adds them to the Total
                Balance Due. You can also flip this later from the invoice page.
              </span>
            </span>
          </label>
        </Section>
      </div>

      {/* Sticky totals bar */}
      <div className="fixed bottom-0 right-0 left-64 bg-white border-t border-gray-200 px-8 py-3 flex items-center justify-end gap-8 text-sm">
        <TotalItem label="Ticket Subtotal" value={fmtMoney(ticketSubtotal)} />
        <TotalItem label="Other Services" value={fmtMoney(otherServicesTotal)} />
        <TotalItem label="Invoice Total" value={fmtMoney(invoiceTotal)} bold />
        <TotalItem label="Payments" value={`− ${fmtMoney(paymentsReceivedTotal)}`} className="text-red-600" />
        <TotalItem label="Balance Due" value={fmtMoney(balanceDue)} bold />
      </div>
    </Layout>
  );
}

function updateRow<T>(setter: React.Dispatch<React.SetStateAction<T[]>>, idx: number, patch: Partial<T>) {
  setter((rows) => rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
}

function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        {actions}
      </div>
      {children}
    </div>
  );
}

function MiniField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[9px] font-medium text-gray-400 uppercase tracking-wide mb-0.5 block">{label}</span>
      {children}
    </label>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-500 mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function TotalItem({
  label,
  value,
  bold,
  className,
}: {
  label: string;
  value: string;
  bold?: boolean;
  className?: string;
}) {
  return (
    <div className="text-right">
      <div className="text-[10px] text-gray-400 uppercase tracking-wide">{label}</div>
      <div className={`tabular-nums ${bold ? "font-bold text-gray-900" : "text-gray-700"} ${className ?? ""}`}>
        {value}
      </div>
    </div>
  );
}
