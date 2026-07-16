import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { triggerRunSchema } from "@/lib/schema";
import { config } from "@/lib/config";
import { startRunJob } from "@/lib/runner";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = triggerRunSchema.parse(await req.json().catch(() => ({})));
  const sampleCount = body.sampleCount ?? config.defaultN;
  const run = await db.run.create({ data: { versionId: id, sampleCount, status: "pending" } });
  startRunJob(run.id);
  return NextResponse.json(run, { status: 202 });
}
