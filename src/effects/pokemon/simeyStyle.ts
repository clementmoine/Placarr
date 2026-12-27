/**
 * Quel style CSS de Simey porte une carte.
 *
 * Il range ses styles par rareté, sous le vocabulaire de pokemontcg.io ; TCG
 * Live nomme la sienne par un code. La seule chose écrite ici est la
 * correspondance entre les deux. Les styles, leurs couches et leurs raretés
 * viennent de `foil/simey.json`, écrit par le Sync.
 */

import {
  FOIL_ACCENT_LAYER,
  type FoilAccent,
  type FoilAccentLook,
  type FoilSheetStyle,
} from "@/core/render/foil/types";
import { readDataJsonSync } from "@/lib/foilMetaLoad";

import accentFit from "./accentFit.json";
import { houseFoil } from "./houseFoils";
import { lookupByBundle } from "./liveCardsLookups";
import { sharedMotifStems } from "./materials";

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

/** Couche de Simey qui porte le dessin de la brillance. */
const SHINE_LAYER = "card__shine";
const REVERSE_HOLO = "reverse holo";

/**
 * Effets dont TCG Live dessine le motif dans une image. Le champ est celui du
 * matériau ; les répétitions, écrites dans le code compilé, sont relevées dans
 * le shader (`vs_TEXCOORD0.xy * vec2(…)` avant la lecture de l'image).
 */
export const LIVE_MOTIFS: Readonly<
  Record<string, { field: string; repeat: readonly [number, number] }>
> = {
  CrackedIce: { field: "_StarsTexture", repeat: [1.3, 1.3] },
  Galaxy: { field: "_StarsTexture", repeat: [1.5, 1.5] },
  Tinsel: { field: "_TinselBars", repeat: [1.5, 8] },
  ClassicFoil: { field: "_Tex_Starry", repeat: [2.5, 2.5] },
  PikachuFoil: { field: "_TexDots", repeat: [6, 6] },
};

/**
 * Effets en rayons. L'angle est la rotation écrite dans le shader (`dot` avec
 * 0.687 et 0.726) ; la largeur, celle d'une des quatre bandes de sa carte de
 * directions, lue à demi-échelle, rapportée au double de la carte.
 */
const LIVE_BEAMS: Readonly<Record<string, { angle: string; width: string }>> = {
  SunBeam: { angle: "46.6deg", width: "25%" },
};

const textureUrl = (stem: string) => `/assets/pokemon/textures/${stem}.webp`;

/**
 * Réglages relevés par `scripts/measureFoilAccent.ts`, qui compare notre CSS au
 * shader du client. Un couple absent n'a pas d'ajout : pas mesuré, ou l'ajout
 * ne rapproche pas assez du client.
 */
const MEASURED: Readonly<Record<string, FoilAccentLook>> = accentFit.looks;

export const accentKey = (effect: string, rarity: string) =>
  `${effect} | ${rarity}`;

/**
 * Images TCG Live d'un effet, ajoutées au style de Simey : son arc-en-ciel,
 * découpé par son motif là où Simey n'a qu'un dessin générique.
 */
function liveAccent(
  effect: string,
  rarity: string,
  look: FoilAccentLook | undefined = MEASURED[accentKey(effect, rarity)],
): FoilAccent | null {
  if (!look) return null;
  const textures = sharedMotifStems(effect);
  const spectrum = Object.entries(textures).find(
    ([field]) => /spectrum/i.test(field) && !field.startsWith("_CC"),
  )?.[1];
  if (!spectrum) return null;
  const accent: FoilAccent = { spectrum: textureUrl(spectrum), look };
  const generic = rarity === REVERSE_HOLO || rarity === PLAIN_HOLO;
  const live = generic ? LIVE_MOTIFS[effect] : undefined;
  const motif = live && textures[live.field];
  if (motif) {
    const size = live.repeat.map((n) => `${+(100 / n).toFixed(2)}%`).join(" ");
    accent.motif = { url: textureUrl(motif), size };
  } else if (LIVE_BEAMS[effect]) accent.beams = LIVE_BEAMS[effect];
  return accent;
}

