// Per-group dot plots (context only, 0–10) — dots + an axis line, NO confidence bands.
// This is deliberate, not an omission: DifferenceCIPlot is the single interval that
// decides the verdict. Drawing per-group CI bands here would put a second set of
// intervals on screen and resurrect the "two intervals — which one decides?" ambiguity
// that the pooled-baseline difference-CI design exists to eliminate. So these dots show
// the raw score spread for context and nothing more.
export function DistributionDots({ baseline, candidate }: { baseline: number[]; candidate: number[] }) {
  const x = (v: number) => (v / 10) * 100;
  const Row = ({ label, xs, color }: { label: string; xs: number[]; color: string }) => (
    <div className="mb-2">
      <div className="text-xs text-neutral-500">{label}</div>
      <svg viewBox="0 0 100 8" className="w-full" style={{ height: 24 }}>
        <line x1="0" y1="4" x2="100" y2="4" stroke="#e5e7eb" strokeWidth="0.3" />
        {xs.map((v, i) => <circle key={i} cx={x(v)} cy="4" r="1.2" fill={color} opacity="0.7" />)}
      </svg>
    </div>
  );
  return (
    <div>
      <div className="mb-1 text-sm font-medium text-neutral-700">Per-version distributions <span className="font-normal text-neutral-400">(context, 0–10)</span></div>
      <Row label="baseline (pooled)" xs={baseline} color="#2563eb" />
      <Row label="candidate" xs={candidate} color="#dc2626" />
    </div>
  );
}
