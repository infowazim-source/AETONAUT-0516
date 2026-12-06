import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layout } from "../components/layout";
import { api } from "../lib/api";
import { fmtNumber, fmtDateShort, todayIso, addDaysIso, profitLoss } from "../lib/format";
import { calcBaggage, calcPayment, calcPoTotals, calcService, countSegments, n } from "../lib/po-calc";
import {
  Field,
  TextInput,
  NumberInput,
  SelectInput,
  DateInput,
  Section,
  CheckPill,
  GhostButton,
  AccentButton,
  HubCombo,
} from "../components/po/po-fields";
import { SearchableSelect } from "../components/po/searchable-select";
import { TicketLedgerSection } from "../components/po/po-ticket-ledger";
import { GeneralCustomerPanel, isGeneralCustomer } from "../components/general-customer-panel";
import { PassengerInfoSection } from "../components/po/po-passenger-info";
import { SmartDateInput, sanitizePnr } from "../components/po/smart-date-input";
import { LinkedPaymentsPanel, useLinkedPaymentsSummary } from "../components/po/linked-payments-panel";
import {
  AIRLINES,
  AIRLINE_OPTIONS,
  BAGGAGE_TYPES,
  BOOKING_PURPOSES,
  OTHER_NOT_LISTED,
  TICKET_GDS_OPTIONS,
  PO_PAYMENT_MODES,
  PO_PAYMENT_TYPES,
  PO_SERVICE_TYPES,
  TARGET_SERVICES,
  CUSTOM_TARGET_SERVICE,
  emptyBaggage,
  emptyPayment,
  emptyService,
  emptyTicket,
  type PoBaggageItem,
  type PoOtherService,
  type PoPassenger,
  type PoPaymentEntry,
  type PoTicketItem,
} from "../types/po";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  Printer,
  Download,
  Luggage,
  Sparkles,
  Plane,
  Users,
  CreditCard,
  Building2,
  FileText,
  Lock,
} from "lucide-react";

