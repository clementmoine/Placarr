/**
 * Adresses du catalogue à archiver, lues là où chaque pack range ses sources :
 * listes de la Sync (`data/<pack>/sources/`, ou à côté de l'index), index
 * (`catalog.sqlite`) et travail commité (`src/providers/<id>/curated/`). Aucun pack nommé.
 *
 * La base de la collection n'est jamais lue : ce qui n'est connu que par un
 * objet du propriétaire ne part pas chez Archive.org.
 */
import { existsSync, readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

import { yieldToEventLoop } from "@/lib/async";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { createLog } from "@/lib/log";
import { dataRoot } from "@/lib/runtimeData";
import { openSqliteReadOnly } from "@/providers/shared/sqliteIndexHandle";

import {
  knownCopyOf,
  urlsInText,
  type ArchivePolicy,
  type ArchiveTarget,
  type KnownCopy,
} from "./archivePolicy";
import type { ArchiveStore } from "./archiveStore";

const harvestLog = createLog("WebArchive");

/** Dossiers volumineux d'un pack, sans liste de sources. */
const SKIPPED_DIRS = new Set([
  "cards",
  "foil",
  "staging",
  "products",
  "documents",
  "logs",
  "shaders",
  "uploads",
  "models",
  "http",
  "node_modules",
]);
const MAX_DEPTH = 4;
/** Index d'identification visuelle : dérivés du catalogue, sans source. */
const DERIVED_INDEX = /-(?:visual|embedding)-index\.json$/;
/** Le worker partage son fil : on le rend entre deux morceaux. */
const CHUNK_CHARS = 500_000;
const URLS_PER_BATCH = 2_000;

async function filesUnder(
  root: string,
  keep: (relative: string) => boolean,
  skipped: ReadonlySet<string> = new Set(),
  maxDepth = Number.POSITIVE_INFINITY,
): Promise<string[]> {
  const found: string[] = [];
  const walk = async (relative: string, depth: number): Promise<void> => {
    const entries = await readdir(path.join(root, relative), {
      withFileTypes: true,
    }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const child = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) {
        if (depth < maxDepth && !skipped.has(entry.name)) {
          await walk(child, depth + 1);
        }
      } else if (entry.isFile() && keep(child)) {
        found.push(path.join(root, child));
      }
    }
  };
  await walk("", 1);
  return found;
}

/** Fichiers de sources des packs et du code, au moment de l'appel. */
export async function catalogueSourceFiles(
  roots: { data: string; providers: string } = {
    data: dataRoot(),
    providers: path.join(process.cwd(), "src", "providers"),
  },
): Promise<string[]> {
  const found = await filesUnder(
    roots.data,
    (file) => /(?:\.json|\/catalog\.sqlite)$/.test(file),
    SKIPPED_DIRS,
    MAX_DEPTH,
  );
  const packDirs = new Set(
    found.filter((f) => f.endsWith(".sqlite")).map((f) => path.dirname(f)),
  );
  const packs = found.filter(
    (file) =>
      file.endsWith(".sqlite") ||
      file.includes(`${path.sep}sources${path.sep}`) ||
      (packDirs.has(path.dirname(file)) && !DERIVED_INDEX.test(file)),
  );
  const curated = existsSync(roots.providers)
    ? await filesUnder(roots.providers, (file) =>
        /\/curated\/.*\.(?:json|md)$/.test(file),
      )
    : [];
  return [...packs, ...curated];
}

async function* sqliteTexts(file: string): AsyncGenerator<string> {
  const db = openSqliteReadOnly(file);
  try {
    const tables = db
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'")
      .all() as { name: string; sql: string | null }[];
    const virtual = tables
      .filter((table) => /^CREATE VIRTUAL/i.test(table.sql ?? ""))
      .map((table) => table.name);
    const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
    for (const { name } of tables) {
      // Une table de recherche et ses tables internes répètent le contenu.
      if (virtual.some((v) => name === v || name.startsWith(`${v}_`))) continue;
      const columns = db
        .prepare(`PRAGMA table_info(${quoted(name)})`)
        .all() as { name: string }[];
      for (const column of columns) {
        const c = quoted(column.name);
        for (const row of db
          .prepare(
            `SELECT ${c} AS text FROM ${quoted(name)}
             WHERE typeof(${c}) = 'text' AND ${c} LIKE '%http%'`,
          )
          .iterate() as Iterable<{ text: string }>) {
          yield row.text.replaceAll("\\/", "/");
        }
      }
    }
  } finally {
    db.close();
  }
}

/** Morceaux d'un texte, coupés après un guillemet : jamais dans une adresse. */
export function* textChunks(
  text: string,
  size = CHUNK_CHARS,
): Generator<string> {
  let start = 0;
  while (start < text.length) {
    const quote = text.indexOf('"', start + size);
    const end = quote < 0 ? text.length : quote + 1;
    yield text.slice(start, end);
    start = end;
  }
}

async function* fileTexts(file: string): AsyncGenerator<string> {
  if (file.endsWith(".sqlite")) {
    yield* sqliteTexts(file);
    return;
  }
  for (const chunk of textChunks(readFileSync(file, "utf8"))) {
    // `\/` et `\u0026` : les deux écritures JSON qui coupent une adresse.
    yield chunk.replaceAll("\\/", "/").replaceAll("\\u0026", "&");
    await yieldToEventLoop();
  }
}

/** Adresses d'un texte, réparties entre copies déjà citées et envois. */
export function sortUrls(
  text: string,
  targetOf: ArchivePolicy,
): {
  targets: ArchiveTarget[];
  copies: KnownCopy[];
} {
  const targets: ArchiveTarget[] = [];
  const copies: KnownCopy[] = [];
  for (const url of urlsInText(text)) {
    const copy = knownCopyOf(url);
    if (copy) copies.push(copy);
    else {
      const target = targetOf(url);
      if (target) targets.push(target);
    }
  }
  return { targets, copies };
}

/** Relève les adresses de tous les catalogues ; rend le nombre d'ajouts. */
export async function harvestCatalogueUrls(
  store: ArchiveStore,
  opts: {
    targetOf: ArchivePolicy;
    files?: readonly string[];
    signal?: AbortSignal;
  },
): Promise<number> {
  const files = opts.files ?? (await catalogueSourceFiles());
  let added = 0;
  let batch: ArchiveTarget[] = [];
  const flush = async () => {
    if (batch.length) added += store.addTargets(batch);
    batch = [];
    await yieldToEventLoop();
    throwIfJobAborted(opts.signal);
  };
  for (const file of files) {
    throwIfJobAborted(opts.signal);
    try {
      for await (const text of fileTexts(file)) {
        const { targets, copies } = sortUrls(text, opts.targetOf);
        for (const target of targets) batch.push(target);
        if (batch.length >= URLS_PER_BATCH) await flush();
        if (copies.length) store.addKnownCopies(copies);
      }
    } catch (error) {
      throwIfJobAborted(opts.signal);
      // Un index en cours de remplacement ne doit pas arrêter les autres.
      harvestLog.warn(`${path.basename(file)} illisible, passé :`, error);
    }
    await flush();
  }
  store.markHarvested();
  return added;
}
