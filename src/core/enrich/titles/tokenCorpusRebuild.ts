/**
 * Reconstruction de l'index IDF des titres (`token-df.json`) : tous les
 * titres connus (noms bruts, objets, cache des codes-barres), un document
 * par titre distinct. La résolution ne lit que le fichier, jamais la base ;
 * ce module est appelé par le job `titleIdfRebuild` du worker, déclenché
 * depuis l'admin.
 */
import { existsSync, readFileSync } from "node:fs";

import {
  buildTokenCorpusIndexFromTitles,
  tokenCorpusIndexPath,
  TOKEN_CORPUS_INDEX_SCHEMA_VERSION,
  writeTokenCorpusIndex,
} from "@/core/enrich/titles/tokenCorpusIndex";

type TitleSource = () => Promise<readonly (string | null | undefined)[]>;

/** Les titres de la base : noms bruts, noms d'objets, noms du cache. */
async function titlesFromDatabase(): Promise<string[]> {
  const { prisma } = await import("@/lib/db/prisma");
  const [rawNames, items, caches] = await Promise.all([
    prisma.rawName.findMany({ select: { value: true } }),
    prisma.item.findMany({ select: { name: true } }),
    prisma.barcodeCache.findMany({
      select: { cleanName: true, displayName: true },
    }),
  ]);
  return [
    ...rawNames.map((row) => row.value),
    ...items.map((row) => row.name),
    ...caches.flatMap((row) => [row.cleanName, row.displayName]),
  ].filter((value): value is string => typeof value === "string");
}

export type TokenCorpusRebuildResult = {
  docCount: number;
  tokenCount: number;
  filePath: string;
  /** Jetons les plus fréquents, pour le journal. */
  top: { token: string; df: number }[];
};

export async function rebuildTokenCorpusIndex(
  opts: { source?: TitleSource; filePath?: string } = {},
): Promise<TokenCorpusRebuildResult> {
  const raw = await (opts.source ?? titlesFromDatabase)();
  const titles = new Set<string>();
  for (const value of raw) {
    const title = value?.trim();
    if (title) titles.add(title);
  }
  const stats = buildTokenCorpusIndexFromTitles([...titles]);
  const filePath = await writeTokenCorpusIndex(
    stats,
    opts.filePath ?? tokenCorpusIndexPath(),
  );
  const top = [...stats.documentFrequency.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([token, df]) => ({ token, df }));
  return {
    docCount: stats.docCount,
    tokenCount: stats.documentFrequency.size,
    filePath,
    top,
  };
}

export type TokenCorpusIndexSummary = {
  builtAt: string | null;
  docCount: number;
  tokenCount: number;
};

/** Ce que l'admin affiche de l'index en place ; `null` s'il n'existe pas. */
export function readTokenCorpusIndexSummary(
  filePath = tokenCorpusIndexPath(),
): TokenCorpusIndexSummary | null {
  if (!existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as {
      schemaVersion?: number;
      builtAt?: string;
      docCount?: number;
      documentFrequency?: Record<string, number>;
    };
    if (raw.schemaVersion !== TOKEN_CORPUS_INDEX_SCHEMA_VERSION) return null;
    return {
      builtAt: typeof raw.builtAt === "string" ? raw.builtAt : null,
      docCount: typeof raw.docCount === "number" ? raw.docCount : 0,
      tokenCount: Object.keys(raw.documentFrequency ?? {}).length,
    };
  } catch {
    return null;
  }
}
