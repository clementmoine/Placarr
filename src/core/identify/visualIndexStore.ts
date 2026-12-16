/**
 * Socle des index de signaux (dHash / aHash / couleur) d'un pack : fichier
 * JSON + compteur, cache par mtime, réemploi des faces inchangées, recherche.
 *
 * Cartes et produits scellés n'y diffèrent que par les paramètres : nom du
 * fichier, versions lisibles, champ clé, champs comparés, cadrage. Le parcours
 * des dossiers reste dans chaque module, les arborescences n'ont rien en
 * commun.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { hammingDistance } from "@/core/enrich/media/coverConsensus";
import { extractCardVisualSignals } from "@/core/identify/cardVisualSignals";
import {
  canReuseVisualEntry,
  faceFingerprint,
  sameIndexRows,
} from "@/core/identify/visualIndexReuse";
import {
  byDistanceThenKey,
  topWithAmbiguity,
} from "@/core/identify/visualMatchRanking";
import { readJsonFile } from "@/lib/fs/jsonFile";
import {
  invalidatePackDiscovery,
  listPackIdsContaining,
  packDataDir,
} from "@/lib/packPaths";

type VisualSignals = {
  hash: string;
  aHash?: string;
  color?: string;
  fp?: string;
};

type VisualEntry = VisualSignals & { lang: string; artRel: string };

type VisualFile<Entry> = {
  version: number;
  packId: string;
  lang: string;
  builtAt: string;
  entries: Entry[];
};

const LANG_SEGMENT = /^[a-z]{2}([a-z]{2})?$/i;

/** Face locales — excludes 2–4 letter set codes (`ec`, `gaku`, …). */
const FACE_LANGS = new Set([
  "fr",
  "en",
  "ja",
  "it",
  "de",
  "es",
  "pt",
  "ko",
  "zh",
  "nl",
  "pl",
  "ru",
]);

export function isFaceLang(name: string): boolean {
  const code = name.trim().toLowerCase();
  return FACE_LANGS.has(code) && LANG_SEGMENT.test(code);
}

/** Clé d'une face (trois parties) ou d'un objet dans une langue (deux). */
export function visualFaceKey(
  objectKey: string,
  lang: string,
  artRel?: string,
): string {
  return artRel ? `${objectKey}\0${lang}\0${artRel}` : `${objectKey}\0${lang}`;
}

/**
 * Entrées par clé de face, plus la clé de langue pour les faces que
 * `localeFallback` accepte (la dernière l'emporte).
 */
export function visualEntriesByKey<
  Key extends string,
  Entry extends VisualEntry & Record<Key, string>,
>(
  entries: readonly Entry[] | null | undefined,
  keyField: Key,
  localeFallback: (entry: Entry) => boolean = () => true,
): Map<string, Entry> | null {
  if (!entries?.length) return null;
  const map = new Map<string, Entry>();
  for (const entry of entries) {
    map.set(visualFaceKey(entry[keyField], entry.lang, entry.artRel), entry);
    if (localeFallback(entry)) {
      map.set(visualFaceKey(entry[keyField], entry.lang), entry);
    }
  }
  return map;
}

/**
 * Une face du disque : l'entrée antérieure si le fichier n'a pas bougé, sinon
 * ses signaux recalculés ; `null` si elle est illisible.
 */
export async function readVisualFace<Entry extends VisualEntry>(
  abs: string,
  artRel: string,
  prior: Entry | undefined,
  opts: { artBand: boolean },
): Promise<{ reused: Entry } | { signals: VisualSignals } | null> {
  const fp = faceFingerprint(abs);
  if (canReuseVisualEntry(prior, artRel, fp)) return { reused: prior };
  if (!existsSync(abs)) return null;
  const signals = await extractCardVisualSignals(readFileSync(abs), opts);
  if (!signals) return null;
  return {
    signals: {
      hash: signals.dHash,
      aHash: signals.aHash,
      color: signals.color,
      ...(fp ? { fp } : {}),
    },
  };
}

/** Top‑k des dHash les plus proches. L'appelant confirme, jamais d'office. */
export function matchVisualHash<
  Key extends string,
  Entry extends VisualEntry,
  Match extends { distance: number; ambiguous?: boolean } & Record<Key, string>,
>(
  hash: string,
  index: VisualFile<Entry>,
  keyField: Key,
  toMatch: (entry: Entry, distance: number, packId: string) => Match,
  opts?: { limit?: number; maxDistance?: number; minMargin?: number },
): Match[] {
  const maxDistance = opts?.maxDistance ?? 10;
  const scored: Match[] = [];
  for (const entry of index.entries) {
    const distance = hammingDistance(hash, entry.hash);
    if (distance > maxDistance) continue;
    scored.push(toMatch(entry, distance, index.packId));
  }
  scored.sort(byDistanceThenKey(keyField));
  return topWithAmbiguity(scored, opts?.limit ?? 5, opts?.minMargin ?? 2);
}

export function createVisualIndexStore<
  Entry extends VisualEntry,
  File extends VisualFile<Entry>,
>({
  fileName,
  versions,
  comparedFields,
}: {
  fileName: string;
  /** Versions de fichier que le lecteur accepte. */
  versions: readonly File["version"][];
  /** Champs dont un écart impose de réécrire l'index. */
  comparedFields: readonly (keyof Entry)[];
}) {
  /** Process-local cache — live camera hits this every ~1s; avoid re-parsing 70k+ JSON. */
  const cache = new Map<string, { mtimeMs: number; file: File }>();

  const indexPath = (packId: string) =>
    path.join(packDataDir(packId), fileName);
  const countPath = (packId: string) => `${indexPath(packId)}.count`;

  const entriesEqual = (a: readonly Entry[], b: readonly Entry[]) =>
    sameIndexRows(a, b, comparedFields);

  function load(packId: string): File | null {
    const filePath = indexPath(packId);
    if (!existsSync(filePath)) {
      cache.delete(packId);
      return null;
    }
    try {
      const mtimeMs = statSync(filePath).mtimeMs;
      const cached = cache.get(packId);
      if (cached && cached.mtimeMs === mtimeMs) return cached.file;
      const parsed = readJsonFile<File>(filePath);
      if (
        !versions.includes(parsed?.version) ||
        !Array.isArray(parsed.entries)
      ) {
        return null;
      }
      cache.set(packId, { mtimeMs, file: parsed });
      return parsed;
    } catch {
      cache.delete(packId);
      return null;
    }
  }

  function write(file: File): File {
    const dest = indexPath(file.packId);
    writeFileSync(dest, JSON.stringify(file));
    invalidatePackDiscovery();
    try {
      writeFileSync(
        countPath(file.packId),
        String(file.entries.length),
        "utf8",
      );
    } catch {
      /* count sidecar is best-effort */
    }
    try {
      cache.set(file.packId, { mtimeMs: statSync(dest).mtimeMs, file });
    } catch {
      cache.delete(file.packId);
    }
    return file;
  }

  /**
   * Persist an index unless it is the same faces/signals as `prior`: a no-op
   * Sync must not bump mtimes (that is what tells the embedding step and the
   * client shards whether anything changed).
   */
  function writeIfChanged(
    file: File,
    prior: File | null,
  ): { file: File; written: boolean } {
    if (
      prior &&
      prior.version === file.version &&
      prior.lang === file.lang &&
      entriesEqual(prior.entries, file.entries)
    ) {
      return { file: prior, written: false };
    }
    return { file: write(file), written: true };
  }

  return {
    indexPath,
    countPath,
    entriesEqual,
    load,
    write,
    writeIfChanged,
    listPackIds: () => listPackIdsContaining(fileName),
  };
}
