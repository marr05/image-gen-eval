export const config = {
  imageModel: process.env.IMAGE_MODEL ?? "gpt-image-1",
  defaultN: Number(process.env.DEFAULT_SAMPLE_COUNT ?? 5),
  effectThreshold: Number(process.env.REGRESSION_EFFECT_SIZE_THRESHOLD ?? 1.0),
  generationConcurrency: Number(process.env.GENERATION_CONCURRENCY ?? 3),
  bootstrapIterations: 5000,
  // Soft ceiling on user-created prompts to protect API credits on the public deploy.
  // Enforced (approximately) in POST /api/prompts — see the race note there.
  maxPrompts: Number(process.env.MAX_PROMPTS ?? 20),
};

// Below this many SURVIVING samples a run's bootstrap CI is unreliable — e.g. two
// near-identical scores collapse to a ~zero-width interval (false confidence). The run
// still completes (it cleared the runner's ⌈N/2⌉ guard); the UI derives a low-confidence
// flag from the survivor count (run.samples.length), NOT the failure count, since a
// zero-failure N=2 run is still low-confidence. A plain literal (no env) so client
// components import it without the env-reading `config` object's server/client caveats.
export const LOW_CONFIDENCE_MAX_SAMPLES = 2;
