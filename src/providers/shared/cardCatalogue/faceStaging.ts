/**
 * Mise en staging des faces d'une source : un fichier par ligne sous
 * `stagingDir`, sauté s'il est déjà là (sauf `force`), sinon téléchargé et
 * écrit. Une pause suit chaque téléchargement tenté, réussi ou non, jamais un
 * fichier sauté : la politesse vaut pour chaque requête, pas pour un échec de
 * moins. L'installation dans `cards/` reste à la récolte (choix propre à la
 * source).
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { sleep } from "@/lib/async";

export type StageFaceFilesResult = { ok: number; skip: number; fail: number };

export async function stageFaceFiles<T>(
  rows: Iterable<T>,
  opts: {
    stagingDir: string;
    /** Nom du fichier de la ligne, relatif à `stagingDir`. */
    fileName: (row: T) => string;
    /** Octets de la face, `null` si absente ou rejetée. */
    download: (row: T) => Promise<Buffer | null>;
    force?: boolean;
    /** Pause après chaque téléchargement tenté (ms). */
    delayMs?: number;
    /** Attente injectable (tests) ; `sleep` partagé par défaut. */
    pause?: (ms: number) => Promise<void>;
  },
): Promise<StageFaceFilesResult> {
  mkdirSync(opts.stagingDir, { recursive: true });
  const pause = opts.pause ?? ((ms: number) => sleep(ms));
  const delayMs = opts.delayMs ?? 0;
  const result: StageFaceFilesResult = { ok: 0, skip: 0, fail: 0 };
  for (const row of rows) {
    const dest = path.join(opts.stagingDir, opts.fileName(row));
    if (!opts.force && existsSync(dest)) {
      result.skip += 1;
      continue;
    }
    const buf = await opts.download(row);
    if (buf) {
      mkdirSync(path.dirname(dest), { recursive: true });
      writeFileSync(dest, buf);
      result.ok += 1;
    } else {
      result.fail += 1;
    }
    if (delayMs > 0) await pause(delayMs);
  }
  return result;
}
