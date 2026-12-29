/**
 * Ce qui brille, rareté par rareté et époque par époque, tel que Yugipedia le
 * décrit. L'adresse gardée est celle de la révision lue le 2026-12-27.
 *
 * Une zone que la page ne nomme pas n'est pas déclarée : la carte reste mate à
 * cet endroit. Les époques vont de la plus ancienne à la plus récente ; sans
 * date de série, la première s'applique, chaque époque suivante l'agrandit.
 */
import { textMatchKey } from "@/lib/text/fold";

export type FoilZone =
  /** Toute la carte, texte compris. */
  | "surface"
  | "name"
  | "art"
  | "artBorder"
  /** Icône d'attribut d'un monstre. */
  | "attribute"
  /** Icône d'une Magie ou d'un Piège, au même endroit. */
  | "spellIcon"
  /** Étoiles de niveau ou de rang. */
  | "levels"
  /** Boîte de texte, et son filet. */
  | "lore"
  | "loreBorder"
  | "cardBorder"
  /** Pendule : icônes d'échelle, et toute la boîte qui les porte. */
  | "scales"
  | "pendulumBox"
  | "linkArrows";

export type FoilZones = {
  lit: readonly FoilZone[];
  /** Reste mat au milieu de ce qui brille. */
  matte?: readonly FoilZone[];
  /** Ne brille pas sur un Pendule. */
  exceptPendulum?: readonly FoilZone[];
};

type FoilEra = FoilZones & {
  /** Sortie de la première série imprimée ainsi (AAAA-MM-JJ). */
  from?: string;
  /** Séries que la source met à part, quelle que soit leur date. */
  sets?: readonly string[];
};

export type RarityFoil = {
  id: string;
  /** Libellés du catalogue, anglais et français. */
  labels: readonly string[];
  source: string;
  /**
   * Vide : rien ne brille (`plain`), ou la source ne dit pas où
   * (`zone-unattested`).
   */
  eras: readonly FoilEra[];
  dark?: "plain" | "zone-unattested";
};

const page = (title: string, revision: number) =>
  `https://yugipedia.com/index.php?title=${title}&oldid=${revision}`;

/** *Battles of Legend: Light's Revenge*, première série au nouveau foil. */
const LIT_ICONS_FROM = "2017-07-06";
const RARITY_COLLECTION = ["ra01", "ra02", "ra03", "ra04", "ra05"];
const ULTIMATE = ["name", "art", "artBorder", "attribute", "levels"] as const;
const FACE_TEXT = ["lore", "pendulumBox"] as const;

