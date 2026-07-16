import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { estimateRunCost } from "@/lib/cost";
import { config } from "@/lib/config";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await params; // id not needed beyond auth/consistency
  const n = Number(req.nextUrl.searchParams.get("n") ?? config.defaultN);
  const settings = await db.settings.findFirst();
  const model = settings?.imageModel ?? config.imageModel;
  // estimateRunCost already includes `model` in its return, so spreading it provides the
  // field — don't also list `model` explicitly (that duplicate key trips TS2783).
  return NextResponse.json({ n, ...estimateRunCost(n, model) });
}
