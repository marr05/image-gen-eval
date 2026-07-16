import path from "path"; // bare specifier, not `node:path` — see imageStore.ts note (next-dev webpack)
// Force an ABSOLUTE SQLite path so the app, migrations, and tsx scripts all hit the
// same file regardless of cwd. DATA_DIR (absolute) overrides the location; default
// is <cwd>/data. Prisma's absolute form is single-colon: `file:/abs/path`.
//   - "file:./data/dev.db"  -> relative (char after "file:" is ".") -> gets rewritten
//   - "file:/app/data/prod.db" -> already absolute (matches /^file:\//) -> no-op
if (!process.env.DATABASE_URL || !/^file:\//.test(process.env.DATABASE_URL)) {
  const dataDir = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
  process.env.DATABASE_URL = `file:${path.join(dataDir, "dev.db")}`;
}
