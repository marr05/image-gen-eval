// Approximate list prices (USD) at 1024x1024, medium quality. Rough but transparent;
// shown as an estimate. gpt-image models are token-based in reality; these are the
// commonly-cited per-image medium-quality equivalents (July 2026).
export const IMAGE_COST_USD: Record<string, number> = {
  "gpt-image-1": 0.04,   // current default (locked in — known b64_json response shape)
  "gpt-image-2": 0.053,  // priced for reference only; NOT default (output-shape ambiguity)
};

// Claude judge: one vision call, ~1 image + short prompt/response. Approximate.
export const JUDGE_COST_PER_CALL_USD = 0.01;

// Returns null for an unmapped model. Callers MUST NOT fabricate a price — a tool
// whose value is cost transparency should say "unavailable" rather than invent a
// figure. The judge cost is fixed and always known.
export function imageCost(model: string): number | null {
  return IMAGE_COST_USD[model] ?? null;
}

// Discriminated so the UI can distinguish a real estimate from "we don't price this
// model". When the image price is unknown we still return the (known) judge portion.
export type RunCostEstimate =
  | { known: true; model: string; imageUsd: number; judgeUsd: number; totalUsd: number }
  | { known: false; model: string; judgeUsd: number };

export function estimateRunCost(n: number, model: string): RunCostEstimate {
  const perImage = imageCost(model);
  const judgeUsd = JUDGE_COST_PER_CALL_USD * n;
  if (perImage === null) return { known: false, model, judgeUsd };
  const imageUsd = perImage * n;
  return { known: true, model, imageUsd, judgeUsd, totalUsd: imageUsd + judgeUsd };
}
