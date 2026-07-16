// Bare specifiers (not the `node:` URI form) — see the next.config webpack note.
import { promises as fs } from "fs";
import path from "path";

// WHERE run images live and HOW they're served — both deliberate:
//
// 1. Served via an API route (/api/run-images/<file>), NOT Next's static /public handler.
//    The standalone production server only serves /public files that existed at BUILD time
//    (e.g. the baked seed images); files written to /public at RUNTIME are not served and
//    404. A dynamic route handler reads from disk per request, so it always serves them.
//
// 2. Stored UNDER the data dir (the persistent volume, /app/data), not /public. That single
//    Railway volume already holds the SQLite DB, so run images written here survive redeploys
//    too — the DB row and its image file stay together instead of the file being wiped with
//    the ephemeral container filesystem.
export function runImagesDir(): string {
  const dataDir = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
  return path.join(dataDir, "run-images");
}

export async function saveImage(b64: string, id: string): Promise<string> {
  const dir = runImagesDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${id}.png`), Buffer.from(b64, "base64"));
  return `/api/run-images/${id}.png`;
}
