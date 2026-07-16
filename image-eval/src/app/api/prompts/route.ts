import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createPromptSchema } from "@/lib/schema";
import { DEFAULT_WEIGHTS } from "@/lib/rubric";
import { config } from "@/lib/config";

export async function GET() {
  const prompts = await db.prompt.findMany({
    orderBy: { createdAt: "desc" },
    include: { versions: { orderBy: { createdAt: "asc" }, include: { runs: { orderBy: { createdAt: "desc" } } } } },
  });
  return NextResponse.json(prompts);
}

export async function POST(req: NextRequest) {
  // safeParse (not parse) so a bad payload is a clean 400, not an unhandled 500.
  const parsed = createPromptSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid prompt", issues: parsed.error.issues }, { status: 400 });
  }

  // Soft cap to protect API credits on the public deploy. Count-then-create: two rapid
  // creates near the boundary could both pass and land at maxPrompts+1 — acceptable for a
  // soft ceiling. STRICT enforcement would wrap the count + create in a db.$transaction so
  // the count is read under the same write lock. 409 Conflict (not 400) reads correctly:
  // the request is well-formed, it just conflicts with the current resource limit.
  const count = await db.prompt.count();
  if (count >= config.maxPrompts) {
    return NextResponse.json({ error: `prompt limit reached (${config.maxPrompts})` }, { status: 409 });
  }

  const body = parsed.data;
  const prompt = await db.prompt.create({
    data: {
      name: body.name,
      versions: {
        create: {
          label: "v1", text: body.text, params: JSON.stringify(body.params),
          customChecks: JSON.stringify(body.customChecks), rubricWeights: JSON.stringify(DEFAULT_WEIGHTS), isBaseline: true,
        },
      },
    },
    include: { versions: true },
  });
  await db.prompt.update({ where: { id: prompt.id }, data: { baselineVersionId: prompt.versions[0].id } });
  return NextResponse.json(prompt, { status: 201 });
}
