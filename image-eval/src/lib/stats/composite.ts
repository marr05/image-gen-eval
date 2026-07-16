export function compositeScore(
  dimensionScores: Record<string, number>,
  weights: Record<string, number>,
): number {
  let weighted = 0;
  let weightSum = 0;
  for (const [dim, w] of Object.entries(weights)) {
    if (w <= 0) continue;
    const score = dimensionScores[dim];
    if (typeof score !== "number") continue;
    weighted += score * w;
    weightSum += w;
  }
  if (weightSum === 0) return 0;
  return weighted / weightSum;
}
