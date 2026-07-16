export interface CheckResult { criterion: string; pass: boolean; note: string }
export type CheckPassRates = Record<string, number>;

// A criterion "fails" for a run if the majority of samples failed it.
const FAIL_THRESHOLD = 0.5;

export function aggregateCheckPassRates(perSample: CheckResult[][]): CheckPassRates {
  const totals: Record<string, { pass: number; n: number }> = {};
  for (const results of perSample) {
    for (const r of results) {
      totals[r.criterion] ??= { pass: 0, n: 0 };
      totals[r.criterion].n += 1;
      if (r.pass) totals[r.criterion].pass += 1;
    }
  }
  const rates: CheckPassRates = {};
  for (const [c, t] of Object.entries(totals)) rates[c] = t.n === 0 ? 0 : t.pass / t.n;
  return rates;
}

export interface CustomCheckDelta {
  total: number;
  baselineFailing: number;
  candidateFailing: number;
  newlyFailing: string[];
  regressed: boolean;
}

export function customCheckDelta(baseline: CheckPassRates, candidate: CheckPassRates): CustomCheckDelta {
  const criteria = Object.keys(candidate);
  const failing = (rates: CheckPassRates, c: string) => (rates[c] ?? 1) < FAIL_THRESHOLD;
  const newlyFailing = criteria.filter((c) => failing(candidate, c) && !failing(baseline, c));
  return {
    total: criteria.length,
    baselineFailing: criteria.filter((c) => failing(baseline, c)).length,
    candidateFailing: criteria.filter((c) => failing(candidate, c)).length,
    newlyFailing,
    regressed: newlyFailing.length > 0,
  };
}
