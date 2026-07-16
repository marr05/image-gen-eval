// Parse JSON-string columns into objects for the client. Centralized so shapes stay consistent.
export function parseVersion<T extends { params: string; customChecks: string; rubricWeights: string }>(v: T) {
  return { ...v, params: JSON.parse(v.params || "{}"), customChecks: JSON.parse(v.customChecks || "[]"), rubricWeights: JSON.parse(v.rubricWeights || "{}") };
}
export function parseSample<T extends { dimensionScores: string; customCheckResults: string }>(s: T) {
  return { ...s, dimensionScores: JSON.parse(s.dimensionScores || "{}"), customCheckResults: JSON.parse(s.customCheckResults || "[]") };
}

// The ONE canonical outbound run shape (used by GET /api/runs/[id] and consumed by Task 13).
// Pure so the honesty invariants are unit-testable rather than buried inline in the route:
//   - totalCostUsd passes through untouched — a null (unpriced model) stays null, never 0
//     and never dropped; the UI says "not tracked" instead of implying $0.
//   - verdict passes through untouched — a null (baseline run / no baseline yet) stays null,
//     never defaulted to "inconclusive"; the three real states (pass|regression|inconclusive)
//     stay distinct.
//   - customCheckDelta is parsed from its JSON string, or null when absent (NOT "{}").
// Async context (pooled baselineScores) is merged by the route AFTER this; keeping this pure
// and synchronous is deliberate.
export function serializeRun<
  T extends {
    customCheckDelta: string | null;
    samples: Array<{ dimensionScores: string; customCheckResults: string }>;
    version?: { prompt: { id: string; name: string } };
  },
>(run: T) {
  const { customCheckDelta, samples, version, ...rest } = run;
  return {
    ...rest,
    samples: samples.map(parseSample),
    customCheckDelta: customCheckDelta ? JSON.parse(customCheckDelta) : null,
    // Shape `version` to EXACTLY what the client (RunFull) reads — prompt.{id,name} for the
    // back-link name + href. The rest of the PromptVersion/Prompt rows (text, isBaseline,
    // timestamps, and the raw params/customChecks/rubricWeights JSON strings) is deliberately
    // DROPPED rather than riding through `...rest`: nothing consumes it, and passing it —
    // raw OR parsed — is an over-send. If a later task needs parsed version fields, shape
    // them here THEN, when there's a real consumer. Omitted entirely when the caller didn't
    // include the relation (e.g. the serializer unit tests), so it never fabricates a shape.
    ...(version ? { version: { prompt: { id: version.prompt.id, name: version.prompt.name } } } : {}),
  };
}
