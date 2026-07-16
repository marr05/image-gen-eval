import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const version = await db.promptVersion.findUniqueOrThrow({ where: { id } });
  await db.$transaction([
    db.promptVersion.updateMany({ where: { promptId: version.promptId }, data: { isBaseline: false } }),
    db.promptVersion.update({ where: { id }, data: { isBaseline: true } }),
    db.prompt.update({ where: { id: version.promptId }, data: { baselineVersionId: id } }),
  ]);
  return NextResponse.json({ ok: true });
}
