/**
 * `pnpm db:restore latest|<fichier.dump> [base]` — restaure un dump.
 *
 * La base cible est par défaut `placarr_restore_test` : tester une sauvegarde
 * ne touche jamais la base vivante. L'écraser (`POSTGRES_DB`, `placarr`)
 * demande `FORCE=1` — arrêter Next et les workers avant.
 *
 * Le dump est lu sur le Mac et envoyé par stdin à `pg_restore` dans le
 * conteneur `db` (voir `composeExec.ts`) ; chaque étape a un délai maximal.
 */
// Mêmes variables que `compose.yml` (POSTGRES_DB, PLACARR_BACKUP_DIR).
import "dotenv/config";
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

import { backupDir, execInDb, latestDump, restoreTarget } from "./composeExec";

const ADMIN_MS = 60_000;
const RESTORE_MS = 30 * 60_000;

function log(message: string) {
  process.stdout.write(`[db-restore] ${message}\n`);
}

async function main() {
  const [source, rawTarget] = process.argv.slice(2);
  if (!source) {
    throw new Error("usage : pnpm db:restore latest|<fichier.dump> [base]");
  }
  const dir = path.resolve(backupDir());
  const name = source === "latest" ? latestDump(await readdir(dir)) : source;
  if (!name) throw new Error(`aucun dump dans ${dir}`);
  const file = path.isAbsolute(name) ? name : path.join(dir, name);

  const target = restoreTarget(
    rawTarget,
    process.env.POSTGRES_DB?.trim() || "placarr",
    process.env.FORCE === "1",
  );

  log(`${path.basename(file)} → ${target}`);
  await execInDb(
    `psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -q ` +
      `-c 'DROP DATABASE IF EXISTS "${target}" WITH (FORCE);' ` +
      `-c 'CREATE DATABASE "${target}";'`,
    { label: "recréation de la base", timeoutMs: ADMIN_MS },
  );
  await execInDb(
    `pg_restore -U "$POSTGRES_USER" --no-owner --no-privileges --exit-on-error -d "${target}"`,
    {
      label: "pg_restore",
      timeoutMs: RESTORE_MS,
      stdin: createReadStream(file),
    },
  );
  log(`tables et lignes estimées dans ${target} :`);
  await execInDb(
    `psql -U "$POSTGRES_USER" -d "${target}" -q -c 'ANALYZE;' ` +
      `-c 'SELECT relname AS table, n_live_tup AS rows FROM pg_stat_user_tables ORDER BY relname;'`,
    { label: "relevé des tables", timeoutMs: ADMIN_MS },
  );
}

main().catch((error: unknown) => {
  process.stderr.write(
    `[db-restore] ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
