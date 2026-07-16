import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { config } from "@/lib/config";

export async function GET() {
  const s = (await db.settings.findFirst()) ?? { id: 1, imageModel: config.imageModel, defaultN: config.defaultN, rubricWeights: "{}" };
  return NextResponse.json(s);
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const s = await db.settings.upsert({
    where: { id: 1 },
    update: { imageModel: body.imageModel, defaultN: body.defaultN },
    create: { id: 1, imageModel: body.imageModel ?? config.imageModel, defaultN: body.defaultN ?? config.defaultN },
  });
  return NextResponse.json(s);
}
