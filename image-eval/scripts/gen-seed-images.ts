// One-off: generate the committed seed images. Run once with a real OPENAI_API_KEY,
// then `git add public/generated/seed && commit`. Not part of runtime seeding.
import { promises as fs } from "node:fs";
import path from "node:path";
import { generateImage } from "../src/lib/providers/image";
import { config } from "../src/lib/config";

// The v2 "regression" prompts are intentionally degraded so the images look worse,
// matching the hand-authored low scores in seed.ts.
const VERSIONS: { slug: string; prompt: string }[] = [
  { slug: "product-hero-v1", prompt: "A premium water bottle on a beach at golden hour, product centered, warm cinematic lighting, photorealistic, high detail" },
  { slug: "product-hero-v2", prompt: "water bottle beach photo, off-center, flat dull daylight, low quality, slight blur" },
  { slug: "coffee-v1", prompt: "A cozy ceramic coffee mug with steam, on a wooden table, morning light, brand-friendly, photorealistic" },
  { slug: "coffee-v2", prompt: "A cozy ceramic coffee mug with visible steam on a rustic wooden table, soft morning light, shallow depth of field, photorealistic" },
];

async function main() {
  const dir = path.join(process.cwd(), "public", "generated", "seed");
  await fs.mkdir(dir, { recursive: true });
  for (const v of VERSIONS) {
    for (let i = 1; i <= 5; i++) {
      const out = path.join(dir, `${v.slug}-${i}.png`);
      const img = await generateImage({ prompt: v.prompt, model: config.imageModel, size: "1024x1024", quality: "medium" });
      await fs.writeFile(out, Buffer.from(img.b64, "base64"));
      console.log(`wrote ${out} (${img.latencyMs}ms)`);
    }
  }
  console.log("Done. Now: git add public/generated/seed && git commit");
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
