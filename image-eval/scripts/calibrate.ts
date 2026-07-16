// Offline judge calibration — measures BOTH noise sources in ONE bounded run and prints
// a single comparison line, so the APPROACH figure comes straight from script output
// (not hand-stitched from throwaway probes):
//   - judge self-variance:  the SAME image judged K times at temp 0 (env CALIBRATE_K, default 5)
//   - generation variance:  a SET of distinct images (same prompt) judged once each
//   - one-line verdict:      both sds + which dominates + the 1.0-pt effect threshold
//
// usage: npm run calibrate -- "<real generation prompt>" <img1.png> [img2.png ...]
//
// Cost is bounded and deliberate: total judge calls = K + (N-1), because image 1's first
// self-variance pass is REUSED as its single generation-variance data point (no double call).
// The plan + estimated cost are printed before any call. Pass images that are DIFFERENT
// generations of the SAME prompt (e.g. a version's 5 seed images).
//
// IMPORTANT (learned 2026-07-03): promptText MUST be the images' REAL generation prompt.
// The judge scores prompt-adherence against promptText, so a throwaway/generic prompt pins
// prompt-adherence to a fixed low band and MANUFACTURES artificially low (even zero) variance.
import { promises as fs } from "node:fs";
import path from "node:path";
import { judgeImage } from "../src/lib/providers/judge";
import { compositeScore } from "../src/lib/stats/composite";
import { DEFAULT_WEIGHTS } from "../src/lib/rubric";
import { mean } from "../src/lib/stats/bootstrap";
import { JUDGE_COST_PER_CALL_USD } from "../src/lib/cost";

const K = Number(process.env.CALIBRATE_K ?? 5);
const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };

async function judgeComposite(b64: string, promptText: string) {
  const { output, latencyMs } = await judgeImage({ imageB64: b64, promptText, customChecks: [] });
  return { c: compositeScore(output.dimension_scores as Record<string, number>, DEFAULT_WEIGHTS), latencyMs, dims: output.dimension_scores };
}

async function main() {
  const promptText = process.argv[2];
  const imgPaths = process.argv.slice(3);
  if (!promptText || imgPaths.length === 0) {
    console.error('usage: npm run calibrate -- "<real generation prompt>" <img1.png> [img2.png ...]');
    console.error("  img1 is judged K times (self-variance); all images are judged once (generation variance).");
    console.error("  promptText MUST be the images' real generation prompt (prompt-adherence is scored against it).");
    process.exit(1);
  }
  const b64s = await Promise.all(imgPaths.map(async (p) => (await fs.readFile(path.resolve(p))).toString("base64")));
  const N = imgPaths.length;
  const totalCalls = K + Math.max(0, N - 1); // img1's first self-pass reused for generation variance
  console.log(`Plan: ${K} self-variance passes on ${path.basename(imgPaths[0])} + ${N} generation-variance images (1 pass each, img1 reused) = ${totalCalls} judge calls (~$${(totalCalls * JUDGE_COST_PER_CALL_USD).toFixed(2)}).`);
  if (N < 2) console.warn(`WARNING: only ${N} image given — generation variance needs >= 2 distinct images to be meaningful (it will report sd=0).`);

  // Self-variance: image 1, judged K times. latencyMs logged so it is self-evident each pass
  // is a real ~10s API round-trip, not a cached echo (identical scores at <50ms => artifact).
  const selfScores: number[] = [];
  for (let i = 0; i < K; i++) {
    const r = await judgeComposite(b64s[0], promptText);
    selfScores.push(r.c);
    console.log(`self pass ${i + 1}: latencyMs=${r.latencyMs} composite=${r.c.toFixed(3)} dims=${JSON.stringify(r.dims)}`);
  }

  // Generation variance: each distinct image once. Reuse img1's first self-variance pass.
  const genScores: number[] = [selfScores[0]];
  for (let j = 1; j < N; j++) {
    const r = await judgeComposite(b64s[j], promptText);
    genScores.push(r.c);
    console.log(`gen  img  ${j + 1}: latencyMs=${r.latencyMs} composite=${r.c.toFixed(3)} dims=${JSON.stringify(r.dims)}`);
  }

  const selfSd = sd(selfScores);
  const genSd = sd(genScores);
  const dominant =
    selfSd > genSd ? "JUDGE self-variance dominates" :
    genSd > selfSd ? "GENERATION variance dominates" :
    "judge and generation variance are equal";
  const ratio = Math.min(selfSd, genSd) === 0 ? "n/a" : `${(Math.max(selfSd, genSd) / Math.min(selfSd, genSd)).toFixed(2)}x`;
  console.log(
    `\nCALIBRATION: judge self-variance sd=±${selfSd.toFixed(3)} (${K} passes, 1 image) | ` +
    `generation variance sd=±${genSd.toFixed(3)} (${N} images, 1 pass) | ${dominant} (${ratio}) | ` +
    `effect-size threshold = 1.0 composite pts.`,
  );
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
