import { Link, useLocation } from "wouter";
import {
  LayoutDashboard,
  FileText,
  ClipboardList,
  Users,
  Landmark,
  BookOpenText,
  Receipt,
  Building2,
  UserRound,
  Wallet,
  Undo2,
  ShieldCheck,
} from "lucide-react";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/purchase-orders", label: "Purchase Orders", icon: ClipboardList },
  { href: "/invoices", label: "Invoices", icon: FileText },
  { href: "/master-ledger", label: "Master Ledger", icon: BookOpenText },
  { href: "/receipts", label: "Payments & Receipts", icon: Receipt },
  { href: "/cash-flow", label: "Daily Cash Flow", icon: Wallet },
  { href: "/refunds", label: "Refund Center", icon: Undo2 },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/suppliers", label: "Supplier Hub", icon: Building2 },
  { href: "/agents", label: "Agent Hub", icon: UserRound },
  { href: "/bank-accounts", label: "Bank Accounts", icon: Landmark },
  { href: "/backups", label: "Backup & Recovery", icon: ShieldCheck },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex">
      <aside className="w-64 shrink-0 bg-white border-r border-gray-200 flex flex-col">
        <div className="h-16 flex items-center gap-2 px-5 border-b border-gray-200">
          <img src="/logo.png" alt="Aeronaut Travels" className="w-9 h-9 object-contain" />
          <div>
            <div className="font-semibold text-sm text-gray-900 leading-tight">
              AERONAUT TRAVELS
            </div>
            <div className="text-[10px] text-gray-400 tracking-wide">
              Invoice Generator
            </div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV.map((item) => {
            const active =
              item.href === "/"
                ? location === "/"
                : location.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                to={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? "bg-gradient-to-r from-blue-50 to-violet-50 text-blue-700 ring-1 ring-blue-500/10"
                    : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                <Icon size={17} strokeWidth={2} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-gray-200 text-[11px] text-gray-400">
          Aeronaut Travels (Pvt) Ltd
          <br />
          Wattala, Sri Lanka
        </div>
      </aside>
      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="h-16 border-b border-gray-200 bg-white flex items-center justify-between px-8 sticky top-0 z-10">
      <div>
        <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-2">{actions}</div>
    </div>
  );
}
