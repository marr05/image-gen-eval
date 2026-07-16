import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createVersionSchema } from "@/lib/schema";
import { DEFAULT_WEIGHTS } from "@/lib/rubric";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // safeParse so a bad payload is a clean 400 (the form surfaces the issues) not a 500.
  const parsed = createVersionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid version", issues: parsed.error.issues }, { status: 400 });
  }
  const body = parsed.data;
  const version = await db.promptVersion.create({
    data: {
      promptId: id, label: body.label, text: body.text, params: JSON.stringify(body.params),
      customChecks: JSON.stringify(body.customChecks), rubricWeights: JSON.stringify(DEFAULT_WEIGHTS),
    },
  });
  return NextResponse.json(version, { status: 201 });
}
