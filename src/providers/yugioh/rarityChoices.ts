/**
 * Un même code imprimé existe parfois en plusieurs raretés (`RA03-EN001` en a
 * sept). L'exemplaire choisit la sienne ; le tirage les propose toutes.
 *
 * Anglais : liste YGOPRODeck. Français : ygocards.fr, une tuile par rareté.
 */
import { existsSync } from "node:fs";

import { readJsonFile } from "@/lib/fs/jsonFile";
import { textMatchKey } from "@/lib/text/fold";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";
import { ygocardsIndexPath } from "@/providers/shared/tcgcards/scrapeList";

import { rarityFoil } from "./foil/rarityZones";
import { parseYugiohPrintedCode, yugiohPrintKey } from "./printKey";
import { loadYgoprodeckLedger } from "./ygoprodeck";

/**
 * Le site n'explique pas ses sigles. Chacun est recoupé avec les raretés
 * YGOPRODeck du même numéro anglais (8 187 codes, 2026-12-28) : `psr` et
 * Platinum Secret vont ensemble 401 fois sur 401, `utr` et Ultimate 335 sur
 * 335, `clr` et Collector's 329 sur 339. Libellés du catalogue français.
 */
const SHOP_RARITIES: Record<string, string> = {
  c: "Commune",
  sp: "Short Print",
  r: "Rare",
  sr: "Super Rare",
  ur: "Ultra Rare",
  sec: "Secrète Rare",
  qcr: "Secrète Rare Quart de Siècle",
  psr: "Secrète Platinum",
  clr: "Collector's Rare",
  utr: "Ultimate Rare",
  str: "Starlight Rare",
  gr: "Ghost Rare",
  pgr: "Premium Gold Rare",
  urpr: "Pharaonique Rare",
  dtn: "Commune Duel Terminal",
  dtu: "Ultra Rare Duel Terminal",
};

/** `ra03001-psr-…` ou `bach-fr012-sr-…` → le sigle après le numéro. */
const SLUG_RARITY = /^[a-z0-9]+(?:-[a-z]*\d+)?-([a-z]+)-/;

/** Sans « New », « Reprint »… que la source range parmi les raretés. */
export function distinctRarities(
  labels: readonly (string | null | undefined)[],
): string[] {
  const byKey = new Map<string, string>();
  for (const raw of labels) {
    const label = raw?.trim();
    if (label && rarityFoil(label) && !byKey.has(textMatchKey(label))) {
      byKey.set(textMatchKey(label), label);
    }
  }
  // « Extra Secret » et « Extra Secret Rare » sont la même.
  return [...byKey.values()].filter(
    (label) => !byKey.has(textMatchKey(`${label} Rare`)),
  );
}

export function frenchShopRarities(
  tiles: readonly Pick<DbscardsIndexEntry, "slug" | "ref">[],
): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const { slug, ref } of tiles) {
    const code = ref ? parseYugiohPrintedCode(ref) : null;
    const printKey = code && yugiohPrintKey(code.set, code.number);
    const label = SHOP_RARITIES[SLUG_RARITY.exec(slug)?.[1] ?? ""];
    if (!printKey || !label) continue;
    found.set(
      printKey,
      distinctRarities([...(found.get(printKey) ?? []), label]),
    );
  }
  return found;
}

/** Raretés d'un tirage dans une langue, celle du catalogue en tête. */
export function loadRarityChoices(): (
  printKey: string,
  lang: string,
  shown: string | null,
) => string[] {
  const english = new Map(
    (loadYgoprodeckLedger()?.prints ?? []).flatMap((row) => {
      const printKey = yugiohPrintKey(row.setCode, row.number);
      return printKey && row.rarities
        ? [[printKey, row.rarities] as const]
        : [];
    }),
  );
  const shop = ygocardsIndexPath("fr");
  const french = existsSync(shop)
    ? frenchShopRarities(readJsonFile<DbscardsIndexEntry[]>(shop))
    : new Map<string, string[]>();
  return (printKey, lang, shown) => {
    const listed = (lang === "fr" && french.get(printKey)) || [];
    const others = listed.length ? listed : (english.get(printKey) ?? []);
    // Une seule rareté attestée ne contredit pas celle du catalogue.
    return others.length > 1 ? distinctRarities([shown, ...others]) : [];
  };
}
