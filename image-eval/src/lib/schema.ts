import { z } from "zod";

const score = z.number().min(0).max(10);

export const judgeOutputSchema = z.object({
  dimension_scores: z.object({
    prompt_adherence: score,
    visual_quality: score,
    coherence: score,
  }),
  custom_check_results: z.array(
    z.object({ criterion: z.string(), pass: z.boolean(), note: z.string() }),
  ),
  rationale: z.string(),
});
export type JudgeOutput = z.infer<typeof judgeOutputSchema>;

// JSON Schema handed to Anthropic as the tool input_schema (forces structured output).
export const judgeToolSchema = {
  type: "object",
  properties: {
    dimension_scores: {
      type: "object",
      properties: {
        prompt_adherence: { type: "number", minimum: 0, maximum: 10 },
        visual_quality: { type: "number", minimum: 0, maximum: 10 },
        coherence: { type: "number", minimum: 0, maximum: 10 },
      },
      required: ["prompt_adherence", "visual_quality", "coherence"],
    },
    custom_check_results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          criterion: { type: "string" },
          pass: { type: "boolean" },
          note: { type: "string" },
        },
        required: ["criterion", "pass", "note"],
      },
    },
    rationale: { type: "string" },
  },
  required: ["dimension_scores", "custom_check_results", "rationale"],
} as const;

// API request payloads
export const createPromptSchema = z.object({
  name: z.string().min(1),
  text: z.string().min(1),
  params: z.object({ size: z.string().default("1024x1024"), quality: z.string().default("medium"), seed: z.number().optional() }).default({}),
  customChecks: z.array(z.string()).default([]),
});
export const createVersionSchema = z.object({
  label: z.string().min(1),
  text: z.string().min(1),
  params: z.object({ size: z.string().default("1024x1024"), quality: z.string().default("medium"), seed: z.number().optional() }).default({}),
  customChecks: z.array(z.string()).default([]),
});
export const triggerRunSchema = z.object({ sampleCount: z.number().int().min(1).max(10).optional() });
