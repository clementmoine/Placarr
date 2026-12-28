/**
 * Promos One Piece que punk-records ne connaît pas dans une langue.
 *
 * BANDAI TCG+ donne le numéro et l'image, jamais la version. Un numéro déjà
 * connu dans une autre langue est donc rattaché par l'image ; un numéro
 * inconnu partout devient une carte seulement s'il n'a qu'une entrée. Le reste
 * est compté, pas deviné.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { sleep } from "@/lib/async";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { createLog } from "@/lib/log";
import { cardDiskIdFromPrintKey } from "@/lib/packAssetUrls";
import { packCardDir, packSyncedSourcePath } from "@/lib/packPaths";
import {
  downloadBandaiTcgPlusImage,
  pickSameArt,
  writeBandaiTcgPlusFace,
} from "@/providers/shared/bandaiTcgPlus/faces";
import {
  loadBandaiTcgPlusList,
  refreshBandaiTcgPlusList,
  type BandaiTcgPlusCard,
} from "@/providers/shared/bandaiTcgPlus/list";
import type {
  LocalPrintSearchRow,
  LocalPrintsIndex,
} from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { runDueCrawl } from "@/providers/shared/crawlCadence";
import { createSourceAttempts } from "@/providers/shared/sourceAttempts";

import { ONEPIECE_PACK_ID } from "../pack";
import { onepiecePrintIdentity, onepiecePrintKey } from "../printIdentity";

const rawLog = createLog();

const CATALOGUES = [
  {
    lang: "en",
    catalogue: { gameId: 4, imageFolder: "OP-EN" },
    file: "bandai-tcgplus-en.json",
  },
  {
    lang: "ja",
    catalogue: { gameId: 8, imageFolder: "OP-JA" },
    file: "bandai-tcgplus-ja.json",
  },
  {
    lang: "fr",
    catalogue: { gameId: 13, imageFolder: "OP-FR" },
    file: "bandai-tcgplus-fr.json",
  },
] as const;

const LANGS = CATALOGUES.map((entry) => entry.lang);

export type OnepiecePromosInstall = {
  prints: number;
  titles: number;
  /** Entrées qu'aucune image ne rattache à un tirage connu. */
  unlinked: string[];
};

const numberOf = (row: Pick<LocalPrintSearchRow, "setCode" | "number">) =>
  `${row.setCode}-${row.number}`.toLowerCase();

/** Le recto Bandai d'un tirage, dans n'importe quelle langue. */
function heldFace(rows: readonly LocalPrintSearchRow[]): Buffer | null {
  for (const row of rows) {
    if (!row.art) continue;
    const disk = cardDiskIdFromPrintKey(row.printKey, row.lang);
    if (!disk) continue;
    const file = path.join(packCardDir(ONEPIECE_PACK_ID, disk), row.art);
    if (existsSync(file)) return readFileSync(file);
  }
  return null;
}

