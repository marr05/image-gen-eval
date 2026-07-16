import OpenAI from "openai";
import { imageCost } from "../cost";
import { retryWithBackoff } from "../concurrency";
import { CreditsExhaustedError, isOpenAICreditsOrAuthError } from "./errors";

export function isRetryable(e: unknown): boolean {
  if (e instanceof CreditsExhaustedError) return false;
  if (isOpenAICreditsOrAuthError(e)) return false;
  const status = (e as { status?: number })?.status;
  return status === 429 || (typeof status === "number" && status >= 500);
}

function mapOpenAIError(e: unknown): never {
  if (e instanceof CreditsExhaustedError) throw e;
  if (isOpenAICreditsOrAuthError(e)) throw new CreditsExhaustedError();
  throw e;
}

export async function generateImage(opts: {
  prompt: string;
  model: string;
  size: string;
  quality: string;
  seed?: number; // stored as provenance metadata only — see note below; NOT sent to OpenAI
}): Promise<{ b64: string; latencyMs: number; costUsd: number | null }> {
  if (!process.env.OPENAI_API_KEY?.trim()) throw new CreditsExhaustedError();

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const started = Date.now();
  const res = await retryWithBackoff(
    async () => {
      try {
        return await client.images.generate({
          model: opts.model, // gpt-image-1 (default) or any gpt-image-family model
          prompt: opts.prompt,
          size: opts.size as never,
          n: 1,
          // Response-shape handling — CONFIRMED LIVE 2026-07-03 (Task 11 seed-gen probe):
          // gpt-image-1 returns base64 at data[0].b64_json (the ONLY key on the item),
          // accepts `output_format` (png|jpeg|webp, default png), and does NOT need/accept
          // `response_format`. We pin "png" so the bytes we save and the media_type we later
          // declare to the judge ("image/png") always agree — verified: magic bytes
          // 89504e470d0a1a0a (a real PNG). If a future model changes this, update THIS block,
          // the b64 read below, and the judge's media_type in lockstep.
          // (DALL·E 3 was the only model needing response_format; it is deprecated/removed.)
          output_format: "png" as never,
        });
      } catch (e) {
        mapOpenAIError(e);
      }
    },
    { retries: 3, baseMs: 1000, isRetryable },
  );
  const b64 = res.data?.[0]?.b64_json;
  if (!b64) throw new Error("image provider returned no b64 data");
  // imageCost is null for an unmapped model — propagate that null verbatim, do NOT
  // fabricate a 0 (a $0 would read as "this image was free", masking that we simply
  // don't price the model). Downstream persists/aggregates null as "not tracked" and
  // the UI (Task 13) says so explicitly. We ship gpt-image-1/-2 mapped, so this null
  // only surfaces on a deliberate exotic IMAGE_MODEL override.
  return { b64, latencyMs: Date.now() - started, costUsd: imageCost(opts.model) };
}
