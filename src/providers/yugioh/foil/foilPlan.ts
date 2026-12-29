/** Quel masque pour quel tirage : décision pure, sans lire d'image. */
import { type CardFrame, frameOf, type Stars } from "./cardFrames";
import {
  type FoilZone,
  type FoilZones,
  rarityFoil,
  rarityZones,
} from "./rarityZones";

export type FoilCard = {
  passcode: string;
  /** Sorte YGOPRODeck : `effect`, `xyz_pendulum`, `link`… */
  kind: string | null;
  /** Niveau, rang ou classification Lien. */
  level: number | null;
};
export type FoilPrint = {
  rarity: string | null;
  setCode: string;
  /** Sortie de la série (AAAA-MM-JJ). */
  date: string | null;
  /** Fichier de la face montrée. */
  art: string;
  card: FoilCard | null;
};
export type FoilPlan = {
  frame: CardFrame;
  zones: FoilZones;
  stars: Stars | null;
  /** Masque de la mise en page ; `null` : seul le nom brille. */
  file: string | null;
  /** Le même, avec le nom de cette carte. */
  named: string | null;
};
/** Pourquoi une carte reste mate. */
export type FoilSkip =
  | "plain"
  | "zone-unattested"
  | "rarity-unknown"
  | "card-unknown"
  | "frame-unknown"
  | "name-only";

/** Images remontées par YGOPRODeck dans le gabarit actuel. */
export const TEMPLATE_ART = "art.ygoprodeck.webp";
/** Au-delà, les étoiles se resserrent : aucune mesure. */
const MAX_STARS = 12;

function starsOf({ kind, level }: FoilCard): Stars | null {
  const kinds = kind?.split("_") ?? [];
  if (["link", "spell", "trap"].some((k) => kinds.includes(k))) return null;
  if (!level || level < 1 || level > MAX_STARS) return null;
  return { count: level, ...(kinds.includes("xyz") ? { fromLeft: true } : {}) };
}

export function foilPlan(print: FoilPrint): FoilPlan | FoilSkip {
  const { rarity, setCode, date, art, card } = print;
  const foil = rarityFoil(rarity);
  if (!foil) return "rarity-unknown";
  const declared = rarityZones(rarity, setCode, date);
  if (!declared) return foil.dark ?? "zone-unattested";

  // Tout brille : ni le cadre ni la carte n'y changent rien.
  if (declared.lit.includes("surface") && !declared.matte?.length) {
    return {
      frame: "standard",
      zones: declared,
      stars: null,
      file: "surface.webp",
      named: null,
    };
  }
  if (!card?.kind) return "card-unknown";
  const template = art === TEMPLATE_ART;
  const frame = frameOf({ kind: card.kind, date, template });
  if (!frame) return "frame-unknown";

  const stars = starsOf(card);
  const isSpell = card.kind === "spell" || card.kind === "trap";
  const absent = new Set<FoilZone>([
    isSpell ? "attribute" : "spellIcon",
    ...(stars ? [] : (["levels"] as const)),
    ...(frame === "pendulum"
      ? (declared.exceptPendulum ?? [])
      : (["scales", "pendulumBox"] as const)),
    ...(frame === "link" ? [] : (["linkArrows"] as const)),
  ]);
  const present = (zones: readonly FoilZone[] = []) =>
    zones.filter((zone) => zone !== "name" && !absent.has(zone)).sort();
  const zones = { lit: present(declared.lit), matte: present(declared.matte) };
  const hasName = declared.lit.includes("name") && template;
  if (!zones.lit.length && !hasName) return "name-only";

  const stem = [
    frame,
    zones.lit.join("_") || "name",
    ...(zones.matte.length ? [`sauf-${zones.matte.join("_")}`] : []),
    ...(stars && zones.lit.includes("levels")
      ? [`${stars.fromLeft ? "r" : "l"}${stars.count}`]
      : []),
  ].join("-");
  return {
    frame,
    zones,
    stars,
    file: zones.lit.length ? `${stem}.webp` : null,
    named: hasName ? `names/${card.passcode}-${stem}.webp` : null,
  };
}
