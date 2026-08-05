import { useMemo, useState } from "react";
import {
  Search,
  Users,
  Eye,
  Pencil,
  Trash2,
  FileText,
  ArrowUpDown,
  Download,
} from "lucide-react";
import { fmtMoney, fmtNumber } from "../lib/format";
import { CUSTOMER_STATUSES, CUSTOMER_TYPES, type Customer } from "../types/customer";

type SortKey = "id" | "name" | "company" | "creditLimit" | "outstanding" | "status";

const statusStyle: Record<string, string> = {
  Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Hold: "bg-amber-50 text-amber-700 border-amber-200",
  Blocked: "bg-red-50 text-red-700 border-red-200",
};

export function RegistryTable({
  customers,
  loading,
  onOpenProfile,
  onOpenStatement,
  onEdit,
  onDelete,
}: {
  customers: Customer[];
  loading: boolean;
  onOpenProfile: (id: number) => void;
  onOpenStatement: (id: number) => void;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [onlyDues, setOnlyDues] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = customers.filter((c) => {
      const hay = `${c.customerCode ?? ""} ${c.name} ${c.company ?? ""} ${c.phone ?? ""} ${c.email ?? ""}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (status && c.status !== status) return false;
      if (type && c.customerType !== type) return false;
      if (onlyDues && (c.outstandingBalance ?? 0) <= 0) return false;
      return true;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    out = [...out].sort((a, b) => {
      switch (sortKey) {
        case "name":
          return a.name.localeCompare(b.name) * dir;
        case "company":
          return (a.company ?? "").localeCompare(b.company ?? "") * dir;
        case "creditLimit":
          return (a.creditLimit - b.creditLimit) * dir;
        case "outstanding":
          return ((a.outstandingBalance ?? 0) - (b.outstandingBalance ?? 0)) * dir;
        case "status":
          return a.status.localeCompare(b.status) * dir;
        default:
          return (a.id - b.id) * dir;
      }
    });
    return out;
  }, [customers, search, status, type, onlyDues, sortKey, sortDir]);

  const totals = useMemo(
    () => ({
      count: rows.length,
      creditLimit: rows.reduce((s, c) => s + c.creditLimit, 0),
      totalUsage: rows.reduce((s, c) => s + (c.totalInvoiced ?? 0), 0),
      invoiceCount: rows.reduce((s, c) => s + (c.invoiceCount ?? 0), 0),
      outstanding: rows.reduce((s, c) => s + (c.outstandingBalance ?? 0), 0),
      exceeded: rows.filter((c) => (c.outstandingBalance ?? 0) > c.creditLimit && c.creditLimit > 0).length,
    }),
    [rows]
  );

  const sort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const exportCsv = () => {
    const head = [
      "Customer ID",
      "Customer Name",
      "Company Name",
      "Contact No",
      "Credit Limit",
      "Outstanding",
      "Status",
    ];
    const body = rows.map((c) => [
      c.customerCode ?? `CUST-${String(c.id).padStart(5, "0")}`,
      c.name,
      c.company ?? "",
      c.phone ?? "",
      c.creditLimit,
      c.outstandingBalance ?? 0,
      c.status,
    ]);
    const csv = [head, ...body]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "contact-registry.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Summary strip */}
      <div className="grid grid-cols-4 gap-4">
        <SummaryCard label="REGISTERED CONTACTS" value={String(totals.count)} />
        <SummaryCard
          label="TOTAL USAGE"
          value={fmtMoney(totals.totalUsage)}
          sub={`${totals.invoiceCount} invoice${totals.invoiceCount === 1 ? "" : "s"} billed`}
        />
        <SummaryCard label="TOTAL OUTSTANDING" value={fmtMoney(totals.outstanding)} accent="text-red-600" />
        <SummaryCard label="LIMIT EXCEEDED" value={String(totals.exceeded)} accent="text-amber-600" />
      </div>

      {/* Filters */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[240px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, name, company, contact no or email..."
            className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        >
          <option value="">All Statuses</option>
          {CUSTOMER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        >
          <option value="">All Types</option>
          {CUSTOMER_TYPES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-600 select-none cursor-pointer px-2">
          <input
            type="checkbox"
            checked={onlyDues}
            onChange={(e) => setOnlyDues(e.target.checked)}
            className="w-4 h-4 rounded border-gray-300 accent-blue-600"
          />
          With outstanding only
        </label>
        <button
          onClick={exportCsv}
          className="flex items-center gap-1.5 border border-gray-200 hover:border-blue-300 hover:text-blue-700 text-gray-600 text-sm font-medium px-3 py-2.5 rounded-xl"
        >
          <Download size={15} /> Export CSV
        </button>
      </div>

      {/* Registry table */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-900 text-white">
                <Th onClick={() => sort("id")}>Customer ID</Th>
                <Th onClick={() => sort("name")}>Customer Name</Th>
                <Th onClick={() => sort("company")}>Company Name</Th>
                <Th>Contact No</Th>
                <Th align="right" onClick={() => sort("creditLimit")}>
                  Credit Limit (LKR)
                </Th>
                <Th align="right" onClick={() => sort("outstanding")}>
                  Outstanding (LKR)
                </Th>
                <Th align="center" onClick={() => sort("status")}>
                  Status
                </Th>
                <Th align="center" sticky>Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                    Loading registry...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-14 text-center text-gray-400">
                    <Users size={24} className="mx-auto mb-2 text-gray-300" />
                    No contacts match the current filters.
                  </td>
                </tr>
              ) : (
                rows.map((c) => {
                  const outstanding = c.outstandingBalance ?? 0;
                  const exceeded = c.creditLimit > 0 && outstanding > c.creditLimit;
                  return (
                    <tr key={c.id} className="hover:bg-blue-50/40">
                      <td className="px-3 py-3 whitespace-nowrap font-mono text-[12px] font-medium text-blue-700">
                        {c.customerCode ?? `CUST-${String(c.id).padStart(5, "0")}`}
                      </td>
                      <td className="px-3 py-3 max-w-[200px]">
                        <button
                          onClick={() => onOpenProfile(c.id)}
                          className="block w-full text-left truncate font-medium text-gray-900 hover:text-blue-700 hover:underline"
                          title={c.name}
                        >
                          {c.name}
                        </button>
                        <div className="text-[11px] text-gray-400">{c.customerType}</div>
                      </td>
                      <td className="px-3 py-3 text-gray-700 max-w-[190px]">
                        <span className="block truncate" title={c.company ?? ""}>
                          {c.company || "—"}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-gray-700">{c.phone || "—"}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-right text-gray-900 tabular-nums">
                        {fmtNumber(c.creditLimit)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-right tabular-nums">
                        <span className={outstanding > 0 ? "font-semibold text-red-600" : "text-gray-400"}>
                          {fmtNumber(outstanding)}
                        </span>
                        {exceeded && (
                          <div className="text-[10px] font-medium text-amber-600">LIMIT EXCEEDED</div>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-center">
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                            statusStyle[c.status] ?? "bg-gray-50 text-gray-600 border-gray-200"
                          }`}
                        >
                          {c.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap sticky right-0 bg-white border-l border-gray-100">
                        <div className="flex items-center justify-center gap-0.5">
                          <IconBtn title="View profile" onClick={() => onOpenProfile(c.id)}>
                            <Eye size={15} />
                          </IconBtn>
                          <IconBtn title="Statement" onClick={() => onOpenStatement(c.id)}>
                            <FileText size={15} />
                          </IconBtn>
                          <IconBtn title="Edit" onClick={() => onEdit(c.id)}>
                            <Pencil size={15} />
                          </IconBtn>
                          <IconBtn title="Delete" danger onClick={() => onDelete(c.id)}>
                            <Trash2 size={15} />
                          </IconBtn>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-gray-50 border-t border-gray-200 font-semibold text-gray-900">
                  <td className="px-3 py-3" colSpan={4}>
                    TOTAL — {rows.length} contact{rows.length === 1 ? "" : "s"}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{fmtNumber(totals.creditLimit)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-red-600">{fmtNumber(totals.outstanding)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

function Th({
  children,
  align = "left",
  onClick,
  sticky,
}: {
  children?: React.ReactNode;
  align?: "left" | "right" | "center";
  onClick?: () => void;
  sticky?: boolean;
}) {
  return (
    <th
      onClick={onClick}
      className={`px-3 py-3 text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap ${
        align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left"
      } ${onClick ? "cursor-pointer select-none hover:text-blue-300" : ""} ${
        sticky ? "sticky right-0 bg-gray-900" : ""
      }`}
    >
      <span className="inline-flex items-center gap-1">
        {children}
        {onClick && <ArrowUpDown size={11} className="opacity-50" />}
      </span>
    </th>
  );
}

function IconBtn({
  children,
  title,
  danger,
  onClick,
}: {
  children: React.ReactNode;
  title: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center ${
        danger
          ? "text-gray-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50"
          : "text-gray-500 hover:text-blue-700 hover:border-blue-200 hover:bg-blue-50"
      }`}
    >
      {children}
    </button>
  );
}

function SummaryCard({
  label,
  value,
  accent = "text-gray-900",
  sub,
}: {
  label: string;
  value: string;
  accent?: string;
  sub?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4">
      <p className="text-[10px] font-semibold text-gray-400 tracking-wider">{label}</p>
      <p className={`text-xl font-semibold mt-1 tabular-nums ${accent}`}>{value}</p>
      {sub && <p className="text-[10px] text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}
