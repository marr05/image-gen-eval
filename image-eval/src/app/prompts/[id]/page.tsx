import { db } from "@/lib/db";
import { notFound } from "next/navigation";
import { PromptDetailClient } from "./PromptDetailClient";

export const dynamic = "force-dynamic";

export default async function PromptDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const prompt = await db.prompt.findUnique({
    where: { id },
    include: { versions: { orderBy: { createdAt: "asc" }, include: { runs: { orderBy: { createdAt: "asc" } } } } },
  });
  if (!prompt) notFound();
  return <PromptDetailClient prompt={JSON.parse(JSON.stringify(prompt))} />;
}
