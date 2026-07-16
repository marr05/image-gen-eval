export interface CI { lower: number; upper: number }

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function resampleMean(xs: number[], rng: () => number): number {
  let sum = 0;
  for (let i = 0; i < xs.length; i++) sum += xs[Math.floor(rng() * xs.length)];
  return sum / xs.length;
}

interface BootOpts { iterations?: number; confidence?: number; rng?: () => number }

export function bootstrapMeanCI(xs: number[], opts: BootOpts = {}): CI {
  const iterations = opts.iterations ?? 5000;
  const confidence = opts.confidence ?? 0.95;
  const rng = opts.rng ?? Math.random;
  if (xs.length === 0) return { lower: 0, upper: 0 };
  const means: number[] = [];
  for (let i = 0; i < iterations; i++) means.push(resampleMean(xs, rng));
  means.sort((a, b) => a - b);
  const alpha = (1 - confidence) / 2;
  return { lower: percentile(means, alpha), upper: percentile(means, 1 - alpha) };
}

// CI of (mean(candidate) - mean(baseline)). Independent resampling of each group.
export function bootstrapDiffCI(
  baseline: number[],
  candidate: number[],
  opts: BootOpts = {},
): { meanDiff: number; ci: CI } {
  const iterations = opts.iterations ?? 5000;
  const confidence = opts.confidence ?? 0.95;
  const rng = opts.rng ?? Math.random;
  const meanDiff = mean(candidate) - mean(baseline);
  if (baseline.length === 0 || candidate.length === 0) {
    return { meanDiff, ci: { lower: meanDiff, upper: meanDiff } };
  }
  const diffs: number[] = [];
  for (let i = 0; i < iterations; i++) {
    diffs.push(resampleMean(candidate, rng) - resampleMean(baseline, rng));
  }
  diffs.sort((a, b) => a - b);
  const alpha = (1 - confidence) / 2;
  return { meanDiff, ci: { lower: percentile(diffs, alpha), upper: percentile(diffs, 1 - alpha) } };
}
