export type VerdictLabel = "pass" | "regression" | "inconclusive";
export interface RunDTO {
  id: string; status: string; sampleCount: number; meanScore: number | null;
  ciLower: number | null; ciUpper: number | null; verdict: VerdictLabel | null;
  verdictMeanDiff: number | null; verdictCiLower: number | null; verdictCiUpper: number | null;
  customCheckDelta: { total: number; baselineFailing: number; candidateFailing: number; newlyFailing: string[]; regressed: boolean } | null;
  totalCostUsd: number | null; createdAt: string;
  error?: string | null;
}
export interface SampleDTO {
  id: string; imageUrl: string; compositeScore: number; judgeRationale: string;
  imageLatencyMs: number; imageCostUsd: number | null; judgeCostUsd: number;
  dimensionScores: Record<string, number>;
  customCheckResults: { criterion: string; pass: boolean; note: string }[];
}
