import Link from "next/link";
import { DIMENSIONS, DEFAULT_WEIGHTS } from "@/lib/rubric";
import { config, LOW_CONFIDENCE_MAX_SAMPLES } from "@/lib/config";

export default function Methodology() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <Link href="/" className="text-sm text-indigo-600 hover:underline">← All prompts</Link>
      <h1 className="mt-2 text-xl font-semibold tracking-tight">How verdicts work</h1>
      <h2 className="mt-4 text-lg font-medium">Two noise sources</h2>
      <p className="text-sm text-neutral-700">Image generation is stochastic and the judge has its own jitter. We sample N images per version (default {config.defaultN}) and score each with a temperature-0 vision judge, producing a distribution instead of a single number.</p>
      <h2 className="mt-4 text-lg font-medium">The decision</h2>
      <p className="text-sm text-neutral-700">We bootstrap the confidence interval of the difference (candidate − pooled baseline) directly. A <strong>regression</strong> requires BOTH: the mean drop ≥ {config.effectThreshold} composite points (effect-size threshold) AND the difference CI excludes zero. We never decide from per-group CI overlap. If the drop is meaningful but the CI still crosses zero, the verdict is <strong>inconclusive</strong> — raise N.</p>
      <h2 className="mt-4 text-lg font-medium">Reading the difference-CI plot</h2>
      <p className="text-sm text-neutral-700">The plot draws the difference interval against zero, with the −{config.effectThreshold} threshold marked. Its color comes from the verdict itself, never re-derived from the geometry — so it can never disagree with the badge. The two conditions are shown explicitly: the mean-diff point against the threshold line (effect size) and the interval&apos;s upper end against zero (significance). A significant-but-small drop (interval below zero yet mean inside the threshold band) is a pass, by design.</p>
      <h2 className="mt-4 text-lg font-medium">Few samples ⇒ unreliable CI</h2>
      <p className="text-sm text-neutral-700">A bootstrap needs enough points to be meaningful. With only a couple of surviving samples the interval can collapse to near-zero width — a false show of confidence — or swing wildly. Runs with ≤ {LOW_CONFIDENCE_MAX_SAMPLES} surviving samples are flagged low-confidence in the UI; raise N to resolve.</p>
      <h2 className="mt-4 text-lg font-medium">Judge calibration</h2>
      <p className="text-sm text-neutral-700">Temperature 0 gives near-identical scores for the SAME image; the spread across N different images is real generation variance. We calibrate judge self-variance offline (<code>npm run calibrate -- &lt;image&gt;</code>) alongside generation variance, so the single-judge-pass tradeoff is a measured choice, not an assumption.</p>
      <h2 className="mt-4 text-lg font-medium">Rubric</h2>
      <ul className="text-sm text-neutral-700">
        {DIMENSIONS.map((d) => <li key={d.key}><strong>{d.label}</strong> (weight {DEFAULT_WEIGHTS[d.key]}): band-anchored 0–10.</li>)}
      </ul>
      <p className="text-sm text-neutral-700">Custom checks are tracked separately and can raise their own flag even when the composite verdict passes.</p>
    </main>
  );
}
