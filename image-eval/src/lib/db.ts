import "./env";
import { PrismaClient } from "@prisma/client";
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const db = globalForPrisma.prisma ?? new PrismaClient();
// SQLite WAL mode: better read/write concurrency for our single-instance app.
db.$executeRawUnsafe("PRAGMA journal_mode=WAL;").catch(() => {});
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
