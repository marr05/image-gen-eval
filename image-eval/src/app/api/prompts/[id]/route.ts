import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { db } from "@/lib/db";
import { parseVersion } from "@/lib/serializers";
import { runImagesDir } from "@/lib/imageStore";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const prompt = await db.prompt.findUnique({
    where: { id },
    include: { versions: { orderBy: { createdAt: "asc" }, include: { runs: { orderBy: { createdAt: "asc" } } } } },
  });
  if (!prompt) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ...prompt, versions: prompt.versions.map(parseVersion) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const prompt = await db.prompt.findUnique({ where: { id } });
  if (!prompt) return NextResponse.json({ error: "not found" }, { status: 404 });

  // Best-effort cleanup of this prompt's live-run image FILES before the DB cascade, so the
  // volume doesn't accumulate orphans. Only /api/run-images/<file> paths are ours to delete;
  // seed images (/generated/seed) are static/shared — never touched. Failures are ignored
  // (file already gone / never written), and never block the delete.
  const samples = await db.sample.findMany({
    where: { run: { version: { promptId: id } } },
    select: { imageUrl: true },
  });
  await Promise.all(
    samples.map(async (s) => {
      const m = /^\/api\/run-images\/([A-Za-z0-9_-]+\.png)$/.exec(s.imageUrl);
      if (m) { try { await fs.unlink(path.join(runImagesDir(), m[1])); } catch { /* already gone */ } }
    }),
  );

  // onDelete: Cascade on version→run→sample means this removes the whole tree in one call.
  await db.prompt.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
