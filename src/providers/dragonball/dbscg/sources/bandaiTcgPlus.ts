/**
 * Faces Masters de BANDAI TCG+ (640 × 893, marquées SAMPLE).
 *
 * Elles servent aux tirages dont la seule face connue est la vignette
 * 260 × 363 du site Bandai, et aux Leaders sans grande face éveillée. Voir
 * `shared/bandaiTcgPlus` pour ce que la source dit et ne dit pas.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import { createLog } from "@/lib/log";
import { packCardDir, packSyncedSourcePath } from "@/lib/packPaths";
import {
  fillBandaiTcgPlusHoles,
  type BandaiTcgPlusHole,
} from "@/providers/shared/bandaiTcgPlus/faces";
import {
  loadBandaiTcgPlusList,
  refreshBandaiTcgPlusList,
  type BandaiTcgPlusCard,
} from "@/providers/shared/bandaiTcgPlus/list";
import { runDueCrawl } from "@/providers/shared/crawlCadence";
import { createSourceAttempts } from "@/providers/shared/sourceAttempts";

import { dbsFaceFileOf } from "../disk/faceChoice";
import { parseDbsCollectorNumber } from "../identity";
import {
  DBS_CG_PACK_ID,
  dbsCgCardFolder,
  loadDbsCgIndex,
  type DbsPrintRow,
} from "../indexStore";

const rawLog = createLog();

const CATALOGUES = {
  en: {
    catalogue: { gameId: 1, imageFolder: "DB-EN" },
    file: "bandai-tcgplus-en.json",
  },
  fr: {
    catalogue: { gameId: 3, imageFolder: "DB-FR" },
    file: "bandai-tcgplus-fr.json",
  },
} as const;

type Lang = keyof typeof CATALOGUES;

const numberKey = (set: string, number: string) =>
  `${set}-${number}`.toLowerCase();

/** Tirages que seule la vignette Bandai illustre, avec leurs candidates. */
export function dbsCgTcgPlusHoles(
  lang: Lang,
  prints: readonly DbsPrintRow[],
  cards: readonly BandaiTcgPlusCard[],
): BandaiTcgPlusHole[] {
  const byNumber = new Map<string, BandaiTcgPlusCard[]>();
  for (const card of cards) {
    const parsed = parseDbsCollectorNumber(card.number);
    if (!parsed) continue;
    const key = numberKey(parsed.set, parsed.number);
    byNumber.set(key, [...(byNumber.get(key) ?? []), card]);
  }

  return prints.flatMap((print) => {
    const candidates = byNumber.get(numberKey(print.setCode, print.number));
    if (!candidates) return [];
    const cardDir = packCardDir(DBS_CG_PACK_ID, {
      set: print.setCode,
      lang,
      card: dbsCgCardFolder(print),
    });
    if (!existsSync(cardDir)) return [];
    const faces = readdirSync(cardDir).flatMap((file) => {
      const face = dbsFaceFileOf(file);
      return face ? [{ ...face, file }] : [];
    });
    return (["art", "back"] as const).flatMap((role) => {
      const [only, ...others] = faces.filter((face) => face.role === role);
      if (!only || others.length || only.source !== "bandai") return [];
      return [
        {
          print: `${lang}:${print.printKey}`,
          role,
          cardDir,
          reference: path.join(cardDir, only.file),
          candidates,
        },
      ];
    });
  });
}

export async function syncDbsCgTcgPlusFaces(opts: {
  langs: readonly Lang[];
  force?: boolean;
}): Promise<void> {
  const attempts = createSourceAttempts();
  const prints = loadDbsCgIndex()?.prints ?? [];
  for (const lang of opts.langs) {
    const { catalogue, file } = CATALOGUES[lang];
    const list = packSyncedSourcePath(DBS_CG_PACK_ID, file);
    const source = `BANDAI TCG+ (${lang.toUpperCase()})`;
    const read = await runDueCrawl(attempts, {
      packId: DBS_CG_PACK_ID,
      source,
      target: list,
      everyDays: 7,
      force: opts.force,
      run: () => refreshBandaiTcgPlusList(list, catalogue),
    });
    if (read) {
      rawLog.info(
        `── ${source} — ${read.cards} cartes, ${read.otherLanguage} d'une autre langue écartées`,
      );
    }
    const holes = dbsCgTcgPlusHoles(lang, prints, loadBandaiTcgPlusList(list));
    const filled = await attempts.attempt(`${source}, faces`, () =>
      fillBandaiTcgPlusHoles(DBS_CG_PACK_ID, holes),
    );
    if (filled) {
      rawLog.info(
        `── ${source} — ${filled.written} faces posées, ${filled.unproven} sans preuve, ${filled.known} déjà comparées, ${filled.failed} manquées (${holes.length} trous)`,
      );
    }
  }
}
