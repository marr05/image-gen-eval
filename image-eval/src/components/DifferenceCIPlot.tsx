import { VerdictLabel } from "@/lib/types";

// Plots the difference CI (candidate − baseline) against a zero line, with the
// effect-size threshold marked. This is THE thing that decides the verdict — but the
// component is a PURE VISUALIZER: its color and caption come from the engine's actual
// `verdict` label, never from geometry it re-derives. (An earlier design colored on a
// locally-computed `excludesZero`, which contradicted the badge — a clean win got
// painted red, and a significant-but-sub-threshold drop got called a regression.)
//
// The two glyphs that carry meaning map exactly to the two scalar tests in
// computeVerdict (Task 3): the MEAN DOT vs the −threshold line (`meanDiff ≤ −threshold`,
// i.e. drop ≥ threshold — a POINT test, not interval overlap) and the RIGHT WHISKER vs
// the zero line (`ciUpper < 0`). Regression requires BOTH; a pass ignores the CI
// entirely. We deliberately do NOT shade a ≤−threshold region and read interval-overlap:
// overlap is looser than the point test and would misfire (e.g. CI [−1.4, −0.2],
// threshold 1.0 → left end enters the zone, but mean ≈ −0.8 keeps it a pass).

const BAR_COLOR: Record<VerdictLabel, string> = {
  regression: "#dc2626",
  inconclusive: "#d97706",
  pass: "#16a34a",
};

// Display-only band: selects which "pass" sentence renders. NEVER touches the verdict.
const NEAR_ZERO = 0.1;

function captionText(verdict: VerdictLabel, meanDiff: number, ciLower: number, threshold: number): string {
  if (verdict === "regression") return `Drop ≥ ${threshold} pts and CI below zero — regression.`;
  if (verdict === "inconclusive") return "Meaningful drop, but CI crosses zero — raise N.";
  // pass — three sub-cases; only assert "above zero" when ciLower actually guarantees it.
  if (meanDiff >= NEAR_ZERO) {
    return ciLower > 0 ? "Improvement — CI above zero." : `Improvement (mean +${meanDiff.toFixed(2)}).`;
  }
  if (Math.abs(meanDiff) < NEAR_ZERO) {
    const sign = meanDiff >= 0 ? "+" : "−";
    return `No meaningful change (mean ${sign}${Math.abs(meanDiff).toFixed(2)}).`;
  }
  return `Drop below the ${threshold}-pt threshold.`;
}

// Neutral status marker: filled = condition met, hollow = not met. Intentionally NOT a
// ✓/✗ — those carry good/bad valence that inverts here ("CI below zero met" is a step
// TOWARD a regression, not a good thing). Color already owns good/bad; these state only
// whether each half of the regression rule holds.
function Mark({ met, label }: { met: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-neutral-600">
      <span className={`inline-block h-2.5 w-2.5 rounded-full border border-neutral-500 ${met ? "bg-neutral-500" : "bg-transparent"}`} />
      {label} <span className="text-neutral-400">{met ? "met" : "not met"}</span>
    </span>
  );
}

// Props are non-nullable: the parent renders this ONLY when a verdict exists (a baseline
// run has null verdict + null diff and never mounts it), so there is no null branch here.
export function DifferenceCIPlot({ verdict, meanDiff, ciLower, ciUpper, threshold }: { verdict: VerdictLabel; meanDiff: number; ciLower: number; ciUpper: number; threshold: number }) {
  const color = BAR_COLOR[verdict];
  // domain includes EVERY value we plot (ciLower, ciUpper, meanDiff, −threshold, and the
  // ±1 fallback) so each maps into [−domain, domain] → [0, 100] by construction; the ×1.2
  // keeps them off the very edge. |meanDiff| is in the max specifically so a lopsided
  // interval whose point estimate sits outside its own CI (e.g. mean −0.3 on [−0.6, 2.5])
  // still can't clip the dot. preserveAspectRatio="none" only stretches; it never crops.
  const domain = Math.max(Math.abs(ciLower), Math.abs(ciUpper), Math.abs(meanDiff), threshold, 1) * 1.2;
  const x = (v: number) => ((v + domain) / (2 * domain)) * 100;
  // The two scalar tests the verdict actually uses (mirrors computeVerdict exactly).
  const thresholdMet = meanDiff <= -threshold; // drop ≥ threshold (mean point estimate)
  const belowZeroMet = ciUpper < 0;            // CI entirely below zero (upper endpoint)

  // Dev-only tripwire: the plot must never disagree with the badge. Re-derive the verdict
  // from the SAME two scalars the geometry uses and assert it equals the passed label.
  // meanDiff === −drop exactly in IEEE 754, so this mirrors computeVerdict bit-for-bit — a
  // mismatch is a real wiring bug (wrong prop, stale/foreign verdict), not float noise.
  // Fails loud in dev (surfaces in the Next error overlay); compiled out in production.
  if (process.env.NODE_ENV !== "production") {
    const expected: VerdictLabel = thresholdMet ? (belowZeroMet ? "regression" : "inconclusive") : "pass";
    if (expected !== verdict) {
      throw new Error(`DifferenceCIPlot: geometry implies "${expected}" (meanDiff=${meanDiff}, ciUpper=${ciUpper}, threshold=${threshold}) but verdict prop is "${verdict}" — plot and engine disagree.`);
    }
  }
  return (
    <div className="w-full">
      <div className="mb-1 text-sm font-medium">Difference CI (new − baseline) — decides the verdict</div>
      <svg viewBox="0 0 100 28" className="w-full" preserveAspectRatio="none" style={{ height: 76 }}>
        {/* zero line — the significance reference */}
        <line x1={x(0)} y1="3" x2={x(0)} y2="23" stroke="#111" strokeWidth="0.4" />
        <text x={x(0)} y="2" fontSize="2.4" textAnchor="middle">0</text>
        {/* −threshold line — the effect-size boundary (regression side only; the rule uses only this side) */}
        <line x1={x(-threshold)} y1="5" x2={x(-threshold)} y2="21" stroke="#9ca3af" strokeWidth="0.3" strokeDasharray="1,1" />
        <text x={x(-threshold)} y="27" fontSize="2.2" textAnchor="middle" fill="#6b7280">−{threshold}</text>
        {/* CI bar + end caps, colored by the engine verdict */}
        <line x1={x(ciLower)} y1="12" x2={x(ciUpper)} y2="12" stroke={color} strokeWidth="1.4" />
        <line x1={x(ciLower)} y1="9" x2={x(ciLower)} y2="15" stroke={color} strokeWidth="0.6" />
        <line x1={x(ciUpper)} y1="9" x2={x(ciUpper)} y2="15" stroke={color} strokeWidth="0.6" />
        {/* mean-diff point — its position vs the −threshold line is the effect-size test */}
        <circle cx={x(meanDiff)} cy="12" r="1.2" fill={color} />
      </svg>
      <div className="mt-1 text-xs text-neutral-600">{captionText(verdict, meanDiff, ciLower, threshold)}</div>
      <div className="mt-1 text-xs text-neutral-500">mean diff {meanDiff.toFixed(2)}, 95% CI [{ciLower.toFixed(2)}, {ciUpper.toFixed(2)}]</div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        <Mark met={thresholdMet} label={`mean drop ≥ ${threshold}`} />
        <Mark met={belowZeroMet} label="CI below zero" />
      </div>
    </div>
  );
}
