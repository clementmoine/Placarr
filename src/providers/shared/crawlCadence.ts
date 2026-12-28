/**
 * Relevés longs (des dizaines de pages derrière un challenge) lancés par la
 * Sync elle-même, au plus une fois par période.
 *
 * Un relevé est dû quand sa liste manque, quand le dernier passage réussi est
 * trop ancien ou quand la Sync est forcée. Un échec paraît dans le relevé de
 * Sync, garde la liste connue et sera retenté à la Sync suivante.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { packLogsDir } from "@/lib/packPaths";

import type { SourceAttempts } from "./sourceAttempts";

const DAY_MS = 86_400_000;

export type DueCrawl<T> = {
  packId: string;
  /** Nom de la source : journal, relevé de Sync et mémoire du passage. */
  source: string;
  /** Liste écrite par le relevé ; absente, le relevé est dû. */
  target?: string;
  everyDays?: number;
  force?: boolean;
  now?: number;
  run: () => Promise<T>;
};

function passesPath(packId: string): string {
  return path.join(packLogsDir(packId), "crawls.json");
}

/** Résultat du relevé, ou `null` s'il n'était pas dû ou a échoué. */
export async function runDueCrawl<T>(
  { attempt }: SourceAttempts,
  crawl: DueCrawl<T>,
): Promise<T | null> {
  const now = crawl.now ?? Date.now();
  const file = passesPath(crawl.packId);
  const passes = readJsonFileIfExists<Record<string, string>>(file) ?? {};
  const last = Date.parse(passes[crawl.source] ?? "");
  const recent = now - last < (crawl.everyDays ?? 30) * DAY_MS;
  const missing = crawl.target != null && !existsSync(crawl.target);
  if (recent && !crawl.force && !missing) return null;
  return attempt(crawl.source, async () => {
    const result = await crawl.run();
    writeJsonFile(file, {
      ...readJsonFileIfExists<Record<string, string>>(file),
      [crawl.source]: new Date(now).toISOString(),
    });
    return result;
  });
}
