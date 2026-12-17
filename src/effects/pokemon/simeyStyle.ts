/**
 * Quel style CSS de Simey porte une carte.
 *
 * Il range ses styles par rareté, sous le vocabulaire de pokemontcg.io ; TCG
 * Live nomme la sienne par un code. La seule chose écrite ici est la
 * correspondance entre les deux. Les styles, leurs couches et leurs raretés
 * viennent de `foil/simey.json`, écrit par le Sync.
 */

import type { FoilSheetStyle } from "@/core/render/foil/types";
import { readDataJsonSync } from "@/lib/foilMetaLoad";

import { lookupByBundle } from "./liveCardsLookups";

export type SimeySheetTree = Pick<
  FoilSheetStyle,
  "href" | "scope" | "maskMode" | "engraving"
> & {
  layers: string[];
  rarities: string[];
  /** Démonstration de l'auteur, pour comparer côte à côte. */
  demo: string;
};

/** Forme de `foil/simey.json`. */
export type SimeySheetFile = {
  version: number;
  trees: Record<string, SimeySheetTree>;
};

export const SIMEY_SHEETS_KEY = "pokemon/foil/simey.json";

/** Feuille de l'ère Écarlate et Violet, et celle d'avant. */
const MODERN_TREE = "poke-151";
const CLASSIC_TREE = "poke-holo";
const MODERN_SET = /^(?:sv|me|rsv|zsv)/;

/** Même rareté, deux noms. */
const SAME: Readonly<Record<string, string>> = {
  DoubleRare: "double rare",
  "2R": "double rare",
  "2R-C": "double rare",
  DoubleRareC: "double rare",
  DoubleRareM: "double rare",
  UltraRare: "ultra rare",
  UltraRareC: "ultra rare",
  UltraRareM: "ultra rare",
  IllustrationRare: "illustration rare",
  SpecialIllustrationRare: "special illustration rare",
  HyperRare: "hyper rare",
  Rare: "rare holo",
  R: "rare holo",
  RareHolo: "rare holo",
  RareHoloV: "rare holo v",
  RareHoloVMAX: "rare holo vmax",
  RareHoloVSTAR: "rare holo vstar",
  RareUltra: "rare ultra",
  RareRainbow: "rare rainbow",
  RareSecret: "rare secret",
  RadiantRare: "radiant rare",
  RareAmazing: "amazing rare",
  // Crown Zenith : pokemontcg.io les range avec la Galerie des Dresseurs.
  GalarianGalleryHoloRare: "trainer gallery rare holo",
  Shiny: "rare shiny",
  ShinyV: "rare shiny v",
  ShinyVMAX: "rare shiny vmax",
  PokeBallCommon: "pokeball holo",
  PokeBallUncommon: "pokeball holo",
  PokeBallRare: "pokeball holo",
  MasterBallCommon: "masterball holo",
  MasterBallUncommon: "masterball holo",
  MasterBallRare: "masterball holo",
};

/**
 * Raretés que Simey n'a pas : la plus proche, par la place qu'elle tient dans
 * sa série. C'est un choix, signalé comme tel (`nearest`).
 */
const NEAREST: Readonly<Record<string, string>> = {
  // Les gros Pokémon de leur époque, avant les V.
  RareHoloEX: "rare holo v",
  RareHoloGX: "rare holo v",
  PromoVUNION: "rare holo v",
  Prism: "rare holo v",
  // Illustrations avec personnage : la Galerie des Dresseurs les prolonge.
  CharacterRare: "trainer gallery rare holo",
  CharacterRareHoloV: "rare holo v",
  CharacterRareUltra: "rare ultra",
  GalarianGalleryUltraRare: "rare ultra",
  CharacterRareSecret: "rare secret",
  GalarianGallerySecretRare: "rare secret",
  // Dorées.
  BreakRare: "rare secret",
  RareSecretBasicEnergy: "rare secret",
  HyperRareBasicEnergy: "hyper rare",
  MegaHyperRare: "hyper rare",
  // Chromatiques.
  ShiningRare: "rare shiny",
  ShinyGX: "rare shiny v",
  ShinyUltraRare: "ultra rare",
  // Pleine carte gravée.
  Ace: "ultra rare",
  RareUltraBasicEnergy: "rare ultra",
  MegaAttackRare: "special illustration rare",
  BlackWhiteRare: "special illustration rare",
  FuturisticRare: "special illustration rare",
  RGBRare: "special illustration rare",
  // Brillantes sans être rares : decks, boosters spéciaux, promos.
  Common: "rare holo",
  C: "rare holo",
  Uncommon: "rare holo",
  U: "rare holo",
  H: "rare holo",
  P: "rare holo",
  CommonBasicEnergy: "rare holo",
  PKR: "rare holo",
  ClassicCollection: "rare holo",
};

