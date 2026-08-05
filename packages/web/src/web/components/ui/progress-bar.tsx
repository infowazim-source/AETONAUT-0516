export function ProgressBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
      <div
        className="h-full rounded-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
