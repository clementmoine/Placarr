/**
 * Write then rename — avoids truncated shards if the process dies mid-write.
 * Creates the parent folder when needed.
 */
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export function writeFileAtomic(
  dest: string,
  data: string | NodeJS.ArrayBufferView,
): void {
  mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.tmp`;
  try {
    writeFileSync(tmp, data);
    renameSync(tmp, dest);
  } catch (err) {
    try {
      unlinkSync(tmp);
    } catch {
      /* rien à nettoyer */
    }
    throw err;
  }
}