/** Le style de la brillance ordinaire, quand la rareté n'en dit pas plus. */
const PLAIN_HOLO = "rare holo";

export type SimeyCard = {
  /** Code de rareté TCG Live. */
  rarityCode: string | null | undefined;
  /** Variante TCG Live : `std`, `ph` (reverse), `sph`… */
  variant: string | null | undefined;
  /** Effet TCG Live (`Cosmos`…) : le seul que Simey range à part. */
  effect: string | null | undefined;
  /** Série TCG Live (`sv3-5`). */
  liveSet: string | null | undefined;
  /** Famille de la carte, quand le catalogue la donne. */
  category?: string | null;
};

/** La rareté de Simey pour cette carte, et si elle est seulement la plus proche. */
export function simeyRarity(card: SimeyCard): {
  rarity: string;
  nearest: boolean;
} {
  const code = card.rarityCode ?? "";
  if (/^(?:Poke|Master)Ball/.test(code)) {
    return { rarity: SAME[code]!, nearest: false };
  }
  if (card.variant === "ph") return { rarity: "reverse holo", nearest: false };
  if (card.variant && /ph$/.test(card.variant)) {
    return { rarity: "reverse holo", nearest: true };
  }
  if (card.effect === "Cosmos") {
    return { rarity: "rare holo cosmos", nearest: false };
  }
  const same = SAME[code];
  if (same) return { rarity: same, nearest: false };
  return { rarity: NEAREST[code] ?? PLAIN_HOLO, nearest: true };
}

export function loadSimeySheets(): SimeySheetFile | null {
  return readDataJsonSync<SimeySheetFile | null>(SIMEY_SHEETS_KEY, null);
}

/** `null` : feuilles pas encore copiées par le Sync, ou rareté inconnue. */
export function simeyStyle(
  card: SimeyCard,
  sheets: SimeySheetFile | null = loadSimeySheets(),
): FoilSheetStyle | null {
  if (!sheets) return null;
  const { rarity, nearest } = simeyRarity(card);
  const modern = MODERN_SET.test(card.liveSet ?? "");
  const order = modern
    ? [MODERN_TREE, CLASSIC_TREE]
    : [CLASSIC_TREE, MODERN_TREE];
  const tree = order
    .map((id) => sheets.trees[id])
    .find((entry) => entry?.rarities.includes(rarity));
  if (!tree) return null;
  const trainer = /^(?:trainer|dresseur)/i.test(card.category ?? "");
  return {
    href: tree.href,
    scope: tree.scope,
    layers: tree.layers,
    maskMode: tree.maskMode,
    engraving: tree.engraving,
    attributes: {
      "data-rarity": rarity,
      "data-supertype": trainer ? "trainer" : "pokémon",
      "data-subtypes": trainer ? "supporter" : "basic",
    },
    nearest,
  };
}

/** Le style d'une carte désignée par son bundle TCG Live (`sv3-5_fr_006`). */
export function simeyStyleForBundle(card: {
  bundleId: string;
  variant: string | null | undefined;
  effect: string | null | undefined;
  category?: string | null;
}): FoilSheetStyle | null {
  const row = lookupByBundle(card.bundleId, {
    variant: card.variant ?? undefined,
  });
  return simeyStyle({
    rarityCode: row?.rarityCode,
    variant: row?.variant ?? card.variant,
    effect: card.effect,
    liveSet: row?.liveSet ?? card.bundleId,
    category: card.category,
  });
}

/** Démonstration de l'auteur, ouverte sur cette carte. */
export function simeyDemoUrl(
  style: FoilSheetStyle,
  cardName: string | null | undefined,
  sheets: SimeySheetFile | null = loadSimeySheets(),
): string | null {
  const tree = Object.values(sheets?.trees ?? {}).find(
    (entry) => entry.scope === style.scope,
  );
  if (!tree || !cardName) return null;
  return `${tree.demo}/?${new URLSearchParams({ poke: cardName })}`;
}

/** Codes connus, pour les contrôles. */
export const SIMEY_RARITY_CODES: ReadonlySet<string> = new Set([
  ...Object.keys(SAME),
  ...Object.keys(NEAREST),
]);

/** Styles d'une feuille qu'aucune carte n'appelle. */
export function unusedSimeyRarities(sheets: SimeySheetFile): string[] {
  const used = new Set<string>([
    ...Object.values(SAME),
    ...Object.values(NEAREST),
    "reverse holo",
    "rare holo cosmos",
  ]);
  const all = Object.values(sheets.trees).flatMap((tree) => tree.rarities);
  return [...new Set(all)].filter((rarity) => !used.has(rarity)).sort();
}