export default function PoBuilderPage() {
  const params = useParams();
  const editId = params.id ? Number(params.id) : null;
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  // Receipts + cash-register money linked to this PO (or to its invoice).
  const linkedSummary = useLinkedPaymentsSummary(editId);


  // ---- Section 1 header state
  const [poNumber, setPoNumber] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [targetService, setTargetService] = useState(TARGET_SERVICES[0]);
  const [customTargetService, setCustomTargetService] = useState("");
  const [airlineSelection, setAirlineSelection] = useState(AIRLINES[0]);
  const [issueDate, setIssueDate] = useState(todayIso());
  const [useCustomDueDate, setUseCustomDueDate] = useState(false);
  const [dueDate, setDueDate] = useState(addDaysIso(todayIso(), 7));
  const [carrierSupplier, setCarrierSupplier] = useState("");
  const [gds, setGds] = useState("Galileo");
  const [bookingAgent, setBookingAgent] = useState("");

  const [pnr, setPnr] = useState("");
  const [bookingPnr, setBookingPnr] = useState("");
  const [bookingPurpose, setBookingPurpose] = useState("Ticket Issue");
  const [notes, setNotes] = useState("");
  const [postBspStock, setPostBspStock] = useState(true);
  const [postSegment, setPostSegment] = useState(true);
  const [postTicketLedger, setPostTicketLedger] = useState(true);
  const [postBspSettlement, setPostBspSettlement] = useState(true);
  const [baseCurrency, setBaseCurrency] = useState("LKR");

  // ---- Section 2 client
  const [customerId, setCustomerId] = useState("");
  // General Customer (walk-in) manual details
  const [gcBillTo, setGcBillTo] = useState("");
  const [gcPhone, setGcPhone] = useState("");
  const [gcName, setGcName] = useState("");
  const [gcRemark, setGcRemark] = useState("");
  const [gcNotes, setGcNotes] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const clientRef = useRef<HTMLDivElement>(null);

  // ---- Sections 3-9
  const [tickets, setTicketsState] = useState<PoTicketItem[]>([emptyTicket()]);
  const setTickets = setTicketsState as (v: PoTicketItem[] | ((p: PoTicketItem[]) => PoTicketItem[])) => void;
  const [autoCopy, setAutoCopy] = useState(true);
  const [baggage, setBaggage] = useState<PoBaggageItem[]>([]);
  const [enableBaggage, setEnableBaggage] = useState(true);
  const [services, setServices] = useState<PoOtherService[]>([]);
  const [enableServices, setEnableServices] = useState(true);
  const [passengers, setPassengers] = useState<PoPassenger[]>([]);
  const [showPassport, setShowPassport] = useState(true);
  const [showIdentity, setShowIdentity] = useState(true);
  const [gdsItinerary, setGdsItinerary] = useState("");
  const [payments, setPayments] = useState<PoPaymentEntry[]>([]);
  const [paymentDraft, setPaymentDraft] = useState<PoPaymentEntry>(emptyPayment(todayIso()));
  const [status, setStatus] = useState("Draft");
  const [printType, setPrintType] = useState("Supplier Copy");
  const [savedId, setSavedId] = useState<number | null>(editId);

  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: async () => (await api.customers.$get()).json(),
  });
  const banksQuery = useQuery({
    queryKey: ["bank-accounts"],
    queryFn: async () => (await api["bank-accounts"].$get()).json(),
  });
  const suppliersQuery = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await api.suppliers.$get()).json(),
  });
  const agentsQuery = useQuery({
    queryKey: ["agents"],
    queryFn: async () => (await api.agents.$get()).json(),
  });
  const nextNumberQuery = useQuery({
    queryKey: ["po-next-number", issueDate],
    queryFn: async () =>
      (await api["purchase-orders"]["next-number"].$get({ query: { issueDate } })).json(),
    enabled: !editId,
  });
  const existingQuery = useQuery({
    queryKey: ["purchase-order", editId],
    queryFn: async () =>
      (await api["purchase-orders"][":id"].$get({ param: { id: String(editId) } })).json(),
    enabled: !!editId,
  });

  useEffect(() => {
    if (!editId && nextNumberQuery.data) {
      setPoNumber((nextNumberQuery.data as any).poNumber);
    }
  }, [nextNumberQuery.data, editId]);

  useEffect(() => {
    if (!useCustomDueDate) setDueDate(addDaysIso(issueDate, 7));
  }, [issueDate, useCustomDueDate]);

  // Hydrate for edit
  useEffect(() => {
    const po = (existingQuery.data as any)?.purchaseOrder;
    if (!po) return;
    setPoNumber(po.poNumber);
    setInvoiceNumber(po.invoiceNumber ?? "");
    if (po.targetService && !TARGET_SERVICES.includes(po.targetService)) {
      setTargetService(CUSTOM_TARGET_SERVICE);
      setCustomTargetService(po.targetService);
    } else {
      setTargetService(po.targetService ?? TARGET_SERVICES[0]);
      setCustomTargetService("");
    }
    setAirlineSelection(po.airlineSelection ?? AIRLINES[0]);
    setIssueDate(po.issueDate ?? todayIso());
    setUseCustomDueDate(!!po.useCustomDueDate);
    setDueDate(po.dueDate ?? addDaysIso(todayIso(), 7));
    setCarrierSupplier(po.carrierSupplier ?? "");
    setGds(po.gds ?? "Galileo");
    setBookingAgent(po.bookingAgent ?? "");
    setPnr(po.pnr ?? "");
    setBookingPnr(po.bookingPnr ?? "");
    setBookingPurpose(po.bookingPurpose ?? "Ticket Issue");
    setNotes(po.notes ?? "");
    setPostBspStock(!!po.postBspStockRegister);
    setPostSegment(!!po.postSegmentCenter);
    setPostTicketLedger(!!po.postTicketSalesLedger);
    setPostBspSettlement(!!po.postBspSettlementLedger);
    setBaseCurrency(po.baseCurrency ?? "LKR");
    setCustomerId(po.customerId ? String(po.customerId) : "");
    setGcBillTo(po.customerName ?? "");
    setGcPhone(po.customerPhone ?? "");
    setGcName(po.contactName ?? "");
    setGcRemark(po.customerRemark ?? "");
    setGcNotes(po.customerNotes ?? "");
    setGdsItinerary(po.gdsItinerary ?? "");
    setStatus(po.status ?? "Draft");
    setSavedId(po.id);
    setTickets(
      (po.ticketItems ?? []).length
        ? po.ticketItems.map((t: any) => ({
            paxType: t.paxType,
            alCode: t.alCode ?? "",
            documentNo: t.documentNo ?? "",
            sector: t.sector ?? "",
            passengerName: t.passengerName ?? "",
            airline: t.airline ?? "",
            gds: t.gds ?? "",
            cos: t.cos ?? "Economy",
            baseFare: t.baseFare,
            commPercent: t.commPercent,
            tax: t.tax,
            voidFee: t.voidFee,
            markup: t.markup,
            ticketStatus: t.ticketStatus ?? "New Issue",
            taxLines: (t.taxLines ?? []).map((x: any) => ({
              taxCode: x.taxCode,
              amount: x.amount,
              commPercent: x.commPercent,
            })),
          }))
        : [emptyTicket()]
    );
    setBaggage(
      (po.baggageItems ?? []).map((b: any) => ({
        type: b.type,
        description: b.description ?? "",
        passengerRef: b.passengerRef ?? "",
        refNumber: b.refNumber ?? "",
        note: b.note ?? "",
        price: b.price,
        tax: b.tax,
        serviceFee: b.serviceFee,
      }))
    );
    setServices(
      (po.otherServices ?? []).map((s: any) => ({
        type: s.type,
        description: s.description ?? "",
        passengerName: s.passengerName ?? "",
        refNumber: s.refNumber ?? "",
        price: s.price,
        tax: s.tax,
        otherFee: s.otherFee,
        serviceFee: s.serviceFee,
      }))
    );
    setPassengers(
      (po.passengers ?? []).map((p: any) => ({
        travellerName: p.travellerName ?? "",
        nationality: p.nationality ?? "",
        surname: p.surname ?? "",
        givenName: p.givenName ?? "",
        passportNumber: p.passportNumber ?? "",
        issuingCountry: p.issuingCountry ?? "",
        dateOfBirth: p.dateOfBirth ?? "",
        gender: p.gender ?? "",
        passportExpiry: p.passportExpiry ?? "",
        passportType: p.passportType ?? "Regular",
        placeOfIssue: p.placeOfIssue ?? "",
        passportIssueDate: p.passportIssueDate ?? "",
        passportRemarks: p.passportRemarks ?? "",
        identityDocType: p.identityDocType ?? "National ID",
        nationalId: p.nationalId ?? "",
        secondaryDocType: p.secondaryDocType ?? "",
        secondaryDocNumber: p.secondaryDocNumber ?? "",
        frequentFlyerAirline: p.frequentFlyerAirline ?? "",
        frequentFlyerNumber: p.frequentFlyerNumber ?? "",
        visaNumber: p.visaNumber ?? "",
        identityRemarks: p.identityRemarks ?? "",
      }))
    );
    setPayments(
      (po.payments ?? []).map((p: any) => ({
        date: p.date,
        paymentType: p.paymentType,
        mode: p.mode,
        bankAccount: p.bankAccount ?? "",
        referenceNo: p.referenceNo ?? "",
        amount: p.amount,
        ccFeePercent: p.ccFeePercent,
        remark: p.remark ?? "",
      }))
    );
  }, [existingQuery.data]);

  const customers: any[] = (customersQuery.data as any)?.customers ?? [];
  const banks: any[] = (banksQuery.data as any)?.bankAccounts ?? [];
  const customer = customers.find((c) => String(c.id) === customerId) ?? null;
  const isGeneral = isGeneralCustomer(customer);

  /** Carrier Supplier options come live from the Supplier Hub. */
  const supplierOptions = useMemo(() => {
    const rows: any[] = (suppliersQuery.data as any)?.suppliers ?? [];
    const names = rows
      .filter((r) => r.status !== "Blacklisted")
      .map((r) => (r.iataCode ? `${r.name} (${r.iataCode})` : r.name));
    return [...names, OTHER_NOT_LISTED];
  }, [suppliersQuery.data]);

  /** Booking BK Agent options come live from the Agent Hub. */
  const agentOptions = useMemo(() => {
    const rows: any[] = (agentsQuery.data as any)?.agents ?? [];
    const names = rows
      .filter((r) => r.status !== "Inactive")
      .map((r) => (r.agentCode ? `${r.name} (${r.agentCode})` : r.name));
    return [...names, OTHER_NOT_LISTED];
  }, [agentsQuery.data]);

  // Seed the first ticket row's GDS from the header (new POs only).
  // AL is intentionally left blank — it is always entered per ticket.
  useEffect(() => {
    if (editId) return;
    setTickets((prev) =>
      prev.length === 1 && !prev[0].gds && !prev[0].passengerName ? [{ ...prev[0], gds }] : prev
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gds, editId]);

  // Preselect the first hub supplier/agent so the field is not stuck on "Other".
  useEffect(() => {
    if (editId) return;
    if (!carrierSupplier && supplierOptions.length > 1) setCarrierSupplier(supplierOptions[0]);
  }, [supplierOptions, carrierSupplier, editId]);
  useEffect(() => {
    if (editId) return;
    if (!bookingAgent && agentOptions.length > 1) setBookingAgent(agentOptions[0]);
  }, [agentOptions, bookingAgent, editId]);

  /** Segment counter fed straight from the Ticket Items Detailed Ledger sectors. */
  const segmentCount = useMemo(
    () => tickets.reduce((sum, t) => sum + countSegments(String(t.sector ?? "")), 0),
    [tickets]
  );

  const totals = useMemo(
    () => calcPoTotals(tickets, baggage, services, payments),
    [tickets, baggage, services, payments]
  );

  /** PROFIT / LOSS derived straight from the signed Markup total. */
  const pl = useMemo(() => profitLoss(totals.markupTotal), [totals.markupTotal]);

  const poLocked = ["Issued", "Completed", "Invoiced"].includes(status);

  const payload = () => ({
    poNumber,
    status,
    customerId: customerId ? Number(customerId) : null,
    customerName: isGeneral ? gcBillTo.trim() || customer?.name || null : customer?.name ?? null,
    customerCode: customer?.customerCode ?? null,
    customerPhone: isGeneral ? gcPhone : null,
    contactName: isGeneral ? gcName : null,
    customerRemark: isGeneral ? gcRemark : null,
    customerNotes: isGeneral ? gcNotes : null,
    targetService:
      targetService === CUSTOM_TARGET_SERVICE
        ? customTargetService.trim() || CUSTOM_TARGET_SERVICE
        : targetService,
    airlineSelection,
    issueDate,
    dueDate,
    useCustomDueDate,
    carrierSupplier,
    gds,
    bookingAgent,
    pnr,
    bookingPnr,
    bookingPurpose,
    notes,
    postBspStockRegister: postBspStock,
    postSegmentCenter: postSegment,
    postTicketSalesLedger: postTicketLedger,
    postBspSettlementLedger: postBspSettlement,
    baseCurrency,
    gdsItinerary,
    ticketItems: tickets,
    baggageItems: enableBaggage ? baggage : [],
    otherServices: enableServices ? services : [],
    passengers,
    payments,
  });

  /** Client Account is mandatory — a PO cannot be saved or issued without a client. */
  const requireClient = () => {
    if (customerId && isGeneral && !gcBillTo.trim()) {
      setClientError("Enter the Bill To Name for the General Customer before saving.");
      clientRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    if (customerId) {
      setClientError(null);
      return true;
    }
    setClientError("Select a Client Account before saving — Contact Registry & Client Hub is a required section.");
    clientRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    return false;
  };

  const save = useMutation({
    mutationFn: async (nextStatus: string) => {
      const body = { ...payload(), status: nextStatus };
      if (savedId) {
        const res = await api["purchase-orders"][":id"].$put({
          param: { id: String(savedId) },
          json: body as any,
        });
        return res.json();
      }
      const res = await api["purchase-orders"].$post({ json: body as any });
      return res.json();
    },
    onSuccess: (data: any, nextStatus) => {
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      setStatus(nextStatus);
      const id = data?.purchaseOrder?.id;
      if (id) setSavedId(id);
      if (nextStatus === "Issued") navigate("/purchase-orders");
    },
  });

  const copyParam =
    printType === "Customer Copy" ? "customer" : printType === "Office Copy" ? "office" : "supplier";

  const openPdf = (download: boolean) => {
    if (!savedId) {
      alert("Save the purchase order first — the PDF is generated from the saved record.");
      return;
    }
    const url = `/api/purchase-orders/${savedId}/pdf?copy=${copyParam}`;
    if (download) {
      const a = document.createElement("a");
      a.href = url;
      a.download = `${poNumber}-${copyParam}.pdf`;
      a.click();
    } else {
      window.open(url, "_blank");
    }
  };

  const addPaymentEntry = () => {
    if (!paymentDraft.date || !n(paymentDraft.amount)) return;
    setPayments([...payments, paymentDraft]);
    setPaymentDraft(emptyPayment(todayIso()));
  };

  return (
    <Layout>
      <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8 sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/purchase-orders")}
            className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-blue-700 hover:border-blue-200"
          >
            <ArrowLeft size={15} />
          </button>
          <div>
            <h1 className="text-lg font-semibold text-gray-900 tracking-tight">
              Travel Sales Purchase Orders
            </h1>
            <p className="text-[11px] text-gray-400">
              {editId ? `Editing ${poNumber}` : "New purchase order · reconciliation"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <GhostButton onClick={() => requireClient() && save.mutate("Draft")}>
            <Save size={13} /> {save.isPending ? "Saving..." : "Save Draft"}
          </GhostButton>
          <AccentButton onClick={() => requireClient() && save.mutate("Issued")}>
            <CheckCircle2 size={13} /> Issue Purchase Order
          </AccentButton>
        </div>
      </div>

      <div className="flex gap-6 p-8 items-start">
        {/* ---------------- Left: form ---------------- */}
        <div className="flex-1 min-w-0 space-y-5">
          <Section
            index="1"
            title="Purchase Information & Bookings"
            subtitle={editId ? `Editing ${poNumber} · reconciliation` : "New purchase order · reconciliation"}
            icon={<Plane size={16} />}
          >
            <div className="grid grid-cols-3 gap-4">
              <Field
                label="PO Number *"
                hint={
                  poLocked ? (
                    <span className="flex items-center gap-1 text-[9px] font-semibold text-amber-600 tracking-wide">
                      <Lock size={9} /> LOCKED
                    </span>
                  ) : undefined
                }
              >
                <TextInput
                  value={poNumber}
                  onChange={setPoNumber}
                  mono
                  disabled={poLocked}
                  placeholder="AT-01-01-26-00001"
                />
              </Field>
              <Field label="Invoice Number (Auto Issued)">
                <TextInput value={invoiceNumber || "[Pending Issue]"} onChange={() => {}} mono disabled />
              </Field>
              <Field label="Target Service">
                <div className="space-y-2">
                  <SelectInput value={targetService} onChange={setTargetService} options={TARGET_SERVICES} />
                  {targetService === CUSTOM_TARGET_SERVICE && (
                    <TextInput
                      value={customTargetService}
                      onChange={setCustomTargetService}
                      placeholder="Enter custom purpose..."
                    />
                  )}
                </div>
              </Field>

              <Field label="Airline Selection">
                {/* Picking "Other Carrier" turns this same box into a typing box. */}
                <SearchableSelect
                  value={airlineSelection}
                  onChange={setAirlineSelection}
                  options={AIRLINE_OPTIONS}
                  placeholder="-- Choose airline --"
                  searchPlaceholder="Search airline name or code (EK, UL, QR)..."
                  emptyText="No airline matches that search"
                  allowCustom
                  customPlaceholder="Type carrier name / code (e.g. Air Astana KC)..."
                />
              </Field>
              <Field label="Issue Date *">
                <SmartDateInput value={issueDate} onChange={setIssueDate} />
              </Field>
              <Field
                label="Due Date *"
                hint={
                  <span className="flex items-center gap-1.5 text-[10px] text-gray-500">
                    <input
                      type="checkbox"
                      checked={useCustomDueDate}
                      onChange={(e) => setUseCustomDueDate(e.target.checked)}
                      className="w-3 h-3 rounded border-gray-300 accent-blue-600"
                    />
                    Use Custom Due Date
                  </span>
                }
              >
                <SmartDateInput value={dueDate} onChange={setDueDate} disabled={!useCustomDueDate} />
              </Field>

              <Field
                label="Carrier Supplier"
                hint={
                  <a href="/suppliers" className="text-[9px] font-semibold text-blue-600 tracking-wide hover:underline">
                    [ OPEN SUPPLIER HUB ]
                  </a>
                }
              >
                <HubCombo
                  value={carrierSupplier}
                  onChange={setCarrierSupplier}
                  options={supplierOptions}
                  empty="No suppliers in the Supplier Hub yet"
                  placeholder="Type supplier name..."
                />
              </Field>
              <Field label="GDS Engine">
                <HubCombo
                  value={gds}
                  onChange={setGds}
                  options={[...TICKET_GDS_OPTIONS]}
                  placeholder="Type GDS name..."
                />
              </Field>
              <Field
                label="Booking BK Agent"
                hint={
                  <a href="/agents" className="text-[9px] font-semibold text-blue-600 tracking-wide hover:underline">
                    [ OPEN AGENT HUB ]
                  </a>
                }
              >
                <HubCombo
                  value={bookingAgent}
                  onChange={setBookingAgent}
                  options={agentOptions}
                  empty="No agents in the Agent Hub yet"
                  placeholder="Type agent name..."
                />
              </Field>

              <Field label="Airline PNR *" hint={<span className="text-[10px] text-gray-400 font-mono">{pnr.length}/12</span>}>
                <TextInput value={pnr} onChange={(v) => setPnr(sanitizePnr(v))} mono placeholder="AAAAAA" />
              </Field>
              <Field label="Booking PNR" hint={<span className="text-[10px] text-gray-400 font-mono">{bookingPnr.length}/12</span>}>
                <TextInput value={bookingPnr} onChange={(v) => setBookingPnr(sanitizePnr(v))} mono placeholder="BBBBBB" />
              </Field>
              <Field label="Booking Purpose *">
                <HubCombo
                  value={bookingPurpose}
                  onChange={setBookingPurpose}
                  options={[...BOOKING_PURPOSES]}
                  placeholder="Type booking purpose..."
                />
              </Field>

              <Field label="Internal Remarks / Notes" className="col-span-3">
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Internal staff instructions..."
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </Field>
            </div>

            <div className="mt-4 pt-4 border-t border-gray-100">
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-1.5">
                  <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-blue-500">
                    Segment Counter
                  </span>
                  <span className="text-[13px] font-semibold tabular-nums text-blue-700">
                    {segmentCount} SEG
                  </span>
                  <span className="text-[9px] text-blue-400">from ticket ledger sectors</span>
                </span>
                <p className="text-[10px] text-gray-400 italic">
                  Triggered by Carrier Supplier: {carrierSupplier || "—"}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-3">
                <CheckPill checked={postBspStock} onChange={setPostBspStock} label="BSP Stock Register" />
                <CheckPill checked={postSegment} onChange={setPostSegment} label="Segment Center" />
                <CheckPill checked={postTicketLedger} onChange={setPostTicketLedger} label="Ticket Sales Ledger" />
                <CheckPill checked={postBspSettlement} onChange={setPostBspSettlement} label="BSP Settlement Ledger" />
              </div>
            </div>
          </Section>

          {/* ---------------- 2. Client ---------------- */}
          <Section
            index="2"
            title="Contact Registry & Client Hub"
            subtitle="Select a customer account below from the client directory or onboard a new partner"
            icon={<Users size={16} />}
            actions={
              <GhostButton onClick={() => navigate("/customers")} className="bg-gray-900 text-white border-gray-900 hover:text-white">
                <Plus size={13} /> Add Client
              </GhostButton>
            }
          >
            <div ref={clientRef} className="grid grid-cols-[1fr_1.4fr] gap-5 items-start">
              <Field label="Select Client Account *">
                <div className={clientError ? "rounded-lg ring-2 ring-red-400" : ""}>
                <SearchableSelect
                  value={customerId}
                  onChange={(v) => {
                    setCustomerId(v);
                    if (v) setClientError(null);
                  }}
                  options={customers.map((c) => ({
                    value: String(c.id),
                    label: `${c.name} (${c.customerCode ?? "CUST"})`,
                    hint: [c.customerCode, c.customerType, c.phone, c.email].filter(Boolean).join(" · "),
                    keywords: [c.customerCode, c.customerType, c.phone, c.email, c.company, c.classification]
                      .filter(Boolean)
                      .join(" "),
                  }))}
                  placeholder="-- Choose client --"
                  searchPlaceholder="Search name, code, phone or email..."
                  emptyText="No client account matches"
                />
                </div>
                {clientError && <p className="text-[11px] font-medium text-red-600 mt-1.5">{clientError}</p>}
              </Field>

              <div className="bg-gray-900 rounded-xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-blue-300 bg-blue-500/10 border border-blue-400/20 px-2 py-1 rounded-md">
                    Approved Limits
                  </span>
                  <span
                    className={`text-[10px] font-semibold tracking-wide ${
                      !customer
                        ? "text-gray-500"
                        : customer.status === "Active"
                        ? "text-emerald-400"
                        : "text-amber-400"
                    }`}
                  >
                    {customer ? customer.status.toUpperCase() : "NO CLIENT"}
                  </span>
                </div>
                <p className="text-white text-[15px] font-semibold">{customer?.name ?? "N/A"}</p>
                <p className="text-[11px] text-gray-500 mb-4">{customer?.email || "No email bound"}</p>
                <div className="grid grid-cols-4 gap-3">
                  <MiniStat label="Ceiling Limit" value={`LKR ${fmtNumber(customer?.creditLimit ?? 0)}`} />
                  <MiniStat label="Outstanding Debt" value={`LKR ${fmtNumber(customer?.outstandingBalance ?? 0)}`} />
                  <MiniStat
                    label="Available Booking Credit"
                    value={`LKR ${fmtNumber(customer?.availableCredit ?? 0)}`}
                    accent="text-emerald-400"
                  />
                  <MiniStat
                    label="Credit Utilised"
                    value={`LKR ${fmtNumber(customer?.outstandingBalance ?? 0)} (${
                      customer?.creditLimit
                        ? Math.round(((customer.outstandingBalance ?? 0) / customer.creditLimit) * 100)
                        : 0
                    }%)`}
                  />
                </div>
              </div>
            </div>
            {isGeneral && (
              <div className="mt-5">
                <GeneralCustomerPanel
                  billToHint="Printed on the PO and carried onto the invoice as BILL TO"
                  value={{ billToName: gcBillTo, contactNo: gcPhone, customerName: gcName, remark: gcRemark, notes: gcNotes }}
                  onChange={(p) => {
                    if (p.billToName !== undefined) setGcBillTo(p.billToName);
                    if (p.contactNo !== undefined) setGcPhone(p.contactNo);
                    if (p.customerName !== undefined) setGcName(p.customerName);
                    if (p.remark !== undefined) setGcRemark(p.remark);
                    if (p.notes !== undefined) setGcNotes(p.notes);
                  }}
                />
              </div>
            )}
          </Section>

          {/* ---------------- 3 + 4 ---------------- */}
          <TicketLedgerSection
            tickets={tickets}
            setTickets={setTickets}
            autoCopy={autoCopy}
            setAutoCopy={setAutoCopy}
            defaultGds={gds}
          />

          {/* ---------------- 5. Baggage ---------------- */}
          <Section
            index="5"
            title="BAGGAGE AND ADD-ONS"
            subtitle="Add-on baggage, seat selections, meals, priority services"
            icon={<Luggage size={16} />}
            actions={
              <>
                <CheckPill checked={enableBaggage} onChange={setEnableBaggage} label="Add Baggage Addon List" />
                <GhostButton
                  onClick={() => setBaggage([...baggage, emptyBaggage()])}
                  className="border-blue-200 text-blue-700"
                >
                  <Plus size={13} /> Add Baggage Category
                </GhostButton>
              </>
            }
          >
            {!enableBaggage ? (
              <p className="text-sm text-gray-400">Baggage add-ons disabled for this purchase order.</p>
            ) : baggage.length === 0 ? (
              <div className="text-center text-sm text-gray-400 py-8 border border-dashed border-gray-200 rounded-xl">
                No baggage or add-on lines recorded.
              </div>
            ) : (
              <LineTable
                head={["Type", "Ancillary Description", "Passenger Ref", "Ref", "Note", "Price", "Tax", "Svc Fee (GHA)", "Total", ""]}
                widths="grid-cols-[140px_minmax(220px,1fr)_140px_110px_minmax(160px,1fr)_100px_90px_110px_125px_28px]"
                minWidth="min-w-[1340px]"
                rows={baggage.map((b, i) => ({
                  key: i,
                  cells: [
                    <SelectInput value={b.type} onChange={(v) => setBaggage(patch(baggage, i, { type: v }))} options={BAGGAGE_TYPES} />,
                    <TextInput
                      value={b.description}
                      onChange={(v) => setBaggage(patch(baggage, i, { description: v }))}
                      placeholder="Ancillary check-in standard locker"
                    />,
                    <TextInput
                      value={b.passengerRef}
                      onChange={(v) => setBaggage(patch(baggage, i, { passengerRef: v }))}
                      placeholder="Primary Passenger"
                    />,
                    <TextInput
                      value={b.refNumber}
                      onChange={(v) => setBaggage(patch(baggage, i, { refNumber: v }))}
                      mono
                      upper
                      placeholder="REF-0001"
                    />,
                    <TextInput
                      value={b.note}
                      onChange={(v) => setBaggage(patch(baggage, i, { note: v }))}
                      placeholder="Note"
                    />,
                    <NumberInput value={b.price} onChange={(v) => setBaggage(patch(baggage, i, { price: v }))} />,
                    <NumberInput value={b.tax} onChange={(v) => setBaggage(patch(baggage, i, { tax: v }))} />,
                    <NumberInput
                      value={b.serviceFee}
                      onChange={(v) => setBaggage(patch(baggage, i, { serviceFee: v }))}
                      className="text-emerald-700"
                    />,
                    <p className="text-right text-[13px] font-semibold text-gray-900 py-2 tabular-nums">
                      LKR {fmtNumber(calcBaggage(b))}
                    </p>,
                    <RemoveBtn onClick={() => setBaggage(baggage.filter((_, x) => x !== i))} />,
                  ],
                }))}
              />
            )}
          </Section>

          {/* ---------------- 6. Other services ---------------- */}
          <Section
            index="6"
            title="OTHER SERVICES"
            subtitle="Manage supplementary ancillary services (Visas, hotels, transfers, tours, custom bookings)"
            icon={<Sparkles size={16} />}
            actions={
              <>
                <CheckPill checked={enableServices} onChange={setEnableServices} label="ENABLE SUPPLEMENTS" />
                <GhostButton
                  onClick={() => setServices([...services, emptyService()])}
                  className="border-blue-200 text-blue-700"
                >
                  <Plus size={13} /> Add Another Service
                </GhostButton>
              </>
            }
          >
            {!enableServices ? (
              <p className="text-sm text-gray-400">Supplementary services disabled for this purchase order.</p>
            ) : services.length === 0 ? (
              <div className="text-center text-sm text-gray-400 py-8 border border-dashed border-gray-200 rounded-xl">
                No supplementary services recorded.
              </div>
            ) : (
              <LineTable
                head={["Type", "Service Description", "Passenger Name", "Ref #", "Price", "Tax", "Other Fee", "Svc Fee (Markup)", "Total", ""]}
                widths="grid-cols-[140px_minmax(320px,2fr)_minmax(130px,1fr)_110px_100px_90px_100px_115px_125px_28px]"
                minWidth="min-w-[1380px]"
                rows={services.map((s, i) => ({
                  key: i,
                  cells: [
                    <SelectInput value={s.type} onChange={(v) => setServices(patch(services, i, { type: v }))} options={PO_SERVICE_TYPES} />,
                    <TextInput
                      value={s.description}
                      onChange={(v) => setServices(patch(services, i, { description: v }))}
                      placeholder="High Commission Rapid Submission"
                    />,
                    <TextInput
                      value={s.passengerName}
                      onChange={(v) => setServices(patch(services, i, { passengerName: v }))}
                      placeholder="Lead Passenger"
                    />,
                    <TextInput
                      value={s.refNumber}
                      onChange={(v) => setServices(patch(services, i, { refNumber: v }))}
                      mono
                      upper
                      placeholder="VFS-992191"
                    />,
                    <NumberInput value={s.price} onChange={(v) => setServices(patch(services, i, { price: v }))} />,
                    <NumberInput value={s.tax} onChange={(v) => setServices(patch(services, i, { tax: v }))} />,
                    <NumberInput value={s.otherFee} onChange={(v) => setServices(patch(services, i, { otherFee: v }))} />,
                    <NumberInput
                      value={s.serviceFee}
                      onChange={(v) => setServices(patch(services, i, { serviceFee: v }))}
                      className="text-emerald-700"
                    />,
                    <p className="text-right text-[13px] font-semibold text-gray-900 py-2 tabular-nums">
                      LKR {fmtNumber(calcService(s))}
                    </p>,
                    <RemoveBtn onClick={() => setServices(services.filter((_, x) => x !== i))} />,
                  ],
                }))}
              />
            )}
          </Section>

          {/* ---------------- 7. APIS ---------------- */}
          <PassengerInfoSection
            passengers={passengers}
            setPassengers={setPassengers}
            tickets={tickets}
            showPassport={showPassport}
            setShowPassport={setShowPassport}
            showIdentity={showIdentity}
            setShowIdentity={setShowIdentity}
          />

          {/* ---------------- 8. Flight segments ---------------- */}
          <Section
            index="8"
            title="FLIGHT SEGMENT DETAILS"
            subtitle="Paste the raw GDS itinerary here. Stored with the purchase order for reference."
            icon={<FileText size={16} />}
          >
            <Field label="GDS Itinerary Paste">
              <textarea
                value={gdsItinerary}
                onChange={(e) => setGdsItinerary(e.target.value)}
                rows={6}
                placeholder=" 1 UL 225 Y 19AUG CMBDXB HK2  0130  0430   19AUG  E  UL/ABCDEF"
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-[12px] font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </Field>
          </Section>

          {/* ---------------- 9. Payments ---------------- */}
          <Section
            index="9"
            title="PAYMENT DETAILS"
            subtitle="Record customer payments, supplier payments, deposits, advances, settlements, refunds, and cheque collections."
            icon={<CreditCard size={16} />}
          >
            <div className="border border-gray-200 rounded-xl overflow-hidden mb-5">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400 border-b border-gray-200">
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Payment Type</th>
                    <th className="px-3 py-2.5">Mode</th>
                    <th className="px-3 py-2.5">Bank / Account</th>
                    <th className="px-3 py-2.5">Reference No</th>
                    <th className="px-3 py-2.5 text-right">Amount (LKR)</th>
                    <th className="px-3 py-2.5 text-right">CC Fee %</th>
                    <th className="px-3 py-2.5 text-right">CC Fee Amount</th>
                    <th className="px-3 py-2.5 text-right">Net Amount (LKR)</th>
                    <th className="px-3 py-2.5">Remark</th>
                    <th className="px-3 py-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-3 py-8 text-center text-sm text-gray-400">
                        No payment details recorded for this purchase order yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p, i) => {
                      const c = calcPayment(p);
                      return (
                        <tr key={i} className="border-b border-gray-50">
                          <td className="px-3 py-2.5 font-mono">{fmtDateShort(p.date)}</td>
                          <td className="px-3 py-2.5">{p.paymentType}</td>
                          <td className="px-3 py-2.5">{p.mode}</td>
                          <td className="px-3 py-2.5">{p.bankAccount || "-"}</td>
                          <td className="px-3 py-2.5 font-mono">{p.referenceNo || "-"}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtNumber(c.amount)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtNumber(n(p.ccFeePercent))}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-red-600">{fmtNumber(c.ccFeeAmount)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmtNumber(c.netAmount)}</td>
                          <td className="px-3 py-2.5 text-gray-500">{p.remark || "-"}</td>
                          <td className="px-3 py-2.5 text-center">
                            <RemoveBtn onClick={() => setPayments(payments.filter((_, x) => x !== i))} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {editId ? <LinkedPaymentsPanel poId={editId} /> : null}

            <div className="bg-gray-50 border border-gray-200 rounded-xl p-5">
              <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-gray-500 mb-4">
                Record New Payment Entry
              </p>
              <div className="grid grid-cols-3 gap-4">
                <Field label="Date *">
                  <DateInput value={paymentDraft.date} onChange={(v) => setPaymentDraft({ ...paymentDraft, date: v })} />
                </Field>
                <Field label="Payment Type *">
                  <SelectInput
                    value={paymentDraft.paymentType}
                    onChange={(v) => setPaymentDraft({ ...paymentDraft, paymentType: v })}
                    options={PO_PAYMENT_TYPES}
                  />
                </Field>
                <Field label="Mode *">
                  <SelectInput
                    value={paymentDraft.mode}
                    onChange={(v) => setPaymentDraft({ ...paymentDraft, mode: v })}
                    options={PO_PAYMENT_MODES}
                  />
                </Field>
                <Field label="Bank / Account *">
                  <SelectInput
                    value={paymentDraft.bankAccount}
                    onChange={(v) => setPaymentDraft({ ...paymentDraft, bankAccount: v })}
                    options={banks.map((b) => `${b.bankName}${b.accountNumber ? ` — ${b.accountNumber}` : ""}`)}
                    placeholder="Select bank account"
                  />
                </Field>
                <Field label="Reference No *">
                  <TextInput
                    value={paymentDraft.referenceNo}
                    onChange={(v) => setPaymentDraft({ ...paymentDraft, referenceNo: v })}
                    placeholder="TXN ID, CHEQUE NO, ETC."
                  />
                </Field>
                <Field label="Amount (LKR) *">
                  <NumberInput
                    value={paymentDraft.amount}
                    onChange={(v) => setPaymentDraft({ ...paymentDraft, amount: v })}
                    align="left"
                  />
                </Field>
                <Field label="CC Fee %">
                  <NumberInput
                    value={paymentDraft.ccFeePercent}
                    onChange={(v) => setPaymentDraft({ ...paymentDraft, ccFeePercent: v })}
                    align="left"
                  />
                </Field>
                <Field label="Remark" className="col-span-2">
                  <div className="flex gap-3">
                    <TextInput
                      value={paymentDraft.remark}
                      onChange={(v) => setPaymentDraft({ ...paymentDraft, remark: v })}
                      placeholder="Add payment notes, settlement info..."
                    />
                    <button
                      onClick={addPaymentEntry}
                      className="shrink-0 flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 rounded-lg"
                    >
                      <Plus size={13} /> ADD PAYMENT
                    </button>
                  </div>
                </Field>
              </div>
            </div>

            <div className="mt-5 bg-gray-50 border border-gray-200 rounded-xl px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-500">
                  Payment Statistics Summary
                </p>
                <p className="text-[11px] text-gray-400">Real-time balances of registered transactions for this PO.</p>
              </div>
              <div className="flex items-center gap-8">
                <StatInline
                  label="PO Lines Received"
                  value={`LKR ${fmtNumber(totals.totalReceived)}`}
                  accent="text-emerald-600"
                />
                <StatInline
                  label="Linked Receipts / Cash"
                  value={`LKR ${fmtNumber(linkedSummary.received)}`}
                  accent="text-emerald-600"
                />
                <StatInline label="Total Paid" value={`LKR ${fmtNumber(totals.totalPaid + linkedSummary.paidOut)}`} accent="text-red-600" />
                <StatInline
                  label="Net Cash Position"
                  value={`LKR ${fmtNumber(totals.netCashPosition + linkedSummary.received - linkedSummary.paidOut)}`}
                />
              </div>
            </div>
          </Section>
        </div>

        {/* ---------------- Right: sticky audit rail ---------------- */}
        <div className="w-[23%] min-w-[248px] max-w-[300px] shrink-0 space-y-5 sticky top-24">
          <div className="bg-gray-900 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-4">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-white uppercase">Purchase Order</p>
              <span className="text-[9px] font-semibold tracking-wide uppercase text-emerald-400 bg-emerald-500/10 border border-emerald-400/20 px-2 py-1 rounded-md">
                {status === "Draft" ? (editId ? "Draft" : "New Draft") : status}
              </span>
            </div>

            <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase mb-3">
              Financial Audit Summary
            </p>
            <AuditRow label="Base Fare" value={totals.baseFareTotal} />
            <AuditRow
              label="Commission Taken"
              value={totals.commissionTotal}
              accent={totals.commissionTotal < 0 ? "text-red-400" : "text-emerald-400"}
            />
            <AuditRow label="Taxes & Levies" value={totals.taxTotal} />
            <AuditRow
              label="Markup"
              value={totals.markupTotal}
              accent={
                totals.markupTotal > 0 ? "text-emerald-400" : totals.markupTotal < 0 ? "text-red-400" : "text-blue-300"
              }
            />

            <div className="border-t border-white/10 mt-3 pt-3">
              <AuditRow label="Net Payable (Supplier)" value={totals.netPayableSupplier} accent="text-red-400" />
              <AuditRow label="Combined Ticket Total" value={totals.combinedTicketTotal} />
            </div>

            <div className="border-t border-white/10 mt-3 pt-3">
              <AuditRow label="Baggage and Add-ons" value={totals.baggageTotal} />
              <AuditRow label="Other Services" value={totals.otherServicesTotal} />
            </div>

            <div className="border-t border-white/10 mt-3 pt-4">
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase">
                Grand Total Due — Customer
              </p>
              <p className="text-xl font-semibold text-white mt-1 tabular-nums break-words">
                LKR {fmtNumber(totals.grandTotalCustomer)}
              </p>
              {/* Profit / Loss is never typed — it is the signed Markup total. */}
              <p
                className={`text-[11px] mt-1 font-medium ${
                  pl.kind === "PROFIT" ? "text-emerald-400" : pl.kind === "LOSS" ? "text-red-400" : "text-gray-400"
                }`}
              >
                {pl.kind === "PROFIT" ? "▲ " : pl.kind === "LOSS" ? "▼ " : ""}
                {pl.text}
              </p>
            </div>

            <div className="mt-4">
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase mb-1.5">
                Base Currency
              </p>
              <select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
              >
                <option className="text-gray-900">LKR</option>
              </select>
            </div>

            <div className="mt-4 space-y-1.5 text-[11px] text-gray-400">
              <p className="flex items-center gap-2">
                <Plane size={12} /> {airlineSelection}
              </p>
              <p className="flex items-center gap-2">
                <Building2 size={12} /> {carrierSupplier}
              </p>
            </div>

            <div className="mt-4">
              <p className="text-[9px] font-semibold tracking-[0.12em] text-gray-500 uppercase mb-1.5">
                Outstanding Debt
              </p>
              <div className="bg-red-500/10 border-l-2 border-red-500 rounded-r-lg px-3 py-2.5">
                <p className="text-[10px] text-gray-400">Outstanding Debt (Left for Billing)</p>
                <p className="text-lg font-semibold text-red-400 tabular-nums font-mono">
                  LKR {fmtNumber(totals.outstandingDebt)}
                </p>
              </div>
            </div>

            <div className="border-t border-white/10 mt-4 pt-4 space-y-2.5">
              <button
                onClick={() => requireClient() && save.mutate("Issued")}
                disabled={save.isPending}
                className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-lg"
              >
                <CheckCircle2 size={15} /> Issue Purchase Order
              </button>
              <button
                onClick={() => requireClient() && save.mutate("Draft")}
                disabled={save.isPending}
                className="w-full flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-60 text-white text-sm font-medium py-2.5 rounded-lg"
              >
                <Save size={15} /> Save Draft
              </button>
              <p className="text-[10px] text-gray-500 italic text-center">
                Auto-posts customer &amp; supplier ledger on issue
              </p>
            </div>
          </div>

          {/* PO approval panel */}
          <div className="bg-white border border-gray-200 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-gray-900 uppercase">
                PO Approval Panel
              </p>
              <span className="text-[9px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-100 px-2 py-1 rounded-md">
                {status}
              </span>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-[12px] text-amber-800 mb-4">
              ◆ {status === "Issued"
                ? "This purchase order has been issued and posted to the ledgers."
                : "Draft status PO awaiting administrator approval signature. Review totals before issuing."}
            </div>

            <button
              onClick={() => requireClient() && save.mutate("Draft")}
              disabled={save.isPending}
              className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-lg mb-2.5"
            >
              <Save size={14} /> Save GDS Draft
            </button>
            <button
              onClick={() => requireClient() && save.mutate("Issued")}
              disabled={save.isPending}
              className="w-full flex items-center justify-center gap-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-lg mb-4"
            >
              <CheckCircle2 size={14} /> ISSUE &amp; POST LEDGERS
            </button>

            <div className="border border-gray-200 rounded-lg p-3.5">
              <p className="text-[10px] font-semibold tracking-[0.1em] text-gray-500 uppercase mb-2 flex items-center gap-1.5">
                <Printer size={12} /> Print &amp; PDF Desk
              </p>
              <Field label="Print Type">
                <SelectInput
                  value={printType}
                  onChange={setPrintType}
                  options={["Supplier Copy", "Customer Copy", "Office Copy"]}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button
                  onClick={() => openPdf(false)}
                  className="flex items-center justify-center gap-1.5 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold py-2.5 rounded-lg"
                >
                  <Printer size={13} /> PRINT
                </button>
                <button
                  onClick={() => openPdf(true)}
                  className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 rounded-lg"
                >
                  <Download size={13} /> DOWNLOAD
                </button>
              </div>
            </div>
          </div>

          {/* Automatic invoicing panel */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-gray-900 uppercase mb-3">
              Automatic Invoicing Panel
            </p>
            <div className="flex items-center justify-between py-1.5 text-[12px]">
              <span className="text-gray-500">Target Invoice No.</span>
              <span className="font-semibold text-gray-900">[Pending Issue]</span>
            </div>
            <div className="flex items-center justify-between py-1.5 text-[12px] border-b border-gray-100 pb-3">
              <span className="text-gray-500">Billable Account</span>
              <span className="font-semibold text-gray-900">{customer?.name ?? "N/A"}</span>
            </div>
            <p className="text-[11px] text-gray-500 border border-gray-200 rounded-lg p-3 mt-3 leading-relaxed">
              <span className="font-semibold text-gray-700">BSP Billing Ledger Rules:</span> When approved, a
              corresponding invoice is instantly cleared in Customer ledgers.
            </p>
          </div>
        </div>
      </div>
    </Layout>
  );
}

function patch<T>(list: T[], i: number, p: Partial<T>): T[] {
  return list.map((x, idx) => (idx === i ? { ...x, ...p } : x));
}

function RemoveBtn({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-gray-300 hover:text-red-600 py-2" title="Remove line">
      <Trash2 size={14} />
    </button>
  );
}

function LineTable({
  head,
  widths,
  rows,
  minWidth = "min-w-[1050px]",
}: {
  head: string[];
  widths: string;
  rows: { key: number; cells: React.ReactNode[] }[];
  /** Wider tables (baggage, other services) need a bigger scroll floor. */
  minWidth?: string;
}) {
  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <div className={`${minWidth} border border-gray-200 rounded-xl`}>
        <div
          className={`grid ${widths} gap-3 px-4 py-2.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-gray-400 border-b border-gray-200`}
        >
          {head.map((h, i) => (
            <span key={i} className={i >= head.length - 3 ? "text-right" : ""}>
              {h}
            </span>
          ))}
        </div>
        {rows.map((r) => (
          <div key={r.key} className={`grid ${widths} gap-3 px-4 py-2.5 border-b border-gray-50 last:border-0 items-center`}>
            {r.cells.map((c, i) => (
              <div key={i}>{c}</div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniStat({ label, value, accent = "text-white" }: { label: string; value: string; accent?: string }) {
  return (
    <div>
      <p className="text-[8px] font-semibold uppercase tracking-[0.1em] text-gray-500">{label}</p>
      <p className={`text-[11px] font-mono font-semibold mt-1 ${accent}`}>{value}</p>
    </div>
  );
}

function StatInline({ label, value, accent = "text-gray-900" }: { label: string; value: string; accent?: string }) {
  return (
    <div className="text-right">
      <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-gray-400">{label}</p>
      <p className={`text-[13px] font-semibold font-mono ${accent}`}>{value}</p>
    </div>
  );
}

function AuditRow({ label, value, accent = "text-white" }: { label: string; value: number; accent?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-[5px] border-b border-white/5">
      <span className="text-[11px] leading-tight text-gray-400 min-w-0">{label}</span>
      <span className={`text-[12px] font-semibold font-mono whitespace-nowrap ${accent}`}>LKR {fmtNumber(value)}</span>
    </div>
  );
}
