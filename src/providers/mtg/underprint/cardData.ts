/**
 * Fiches de cartes de Magic Online : numéro de catalogue (celui que donne
 * Scryfall) → illustration, style de cadre, effet premium. Un fichier XML par
 * extension, relu seulement quand son empreinte change.
 */
import { runWithConcurrency } from "@/lib/async";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { MTG_PACK_ID } from "../pack";
import { downloadMtgoFile, type MtgoClient } from "./mtgoClient";

/** `[illustration, style de cadre, effet premium]`. */
export type MtgoCard = readonly [number, number, number];
type CardSet = Record<string, MtgoCard>;
type CardDataSource = {
  sets: Record<string, { digest: string; cards: CardSet }>;
};

const sourcePath = () => packSyncedSourcePath(MTG_PACK_ID, "mtgo-cards.json");
/** Extensions ; les fichiers `_DO` décrivent des produits, pas des cartes. */
const CARD_SET_FILE = /^CardDataSource\/client_(?!.*_DO\.xml$)[^/]+\.xml$/;

export function parseCardSet(xml: string): CardSet {
  const cards: CardSet = {};
  for (const block of xml.split("<DigitalObject ").slice(1)) {
    const id = /^DigitalObjectCatalogID="DOC_(\d+)"/.exec(block)?.[1];
    const read = (field: string) =>
      Number(new RegExp(`<${field} value="(\\d+)"`).exec(block)?.[1] ?? 0);
    const art = read("ARTID");
    // Une version foil renvoie à sa carte et n'a pas d'illustration à elle.
    // Encadré de texte déplacé : un autre calque de cadre, non pris en charge.
    if (id && art && !block.includes("<TEXT_POSITION ")) {
      cards[id] = [art, read("FRAMESTYLE"), read("PREMIUM_EFFECT")];
    }
  }
  return cards;
}

export async function syncMtgoCards(
  client: MtgoClient,
): Promise<Map<number, MtgoCard>> {
  const known = readJsonFileIfExists<CardDataSource>(sourcePath())?.sets ?? {};
  const files = [...client.files].filter(([file]) => CARD_SET_FILE.test(file));
  if (!files.length) throw new Error("MTGO : aucune fiche de cartes");
  const sets: CardDataSource["sets"] = {};
  let changed = false;
  await runWithConcurrency(files, 2, async ([file, digest]) => {
    if (known[file]?.digest === digest) {
      sets[file] = known[file];
      return;
    }
    const xml = await downloadMtgoFile(`${client.baseUrl}/${file}`);
    sets[file] = { digest, cards: parseCardSet(xml.toString("utf8")) };
    changed = true;
  });
  if (changed) writeJsonFile(sourcePath(), { sets });
  return new Map(
    Object.values(sets).flatMap(({ cards }) =>
      Object.entries(cards).map(([id, card]) => [Number(id), card] as const),
    ),
  );
}
