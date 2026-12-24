/**
 * CardNexus marketplace faces → `art.cardnexus.*` for Pokémon prints.
 *
 * Fills honest gaps (no local art yet). faceChoice ranks CardNexus below
 * specialized HQ sources; the engine decides which face wins.
 */
import path from "node:path";

import {
  fillCardnexusFaces,
  type CardnexusFaceFillReport,
} from "@/providers/commerce/cardnexus/fillFaces";
import { existsSync } from "node:fs";

import {
  refreshPokemonFaceDecision,
  resolvePokemonArtFilename,
} from "../../disk/faceChoice";
import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import { syncTcgdexPrintAssetsFromDisk } from "../../indexStore";
import {
  listPokemonFaceGapTargets,
  type PokemonFaceGapTarget,
} from "../faceGaps";

export type PokemonCardnexusFillReport = CardnexusFaceFillReport & {
  assetsSynced: number;
};

export async function fillPokemonCardnexusFaces(
  opts: {
    force?: boolean;
    cardsRoot?: string;
    languages?: readonly string[];
    setIds?: readonly string[];
    limit?: number;
    prints?: readonly PokemonFaceGapTarget[];
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<PokemonCardnexusFillReport> {
  const prints =
    opts.prints ??
    listPokemonFaceGapTargets({
      languages: opts.languages,
      setIds: opts.setIds,
      limit: opts.limit,
    });

  const targets = prints.map((p) => ({
    printKey: p.printKey,
    language: p.lang,
    cardDir: pokemonPaperCardDir({
      setId: p.setId,
      lang: p.lang,
      localId: p.localId,
      cardsRoot: opts.cardsRoot,
    }),
  }));

  const report = await fillCardnexusFaces(targets, {
    force: opts.force,
    alreadyHasFace: (cardDir, language) =>
      Boolean(resolvePokemonArtFilename(cardDir, language ?? "fr")),
    onProgress: opts.onProgress,
  });

  const writtenKeys: string[] = [];
  const byLang = new Map<string, string[]>();
  for (let i = 0; i < prints.length; i++) {
    const p = prints[i]!;
    const cardDir = targets[i]!.cardDir;
    const hasArt =
      existsSync(path.join(cardDir, "art.cardnexus.jpg")) ||
      existsSync(path.join(cardDir, "art.cardnexus.jpeg")) ||
      existsSync(path.join(cardDir, "art.cardnexus.png")) ||
      existsSync(path.join(cardDir, "art.cardnexus.webp"));
    if (!hasArt) continue;
    refreshPokemonFaceDecision(cardDir, p.lang);
    writtenKeys.push(p.printKey);
    const list = byLang.get(p.lang) ?? [];
    list.push(p.printKey);
    byLang.set(p.lang, list);
  }

  let assetsSynced = 0;
  if (writtenKeys.length > 0 && !opts.cardsRoot) {
    for (const [lang, keys] of byLang) {
      assetsSynced += syncTcgdexPrintAssetsFromDisk({
        printKeys: keys,
        languages: [lang],
      });
    }
  }

  return { ...report, assetsSynced };
}