export const RARITY_FOILS: readonly RarityFoil[] = [
  {
    id: "common",
    labels: ["Common", "Commune", "Short Print", "Super Short Print"],
    source: page("Rarity", 5959724),
    eras: [],
    dark: "plain",
  },
  {
    id: "rare",
    labels: [
      "Rare",
      "Rare Bleu",
      "Rare Vert",
      "Rare Rouge",
      "Rare Violet",
      "Rare Argent",
    ],
    source: page("Rare", 5780327),
    eras: [{ lit: ["name"] }],
  },
  {
    id: "super",
    labels: ["Super Rare"],
    source: page("Super_Rare", 5949655),
    eras: [
      { lit: ["art"] },
      { from: LIT_ICONS_FROM, lit: ["art", "attribute", "levels"] },
    ],
  },
  {
    id: "ultra",
    labels: [
      "Ultra Rare",
      "Ultra Rare Bleu",
      "Ultra Rare Vert",
      "Ultra Rare Rouge",
      "Ultra Rare Violet",
    ],
    source: page("Ultra_Rare", 5949656),
    eras: [
      { lit: ["name", "art"] },
      { from: LIT_ICONS_FROM, lit: ["name", "art", "attribute", "levels"] },
    ],
  },
  {
    // Une Ultra Rare, hiéroglyphes par-dessus ; toujours après 2017.
    id: "pharaoh",
    labels: ["Ultra Rare (Pharaoh's Rare)", "Pharaonique Rare"],
    source: page("Ultra_Rare_(Pharaoh%27s_Rare)", 5671272),
    eras: [{ lit: ["name", "art", "attribute", "levels"] }],
  },
  {
    id: "secret",
    labels: ["Secret Rare", "Secrète Rare"],
    source: page("Secret_Rare", 5975722),
    eras: [{ lit: ["name", "art"] }],
  },
  {
    id: "ultra-secret",
    labels: ["Ultra Secret Rare"],
    source: page("Ultra_Secret_Rare", 5404873),
    eras: [{ lit: ["name", "art"] }],
  },
  {
    id: "prismatic-secret",
    labels: ["Prismatic Secret Rare", "Prismatique"],
    source: page("Prismatic_Secret_Rare", 5861898),
    eras: [{ lit: ["name", "art"] }],
  },
  {
    // Avant 2006 et depuis 2014, le foil ne prend qu'une partie du décor : la
    // page ne dit pas laquelle, l'illustration entière en tient lieu.
    id: "ultimate",
    labels: ["Ultimate Rare"],
    source: page("Ultimate_Rare", 6063273),
    eras: [
      { lit: ULTIMATE },
      // Duelist Revolution.
      { from: "2010-08-17", lit: [...ULTIMATE, "loreBorder", "cardBorder"] },
      // Duelist Alliance.
      {
        from: "2014-08-14",
        lit: [...ULTIMATE, "spellIcon", "loreBorder", "cardBorder", "scales"],
        exceptPendulum: ["loreBorder"],
      },
      // OTS Tournament Pack 6.
      {
        from: "2017-12-01",
        lit: [...ULTIMATE, "spellIcon", "cardBorder", "scales"],
      },
      {
        // up01 et up02 : cadres d'illustration et boîtes de texte de nouveau
        // gravés, d'après https://www.yugioh-card.com/en/products/up01/ et
        // https://www.yugioh-card.com/en/products/up02/ (lus le 2026-12-29).
        sets: ["op30", "up01", "up02"],
        lit: [...ULTIMATE, "spellIcon", "loreBorder", "cardBorder", "scales"],
        exceptPendulum: ["loreBorder"],
      },
      // « Prismatic »-style : pellicule parallèle sur toute la carte.
      { sets: RARITY_COLLECTION, lit: ["surface"] },
    ],
  },
  {
    id: "ghost",
    labels: ["Ghost Rare"],
    source: page("Ghost_Rare", 5388958),
    eras: [{ lit: ["name", "art"] }],
  },
  {
    id: "ghost-gold",
    labels: ["Ghost/Gold Rare", "Ghost Gold Rare"],
    source: page("Ghost/Gold_Rare", 5388956),
    eras: [
      {
        lit: ["name", "art", "artBorder", "levels", "loreBorder", "cardBorder"],
      },
    ],
  },
  {
    id: "gold",
    labels: ["Gold Rare"],
    source: page("Gold_Rare", 5952413),
    eras: [
      { lit: ["name", "art", "artBorder", "loreBorder", "cardBorder"] },
      // Gold Series 3.
      {
        from: "2010-06-17",
        lit: ["name", "art", "artBorder", "levels", "loreBorder", "cardBorder"],
      },
    ],
  },
  {
    id: "gold-secret",
    labels: ["Gold Secret Rare", "Gold Secrète Rare"],
    source: page("Gold_Secret_Rare", 5952417),
    eras: [
      {
        lit: ["name", "art", "artBorder", "levels", "loreBorder", "cardBorder"],
      },
    ],
  },
  {
    id: "premium-gold",
    labels: ["Premium Gold Rare"],
    source: page("Premium_Gold_Rare", 6022596),
    eras: [{ lit: ["surface"] }],
  },
  {
    id: "platinum",
    labels: ["Platinum Rare"],
    source: page("Platinum_Rare", 5779983),
    eras: [
      { lit: ["surface"], matte: [...FACE_TEXT, "attribute", "spellIcon"] },
    ],
  },
  {
    id: "platinum-secret",
    labels: ["Platinum Secret Rare", "Secrète Platinum"],
    source: page("Platinum_Secret_Rare", 5874585),
    eras: [
      { lit: ["surface"], matte: FACE_TEXT },
      // Mega-Tins 2014.
      {
        sets: ["ct11", "mp14"],
        lit: ["surface"],
        matte: [...FACE_TEXT, "attribute", "spellIcon"],
      },
      // Première Rarity Collection : les filets et les icônes seulement.
      {
        sets: ["ra01"],
        lit: ["name", "artBorder", "loreBorder", "attribute", "spellIcon"],
      },
    ],
  },
  {
    // Les flèches Lien allumées brillent, les vides non : rien ne dit lesquelles
    // le sont sur une carte, toutes restent mates.
    id: "starlight",
    labels: ["Starlight Rare"],
    source: page("Starlight_Rare", 5969863),
    eras: [{ lit: ["surface"], matte: [...FACE_TEXT, "linkArrows"] }],
  },
  {
    id: "collector",
    labels: ["Collector's Rare"],
    source: page("Collector%27s_Rare", 5864276),
    eras: [{ lit: ["art", "attribute", "levels", "loreBorder", "cardBorder"] }],
  },
  {
    id: "quarter-century-secret",
    labels: ["Quarter Century Secret Rare", "Secrète Rare Quart de Siècle"],
    source: page("Quarter_Century_Secret_Rare", 5861899),
    eras: [{ lit: ["surface"] }],
  },
  {
    // Même foil que la 20th Secret Rare, elle-même jumelle de la Quart de Siècle.
    id: "10000-secret",
    labels: ["10000 Secret Rare", "Secrète 10000"],
    source: page("10000_Secret_Rare", 5404879),
    eras: [{ lit: ["surface"] }],
  },
  {
    id: "extra-secret",
    labels: ["Extra Secret Rare", "Extra Secret"],
    source: page("Extra_Secret_Rare", 5404868),
    eras: [{ lit: ["surface"], matte: ["lore"] }],
  },
  {
    id: "mosaic",
    labels: ["Mosaic Rare"],
    source: page("Mosaic_Rare", 5401393),
    eras: [{ lit: ["surface"] }],
  },
  {
    id: "starfoil",
    labels: ["Starfoil Rare", "Starfoil"],
    source: page("Starfoil_Rare", 5780402),
    eras: [{ lit: ["surface"] }],
  },
  {
    // Pellicule réfléchissante sur toute la face, quelle que soit la rareté.
    id: "parallel",
    labels: [
      "Normal Parallel Rare",
      "Super Parallel Rare",
      "Ultra Parallel Rare",
      "Parallèle Rare",
    ],
    source: page("Parallel_Rare", 5815304),
    eras: [{ lit: ["surface"] }],
  },
  {
    id: "duel-terminal",
    labels: [
      "Duel Terminal Normal Parallel Rare",
      "Duel Terminal Rare Parallel Rare",
      "Duel Terminal Normal Rare Parallel Rare",
      "Duel Terminal Super Parallel Rare",
      "Duel Terminal Ultra Parallel Rare",
      "Commune Duel Terminal",
      "Ultra Rare Duel Terminal",
    ],
    source: page("Rarity", 5959724),
    eras: [{ lit: ["surface"] }],
  },
  {
    // « Shattered-glass style image » : ni la zone, ni nos scans ne tranchent.
    id: "shatterfoil",
    labels: ["Shatterfoil Rare"],
    source: page("Shatterfoil_Rare", 5780400),
    eras: [],
    dark: "zone-unattested",
  },
  {
    // Illustration débordante : aucun cadre mesuré ne lui va.
    id: "grand-master",
    labels: ["Grand Master Rare"],
    source: page("Grand_Master_Rare", 5913458),
    eras: [],
    dark: "zone-unattested",
  },
];

const BY_LABEL = new Map(
  RARITY_FOILS.flatMap((foil) =>
    foil.labels.map((label) => [textMatchKey(label), foil] as const),
  ),
);

export function rarityFoil(label: string | null): RarityFoil | null {
  return (label && BY_LABEL.get(textMatchKey(label))) || null;
}

/** Zones d'une rareté dans une série, ou `null` si rien n'est à faire briller. */
export function rarityZones(
  label: string | null,
  setCode: string,
  date: string | null,
): FoilZones | null {
  const eras = rarityFoil(label)?.eras ?? [];
  const named = eras.find((era) => era.sets?.includes(setCode));
  if (named) return named;
  return (
    eras.findLast(
      (era) => !era.sets && (!era.from || (date !== null && date >= era.from)),
    ) ?? null
  );
}
