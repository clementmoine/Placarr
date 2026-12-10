/**
 * `pnpm db:backup` — un dump immédiat de la base vivante, écrit sur le Mac.
 *
 * `pg_dump` tourne dans le conteneur `db` et le dump arrive par stdout dans
 * `backups/postgres/.partial/`, puis il est relu par `pg_restore --list` avant
 * d'être renommé : ni conteneur à créer, ni dossier monté (voir
 * `composeExec.ts`). Chaque étape a un délai maximal ; la rétention reste au
 * service `db-backup` (`docker/postgres/backup.sh loop`).
 */
// Mêmes variables que `compose.yml` (POSTGRES_DB, PLACARR_BACKUP_DIR).
import "dotenv/config";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { finished } from "node:stream/promises";

import { backupDir, dumpName, execInDb } from "./composeExec";

const PREFLIGHT_MS = 15_000;
const DUMP_MS = 10 * 60_000;
const VERIFY_MS = 2 * 60_000;

function log(message: string) {
  process.stdout.write(`[db-backup] ${message}\n`);
}

async function main() {
  const dir = path.resolve(backupDir());
  const name = dumpName(new Date());
  const partial = path.join(dir, ".partial", name);
  await mkdir(path.dirname(partial), { recursive: true });

  await execInDb('pg_isready -q -U "$POSTGRES_USER"', {
    label: "Postgres prêt",
    timeoutMs: PREFLIGHT_MS,
  });

  log(`dump → ${name}`);
  const started = Date.now();
  const out = createWriteStream(partial);
  try {
    await execInDb(
      'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --compress=6 --no-owner --no-privileges',
      { label: "pg_dump", timeoutMs: DUMP_MS, stdout: out },
    );
    await finished(out);
    // Un dump que pg_restore ne sait pas lister n'est pas une sauvegarde.
    await execInDb("pg_restore --list > /dev/null", {
      label: "relecture du dump",
      timeoutMs: VERIFY_MS,
      stdin: createReadStream(partial),
    });
  } catch (error) {
    out.destroy();
    await rm(partial, { force: true });
    throw error;
  }
  const final = path.join(dir, name);
  await rename(partial, final);
  const { size } = await stat(final);
  const seconds = Math.round((Date.now() - started) / 1000);
  log(`ok ${(size / 1024 / 1024).toFixed(1)} Mo en ${seconds} s : ${final}`);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `[db-backup] ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
