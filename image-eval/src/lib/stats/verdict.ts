import { CI, mean, bootstrapMeanCI, bootstrapDiffCI } from "./bootstrap";

export type VerdictLabel = "pass" | "regression" | "inconclusive";

export interface Verdict {
  label: VerdictLabel;
  baselineMean: number;
  candidateMean: number;
  meanDiff: number;   // candidate - baseline
  diffCI: CI;         // CI of the difference (the decider)
  baselineCI: CI;     // context only
  candidateCI: CI;    // context only
}

interface VerdictOpts { effectThreshold?: number; iterations?: number; confidence?: number; rng?: () => number }

export function computeVerdict(
  baseline: number[],
  candidate: number[],
  opts: VerdictOpts = {},
): Verdict {
  const effectThreshold = opts.effectThreshold ?? 1.0;
  const bootOpts = { iterations: opts.iterations, confidence: opts.confidence, rng: opts.rng };
  const baselineMean = mean(baseline);
  const candidateMean = mean(candidate);
  const { meanDiff, ci: diffCI } = bootstrapDiffCI(baseline, candidate, bootOpts);
  const baselineCI = bootstrapMeanCI(baseline, bootOpts);
  const candidateCI = bootstrapMeanCI(candidate, bootOpts);

  const drop = baselineMean - candidateMean;          // positive => worse
  const excludesZeroNegative = diffCI.upper < 0;      // candidate significantly lower

  let label: VerdictLabel;
  if (drop >= effectThreshold && excludesZeroNegative) {
    label = "regression";                              // meaningful AND significant
  } else if (drop >= effectThreshold && !excludesZeroNegative) {
    label = "inconclusive";                            // meaningful point drop, not resolved
  } else {
    label = "pass";                                    // no meaningful drop (or improvement)
  }

  return { label, baselineMean, candidateMean, meanDiff, diffCI, baselineCI, candidateCI };
}
