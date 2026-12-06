import type {
  PoBaggageItem,
  PoOtherService,
  PoPaymentEntry,
  PoTicketItem,
} from "../types/po";

export const n = (v: any) => (v === undefined || v === null || v === "" ? 0 : Number(v) || 0);
export const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Segment counter derived from a sector string.
 * CMB-MAA => 1 segment, CMB-MAA-CMB => 2 segments, CMB/DXB/LHR/DXB/CMB => 4 segments.
 */
export function countSegments(sector: string | null | undefined): number {
  const codes = String(sector ?? "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((x) => /^[A-Z]{3}$/.test(x));
  return Math.max(0, codes.length - 1);
}

export type TaxLineCalc = {
  taxCode: string;
  amount: number;
  commPercent: number;
  commAmount: number;
  /** T/Tax Amount = Tax + Com Amt (same sign logic as the base fare). */
  netTax: number;
};

export type TicketCalc = {
  baseFare: number;
  commPercent: number;
  /** Signed commission on the base fare: Base Fare × Com %. */
  commAmount: number;
  /** Net Fare = Base Fare + Com Amt (the Com % sign sets the direction). */
  netFare: number;
  tax: number;
  balancePayable: number;
  voidFee: number;
  markup: number;
  lineTotal: number;
  /** Gross tax lines total, before Com % adjustment. */
  taxLinesTotal: number;
  /** Total commission deducted across the tax lines. */
  taxCommTotal: number;
  /** Sum of the T/Tax Amounts (adjusted tax). */
  netTaxTotal: number;
  taxLineCalcs: TaxLineCalc[];
  segments: number;
};

export function calcTaxLine(x: { taxCode?: string; amount: number | string; commPercent: number | string }): TaxLineCalc {
  const amount = n(x.amount);
  const commPercent = n(x.commPercent);
  const commAmount = r2((amount * commPercent) / 100);
  // The Com % sign sets the direction: T/Tax Amount = Tax + Com Amt.
  // -10% on a 20,000 tax gives 18,000; +10% gives 22,000. Each line is
  // calculated independently.
  return { taxCode: String(x.taxCode ?? ""), amount, commPercent, commAmount, netTax: r2(amount + commAmount) };
}

export function calcTicket(t: PoTicketItem): TicketCalc {
  const baseFare = n(t.baseFare);
  const commPercent = n(t.commPercent);
  const commAmount = r2((baseFare * commPercent) / 100);
  // The Com % sign sets the direction of the commission:
  //   100,000 @ -7% -> Com Amt -7,000 -> Net Fare  93,000
  //   100,000 @ +7% -> Com Amt +7,000 -> Net Fare 107,000
  const netFare = r2(baseFare + commAmount);
  const taxLineCalcs = (t.taxLines ?? []).map(calcTaxLine);
  const taxLinesTotal = r2(taxLineCalcs.reduce((s, x) => s + x.amount, 0));
  const taxCommTotal = r2(taxLineCalcs.reduce((s, x) => s + x.commAmount, 0));
  const netTaxTotal = r2(taxLineCalcs.reduce((s, x) => s + x.netTax, 0));
  // The Tax column carries the T/Tax Amount — taxes after the Com % adjustment.
  const tax = taxLineCalcs.length > 0 ? netTaxTotal : n(t.tax);
  const voidFee = n(t.voidFee);
  const markup = n(t.markup);
  return {
    baseFare,
    commPercent,
    commAmount,
    netFare,
    tax,
    balancePayable: r2(netFare + tax + voidFee),
    voidFee,
    markup,
    // Combined Ticket Total = Net Payable (Supplier) + Markup.
    lineTotal: r2(netFare + tax + voidFee + markup),
    taxLinesTotal,
    taxCommTotal,
    netTaxTotal,
    taxLineCalcs,
    segments: countSegments(t.sector),
  };
}

export const calcBaggage = (b: PoBaggageItem) => r2(n(b.price) + n(b.tax) + n(b.serviceFee));

export const calcService = (s: PoOtherService) =>
  r2(n(s.price) + n(s.tax) + n(s.otherFee) + n(s.serviceFee));

export function calcPayment(p: PoPaymentEntry) {
  const amount = n(p.amount);
  const ccFeeAmount = r2((amount * n(p.ccFeePercent)) / 100);
  return { amount, ccFeeAmount, netAmount: r2(amount - ccFeeAmount) };
}

const RECEIVED_TYPES = ["Customer Payment", "Advance", "Deposit", "Cheque Collection"];
const PAID_TYPES = ["Supplier Payment", "BSP Settlement", "Refund"];

export function calcPoTotals(
  tickets: PoTicketItem[],
  baggage: PoBaggageItem[],
  services: PoOtherService[],
  payments: PoPaymentEntry[]
) {
  const t = tickets.map(calcTicket);
  const baseFareTotal = r2(t.reduce((s, x) => s + x.baseFare, 0));
  // Commission Taken keeps the Com % sign.
  const ticketCommission = r2(t.reduce((s, x) => s + x.commAmount, 0));
  const taxCommission = r2(t.reduce((s, x) => s + x.taxCommTotal, 0));
  const commissionTotal = r2(ticketCommission + taxCommission);
  const markupTotal = r2(t.reduce((s, x) => s + x.markup, 0));
  const taxTotal = r2(t.reduce((s, x) => s + x.tax, 0));
  const voidFeeTotal = r2(t.reduce((s, x) => s + x.voidFee, 0));
  const netCarrierFare = r2(t.reduce((s, x) => s + x.netFare, 0));
  const combinedTicketTotal = r2(t.reduce((s, x) => s + x.lineTotal, 0));
  // Net Payable (Supplier) = Net Fare (Base Fare + Com Amt) + Taxes & Levies,
  // void fees included.
  const netPayableSupplier = r2(t.reduce((s, x) => s + x.balancePayable, 0));
  const baggageTotal = r2(baggage.reduce((s, b) => s + calcBaggage(b), 0));
  const otherServicesTotal = r2(services.reduce((s, x) => s + calcService(x), 0));
  const grandTotalCustomer = r2(combinedTicketTotal + baggageTotal + otherServicesTotal);
  const serviceProfit = r2(
    baggage.reduce((s, b) => s + n(b.serviceFee), 0) + services.reduce((s, x) => s + n(x.serviceFee), 0)
  );
  /**
   * Profit / Loss is NEVER entered by hand — it is the signed Markup total from
   * the Ticket Items Detailed Ledger. Positive = PROFIT, negative = LOSS,
   * zero = no profit / no loss.
   */
  const profitTotal = markupTotal;
  const totalReceived = r2(
    payments.filter((p) => RECEIVED_TYPES.includes(p.paymentType)).reduce((s, p) => s + n(p.amount), 0)
  );
  const totalPaid = r2(
    payments.filter((p) => PAID_TYPES.includes(p.paymentType)).reduce((s, p) => s + n(p.amount), 0)
  );

  return {
    perTicket: t,
    baseFareTotal,
    ticketCommission,
    taxCommission,
    commissionTotal,
    markupTotal,
    taxTotal,
    voidFeeTotal,
    netCarrierFare,
    combinedTicketTotal,
    netPayableSupplier,
    baggageTotal,
    otherServicesTotal,
    grandTotalCustomer,
    profitTotal,
    totalReceived,
    totalPaid,
    netCashPosition: r2(totalReceived - totalPaid),
    outstandingDebt: r2(grandTotalCustomer - totalReceived),
  };
}
