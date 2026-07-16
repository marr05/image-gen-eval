export function Sparkline({ points }: { points: number[] }) {
  if (points.length === 0) return <span className="text-xs text-neutral-400">no runs</span>;
  const max = 10, min = 0;
  const step = points.length > 1 ? 100 / (points.length - 1) : 0;
  const y = (p: number) => 20 - ((p - min) / (max - min)) * 20;
  // A single point has no line segment (step 0 -> a lone `M` draws nothing), so we always
  // render a dot per point and only draw the connecting path when there are 2+ points.
  // A first-run version therefore shows a visible dot instead of a blank sparkline.
  const cx = (i: number) => (points.length > 1 ? i * step : 50);
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"} ${cx(i)} ${y(p)}`).join(" ");
  return (
    <svg viewBox="0 0 100 20" className="inline-block w-24" style={{ height: 20 }}>
      {points.length > 1 && <path d={d} fill="none" stroke="#2563eb" strokeWidth="1.5" />}
      {points.map((p, i) => <circle key={i} cx={cx(i)} cy={y(p)} r="1.6" fill="#2563eb" />)}
    </svg>
  );
}
