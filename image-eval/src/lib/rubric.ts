export interface Dimension { key: string; label: string; bands: string }

export const DIMENSIONS: Dimension[] = [
  {
    key: "prompt_adherence",
    label: "Prompt Adherence",
    bands:
      "How completely the image depicts what the prompt asked for (subjects, count, attributes, layout, style).\n" +
      "0-2: ignores the prompt or depicts the wrong subject.\n" +
      "3-5: right subject but misses major requested attributes.\n" +
      "6-8: most requirements present, minor omissions.\n" +
      "9-10: every stated element present and correct.",
  },
  {
    key: "visual_quality",
    label: "Visual Quality",
    bands:
      "Technical quality: artifacts, distortion, malformed anatomy/text, compression, blur.\n" +
      "0-2: severe artifacts, badly malformed.\n" +
      "3-5: noticeable artifacts or distortions.\n" +
      "6-8: minor imperfections only.\n" +
      "9-10: clean, no visible artifacts.",
  },
  {
    key: "coherence",
    label: "Coherence",
    bands:
      "Whether the scene is internally consistent and physically plausible (lighting, scale, perspective, object relationships).\n" +
      "0-2: incoherent, nonsensical composition.\n" +
      "3-5: several inconsistencies.\n" +
      "6-8: largely coherent, small oddities.\n" +
      "9-10: fully coherent and plausible.",
  },
];

export const DEFAULT_WEIGHTS: Record<string, number> = {
  prompt_adherence: 0.4,
  visual_quality: 0.3,
  coherence: 0.3,
};

// Compact, collision-free chip labels for the UI. Do NOT derive these by splitting the
// dim key on "_" — that maps `prompt_adherence` -> "prompt" and collapses any two dims
// sharing a first token to the same label. Unknown keys fall back to the de-underscored
// key (still lossless, still collision-free), never a truncated token.
export const SHORT_DIM_LABELS: Record<string, string> = {
  prompt_adherence: "adherence",
  visual_quality: "quality",
  coherence: "coherence",
};

export function shortDimLabel(key: string): string {
  return SHORT_DIM_LABELS[key] ?? key.replace(/_/g, " ");
}

export function buildJudgePrompt(promptText: string, customChecks: string[]): string {
  const dims = DIMENSIONS.map((d) => `### ${d.label} (key: ${d.key})\n${d.bands}`).join("\n\n");
  const checks = customChecks.length
    ? customChecks.map((c) => `- ${c}`).join("\n")
    : "(none)";
  return `You are a strict, calibrated image-quality judge. You are shown an image that was generated from a text prompt. Score it objectively.

The generation prompt was:
"""
${promptText}
"""

Score each of these dimensions from 0 to 10 using the anchored bands. USE THE FULL RANGE — do not cluster in the 6-8 band. Reserve 9-10 for genuinely excellent, and use low scores when warranted.

${dims}

Then evaluate each of these custom pass/fail checks against the image (pass=true only if clearly satisfied):
${checks}

In your rationale, cite specific things you observed in the image that justify each dimension score. Return your answer by calling the \`submit_judgment\` tool.`;
}
