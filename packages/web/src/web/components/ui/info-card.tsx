export function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-6">
      <h3 className="text-base font-semibold text-gray-900 mb-4">{title}</h3>
      <div className="divide-y divide-gray-100">{children}</div>
    </div>
  );
}

export function InfoRow({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
      <span className="text-sm text-gray-400">{label}</span>
      <span className={`text-sm font-semibold text-gray-900 ${valueClassName ?? ""}`}>{value}</span>
    </div>
  );
}

export function GradientButton({
  children,
  onClick,
  type = "button",
  className = "",
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-sm shadow-blue-600/20 transition-all ${className}`}
    >
      {children}
    </button>
  );
}