export async function installOnepieceTcgPlusPromos(
  index: LocalPrintsIndex,
  lang: string,
  cards: readonly BandaiTcgPlusCard[],
  opts: { delayMs?: number } = {},
): Promise<OnepiecePromosInstall> {
  const rowsByNumber = new Map<string, LocalPrintSearchRow[]>();
  for (const row of LANGS.flatMap((l) => index.listRowsForLanguage(l))) {
    const key = numberOf(row);
    rowsByNumber.set(key, [...(rowsByNumber.get(key) ?? []), row]);
  }
  const missing = new Map<string, BandaiTcgPlusCard[]>();
  for (const card of cards) {
    const identity = onepiecePrintIdentity(card.number);
    if (!identity || !card.name) continue;
    const key = `${identity.set}-${identity.number}`.toLowerCase();
    if (rowsByNumber.get(key)?.some((row) => row.lang === lang)) continue;
    missing.set(key, [...(missing.get(key) ?? []), card]);
  }

  const out: OnepiecePromosInstall = { prints: 0, titles: 0, unlinked: [] };
  for (const [key, entries] of missing) {
    throwIfJobAborted();
    const images: { item: BandaiTcgPlusCard; image: Buffer }[] = [];
    for (const item of entries) {
      const image = await downloadBandaiTcgPlusImage(item.image);
      if (image) images.push({ item, image });
      await sleep(opts.delayMs ?? 250);
    }
    if (images.length < entries.length) {
      // Sans toutes les images, la bonne peut manquer : à la prochaine Sync.
      out.unlinked.push(...entries.map((entry) => entry.number));
      continue;
    }

    const known = Map.groupBy(rowsByNumber.get(key) ?? [], (r) => r.printKey);
    const links: {
      printKey: string;
      card: BandaiTcgPlusCard;
      image: Buffer;
      model?: LocalPrintSearchRow;
    }[] = [];
    if (known.size === 0 && images.length === 1) {
      const { item, image } = images[0]!;
      const printKey = onepiecePrintKey(item.number);
      if (printKey) links.push({ printKey, card: item, image });
    }
    // Chaque entrée va au tirage qu'elle montre, une seule fois.
    let left = images;
    for (const [printKey, rows] of known) {
      const reference = heldFace(rows);
      const same = reference ? await pickSameArt(reference, left) : null;
      if (!same) continue;
      links.push({
        printKey,
        card: same.item,
        image: same.image,
        model: rows[0],
      });
      left = left.filter((entry) => entry.item !== same.item);
    }
    const linked = new Set(links.map((link) => link.card));
    out.unlinked.push(
      ...entries.filter((e) => !linked.has(e)).map((e) => e.number),
    );

    for (const { printKey, card, image, model } of links) {
      const disk = cardDiskIdFromPrintKey(printKey, lang);
      const identity = onepiecePrintIdentity(card.number);
      if (!disk || !identity) continue;
      index.writePrints([
        {
          printKey,
          setCode: model?.setCode ?? identity.set,
          number: model?.number ?? identity.number,
          cardType: model?.cardType ?? identity.set,
          grouping: model?.grouping ?? null,
          category: model?.category ?? null,
          sourceUrl: model?.sourceUrl ?? card.image,
          titles: [
            // La rareté est celle du tirage, pas de la langue.
            { lang, fullName: card.name, rarity: model?.rarity ?? null },
          ],
        },
      ]);
      const art = await writeBandaiTcgPlusFace(
        packCardDir(ONEPIECE_PACK_ID, disk),
        "art",
        image,
      );
      index.writeAssets([{ printKey, lang, art, sourceUrl: card.image }]);
      if (!model) out.prints += 1;
      out.titles += 1;
    }
  }
  return out;
}

export async function syncOnepieceTcgPlusPromos(
  index: LocalPrintsIndex,
  opts: { force?: boolean } = {},
): Promise<{ prints: number; titles: number }> {
  const attempts = createSourceAttempts();
  const total = { prints: 0, titles: 0 };
  for (const { lang, catalogue, file } of CATALOGUES) {
    const list = packSyncedSourcePath(ONEPIECE_PACK_ID, file);
    const source = `BANDAI TCG+ (${lang.toUpperCase()})`;
    const read = await runDueCrawl(attempts, {
      packId: ONEPIECE_PACK_ID,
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
    const done = await attempts.attempt(`${source}, promos`, () =>
      installOnepieceTcgPlusPromos(index, lang, loadBandaiTcgPlusList(list)),
    );
    if (!done) continue;
    total.prints += done.prints;
    total.titles += done.titles;
    rawLog.info(
      `── ${source} — ${done.titles} titres posés dont ${done.prints} cartes nouvelles, ${done.unlinked.length} non rattachées${done.unlinked.length ? ` (${done.unlinked.join(", ")})` : ""}`,
    );
  }
  return total;
}
