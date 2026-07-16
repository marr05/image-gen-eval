import { describe, it, expect, afterAll } from "vitest";
import { db } from "./db";

describe("db", () => {
  afterAll(async () => { await db.$disconnect(); });
  it("creates and reads a prompt with a version", async () => {
    const p = await db.prompt.create({
      data: {
        name: `test-${Date.now()}`,
        versions: { create: { label: "v1", text: "a cat", params: "{}", customChecks: "[]", rubricWeights: "{}", isBaseline: true } },
      },
      include: { versions: true },
    });
    expect(p.versions).toHaveLength(1);
    expect(p.versions[0].isBaseline).toBe(true);
    await db.prompt.delete({ where: { id: p.id } });
  });
});