/** Avec un motif officiel, le dessin générique s'efface ; sinon il le porte. */
function layersWith(
  layers: readonly string[],
  accent: FoilAccent | null,
): string[] {
  if (!accent) return [...layers];
  return layers.flatMap((layer) => {
    if (layer !== SHINE_LAYER) return [layer];
    return accent.motif ? [FOIL_ACCENT_LAYER] : [layer, FOIL_ACCENT_LAYER];
  });
}

/**
 * Variantes TCG Live dont le motif est imprimé sur la carte, quelle que soit sa
 * rareté. Toutes les cartes du relevé de laminés le confirment (160 et 144).
 */
const VARIANT_RARITY: Readonly<Record<string, string>> = {
  sph: "pokeball holo",
  mph: "masterball holo",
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
  /** La carte a sa propre gravure. */
  engraved?: boolean;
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
  // Le motif imprimé passe avant la rareté : une commune peut être Master Ball.
  // Gravé, c'est la gravure qui porte le motif : le style reverse la lit, alors
  // que les petites Balls de Simey sont celles de la série 151.
  const ball = VARIANT_RARITY[card.variant ?? ""];
  if (ball) {
    return { rarity: card.engraved ? REVERSE_HOLO : ball, nearest: false };
  }
  if (card.variant === "ph") return { rarity: REVERSE_HOLO, nearest: false };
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
  /** Pour le banc de mesure : réglage imposé à la place du relevé. */
  look?: FoilAccentLook,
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
  const accent = liveAccent(card.effect ?? "", rarity, look);
  return {
    href: tree.href,
    scope: tree.scope,
    layers: layersWith(tree.layers, accent),
    ...(accent ? { accent } : {}),
    ...(rarity === REVERSE_HOLO ? { aroundArt: true } : {}),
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
export function simeyStyleForBundle(
  card: {
    bundleId: string;
    variant: string | null | undefined;
    effect: string | null | undefined;
    category?: string | null;
    /** Plaque blanche liée : elle nomme la vraie variante (`…_wp_mph_…`). */
    maskTex?: string | null;
    /** Gravure de cette variante ; vide : elle n'en a pas. */
    etchTex?: string | null;
  },
  look?: FoilAccentLook,
): FoilSheetStyle | null {
  const plate = /_wp_([sm]ph)_/i.exec(card.maskTex ?? "")?.[1]?.toLowerCase();
  const variant = plate ?? card.variant ?? undefined;
  const row = lookupByBundle(card.bundleId, { variant });
  const style = simeyStyle(
    {
      rarityCode: row?.rarityCode,
      variant: row?.variant ?? variant,
      effect: card.effect,
      liveSet: row?.liveSet ?? card.bundleId,
      engraved: Boolean(card.etchTex),
      category: card.category,
    },
    undefined,
    look,
  );
  if (!style || card.etchTex === undefined || card.etchTex) return style;
  return { ...style, engraving: "none" };
}

/**
 * Le style d'une holo absente de TCG Live, dont on connaît le motif. Ces cartes
 * ne brillent que d'une façon, sans gravure : le motif suffit.
 */
export function simeyStyleForPattern(card: {
  effect: string;
  setId: string;
  category?: string | null;
  /** `ph` pour une reverse. */
  variant?: "std" | "ph";
}): FoilSheetStyle | null {
  // Un foil maison a son propre rendu CSS.
  if (houseFoil(card.effect)) return null;
  const style = simeyStyle({
    rarityCode: "RareHolo",
    variant: card.variant ?? "std",
    effect: card.effect,
    liveSet: card.setId,
    category: card.category,
  });
  return style && { ...style, engraving: "none" };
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
