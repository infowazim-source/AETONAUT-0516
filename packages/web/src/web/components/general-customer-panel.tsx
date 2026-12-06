import { UserRound } from "lucide-react";

/**
 * "General Customer" is the catch-all account for walk-ins. It has no real profile, so
 * whenever it is picked the operator keys the person's details in by hand on the document.
 */
export const GENERAL_CUSTOMER_NAME = "general customer";

export function isGeneralCustomer(c: { name?: string | null } | null | undefined): boolean {
  return (c?.name ?? "").trim().toLowerCase() === GENERAL_CUSTOMER_NAME;
}

export type GeneralCustomerDetails = {
  /** Printed on the document as BILL TO. */
  billToName: string;
  contactNo: string;
  /** The actual person behind the walk-in — internal, not printed. */
  customerName: string;
  remark: string;
  notes: string;
};

const inputCls =
  "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-200 focus:border-amber-300";
const labelCls = "block text-[11px] font-semibold uppercase tracking-[0.09em] text-gray-500 mb-1.5";

export function GeneralCustomerPanel({
  value,
  onChange,
  billToHint = "Printed on the document as BILL TO",
}: {
  value: GeneralCustomerDetails;
  onChange: (patch: Partial<GeneralCustomerDetails>) => void;
  billToHint?: string;
}) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4" data-testid="general-customer-panel">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
          <UserRound size={15} />
        </div>
        <div>
          <div className="text-sm font-semibold text-gray-900">General Customer — manual details</div>
          <div className="text-[11px] text-gray-500">Enter the walk-in client's details for this document.</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div>
          <label className={labelCls}>Bill To Name *</label>
          <input
            value={value.billToName}
            onChange={(e) => onChange({ billToName: e.target.value })}
            placeholder="Name to show on the invoice"
            className={inputCls}
          />
          <p className="text-[10px] text-gray-400 mt-1">{billToHint}</p>
        </div>
        <div>
          <label className={labelCls}>Contact No</label>
          <input
            value={value.contactNo}
            onChange={(e) => onChange({ contactNo: e.target.value })}
            placeholder="07X XXX XXXX"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Customer Name</label>
          <input
            value={value.customerName}
            onChange={(e) => onChange({ customerName: e.target.value })}
            placeholder="Person we dealt with"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Remark</label>
          <textarea
            value={value.remark}
            onChange={(e) => onChange({ remark: e.target.value })}
            rows={2}
            className={inputCls}
          />
        </div>
        <div className="col-span-2">
          <label className={labelCls}>Notes</label>
          <textarea
            value={value.notes}
            onChange={(e) => onChange({ notes: e.target.value })}
            rows={2}
            className={inputCls}
          />
        </div>
      </div>
    </div>
  );
}
