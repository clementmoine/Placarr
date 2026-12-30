/**
 * Finitions imprimées que TCG Live ne livre pas : le shader du client le plus
 * proche, avec un motif de Placarr à la place du sien. Ce n'est pas un relevé
 * du client — le nom ne vient jamais d'un fragment extrait.
 */
import type { FoilTextureBinding } from "@/core/render/foil/types";
import type { HouseHoloShaderId } from "@/core/render/holoShadersHouse";
import type { MotifId } from "@/core/render/motifTile";

export type HouseFoil = {
  /** Fragment du client qui sert de base. */
  base: string;
  /** Motifs remplacés, par emplacement du shader. */
  textures: Readonly<Record<string, FoilTextureBinding>>;
  /** Force du masque en WebGL ; absent : le masque tel quel. */
  mask?: Pick<FoilTextureBinding, "dose" | "opaqueInk">;
  /** Rendu CSS, dans les rendus maison du moteur. */
  css: HouseHoloShaderId;
  /** Cartes d'exemple du catalogue de foils : absentes de TCG Live, donc nommées. */
  samples: readonly { imageUrl: string; maskUrl: string; label: string }[];
};

/** Meilleure face et masque d'une carte, par dossier : `fr/m26/002`. */
const sample = (card: string, label: string) => {
  const [lang, set, number] = card.split("/");
  return {
    imageUrl: `/assets/pokemon/prints/${set}-${number}-${lang}/face`,
    maskUrl: `/assets/pokemon/cards/${card}/mask.webp`,
    label,
  };
};

/** Éclats de confettis, écrits par la Sync à partir du motif rond du client. */
export const SQUARE_FLAKES_TEXTURE = "house_square_flakes.webp";
/** Motif du client dont ces éclats reprennent les couleurs. */
export const SQUARE_FLAKES_PALETTE = "T_Holofoil_Confetti_Dots.webp";

/** Arc-en-ciel sans motif, à fines lignes verticales ; écrit par la Sync. */
export const PLAIN_LINES_TEXTURE = "house_plain_lines.webp";

/** Le même sans lignes, et le dégradé de gris du miroir. */
export const SMOOTH_TEXTURE = "house_smooth.webp";
export const SILVER_TEXTURE = "house_silver.webp";
/** Arc-en-ciel serré : l'app n'en montre qu'une teinte à la fois sur la carte. */
export const RAINBOW_TEXTURE = "house_rainbow.webp";

const tiled = (file: string): FoilTextureBinding => ({
  file,
  srgb: true,
  wrap: "repeat",
  filter: "bilinear",
  mipmaps: false,
});

export const motifTexture = (id: MotifId) => `house_motif_${id}.webp`;

/**
 * Nos masques disent où le foil brille, en tout ou rien ; ceux du client disent
 * aussi combien. À pleine force, le shader remplace la carte au lieu de la
 * teinter. Médiane des plaques holo de TCG Live (829 cartes, 107 séries).
 */
const CLIENT_DOSE = 0.53;
/** Foil sous l'illustration. */
const OVER_ART: HouseFoil["mask"] = { dose: CLIENT_DOSE };
/** Foil sous le texte : l'encre noire l'arrête, comme sur la carte imprimée. */
const UNDER_TEXT: HouseFoil["mask"] = { dose: CLIENT_DOSE, opaqueInk: true };

/** Motif d'une reverse : le shader des confettis allume chaque forme à son tour. */
const motif = (
  id: MotifId,
  samples: HouseFoil["samples"],
  mask?: HouseFoil["mask"],
): HouseFoil => ({
  base: "Celebrations",
  textures: { _TexDots: tiled(motifTexture(id)) },
  ...(mask ? { mask } : {}),
  css: id,
  samples,
});

/** Masque de holo détouré par la Sync, quand le client n'en a pas. */
export const soldMask = (cardId: string) =>
  `sold/${cardId.toLowerCase()}/mask.webp`;

/** Sans mise en page : la carte a son propre masque de reverse. */
const reverse = (card: string, layout: string | null, label: string) => {
  const art = sample(card, `${label} · Reverse`);
  return {
    ...art,
    maskUrl: layout
      ? `/assets/pokemon/textures/reverse/${layout}/mask-ph.webp`
      : art.maskUrl.replace("mask.webp", "mask-ph.webp"),
  };
};

const HOUSE_FOILS: Readonly<Record<string, HouseFoil>> = {
  // Promos McDonald's : confettis en éclats anguleux sur le fond et le bord.
  SquareConfetti: {
    base: "Celebrations",
    textures: {
      _TexDots: tiled(SQUARE_FLAKES_TEXTURE),
    },
    css: "squareConfetti",
    // Une par année : la mise en page et les zones brillantes changent.
    samples: [
      sample("fr/m26/002", "Lugulabre · Promo McDonald's 2026 n°2"),
      sample("fr/2024sv/012", "Dracolosse · Promo McDonald's 2024 n°12"),
      sample("fr/2023sv/001", "Poussacha · Promo McDonald's 2023 n°1"),
      sample("fr/2022swsh/007", "Pikachu · Promo McDonald's 2022 n°7"),
      sample("fr/2021swsh/003", "Arcko · Promo McDonald's 2021 n°3"),
      sample("en/2019sm/010", "Alolan Meowth · Promo McDonald's 2019 n°10"),
      sample("en/2018sm/010", "Chansey · Promo McDonald's 2018 n°10"),
      sample("fr/2017sm/001", "Brindibou · Promo McDonald's 2017 n°1"),
      sample("fr/2016xy/012", "Évoli · Promo McDonald's 2016 n°12"),
      sample("fr/2015xy/011", "Zigzaton · Promo McDonald's 2015 n°11"),
      sample("fr/2014xy/011", "Passerouge · Promo McDonald's 2014 n°11"),
      sample("fr/2013bw/005", "Pikachu · Promo McDonald's 2013 n°5"),
      sample("fr/2012bw/006", "Emolga · Promo McDonald's 2012 n°6"),
      sample("fr/2011bw/002", "Maracachi · Promo McDonald's 2011 n°2"),
    ],
  },
  // Espèces Delta et cartes à reflet uni des séries EX : arc-en-ciel sans motif.
  Refractor: {
    base: "SwHolo",
    // Arc-en-ciel vertical, que la première texture ondule.
    textures: {
      _DirectionTexture: tiled(PLAIN_LINES_TEXTURE),
      _SpectrumTexture: tiled(RAINBOW_TEXTURE),
    },
    css: "refractor",
    samples: [
      sample("en/ex11/003", "Dragonite δ · Delta Species n°3"),
      sample("en/ex15/090", "Altaria ex δ · Dragon Frontiers n°90"),
      sample("en/ex13/105", "Grass Energy · Holon Phantoms n°105"),
      sample("en/dp7/sh1", "Drifloon · Stormfront SH1"),
      reverse("en/ecard1/040", "ecard-pokemon", "Charizard · Expedition n°40"),
      reverse("en/ex1/020", "ex-pokemon", "Sceptile · Ruby & Sapphire n°20"),
    ],
  },
  // Shining de Neo Destiny : le Pokémon seul, en miroir argenté sans couleur.
  Shining: {
    // `FlatSilver` assombrit l'image : sur un scan de miroir, il ne s'allume pas.
    base: "SwHolo",
    textures: {
      _DirectionTexture: tiled(SMOOTH_TEXTURE),
      _SpectrumTexture: tiled(SILVER_TEXTURE),
    },
    css: "mirror",
    samples: [
      sample("en/neo4/107", "Shining Charizard · Neo Destiny n°107"),
      sample("en/neo4/113", "Shining Tyranitar · Neo Destiny n°113"),
    ],
  },
  // Reverses à motif, une série chacune ou presque.
  Fireworks: motif(
    "bursts",
    [
      reverse("en/lc/078", "lc-pokemon", "Grimer · Legendary Collection n°78"),
      reverse("en/lc/086", "lc-pokemon", "Pikachu · Legendary Collection n°86"),
    ],
    UNDER_TEXT,
  ),
  EnergySymbols: motif("emblems", [
    reverse("en/ex5/031", null, "Claydol · Hidden Legends n°31"),
    reverse("en/ex5/047", null, "Sealeo · Hidden Legends n°47"),
  ]),
  EnergyCosmos: motif("emblemsMixed", [
    reverse("en/ex6/079", null, "Shellder · FireRed & LeafGreen n°79"),
    reverse("en/ex7/070", null, "Psyduck · Team Rocket Returns n°70"),
  ]),
  Pinwheel: motif(
    "pinwheels",
    [reverse("en/ex8/065", null, "Makuhita · Deoxys n°65")],
    OVER_ART,
  ),
  PokeBalls: motif("balls", [
    reverse("en/ex9/044", null, "Cacnea · Emerald n°44"),
    reverse("en/ex9/062", null, "Rhyhorn · Emerald n°62"),
  ]),
  PokeBallsDeep: motif("ballsDeep", [
    reverse("en/ex10/055", null, "Eevee · Unseen Forces n°55"),
    reverse("en/ex10/064", null, "Oddish · Unseen Forces n°64"),
  ]),
  // Vus sur des cartes que le catalogue n'a pas, ou pas sous leur propre numéro.
  BigGlitter: motif(
    "bigGlitter",
    [
      reverse(
        "en/ecard2/h21",
        "ecard-jumbo",
        "Scizor · Aquapolis H21, motif de la carte géante 7/12",
      ),
    ],
    UNDER_TEXT,
  ),
  Sequin: motif(
    "sequins",
    [
      {
        imageUrl: "/assets/pokemon/cards/en/sm3-5/028/art.webp",
        maskUrl: `/assets/pokemon/textures/${soldMask("sm3.5-28")}`,
        label: "Pikachu · Légendes Brillantes n° 28",
      },
      // Celle-ci a une holo chez le client : son image et son masque.
      {
        imageUrl: "/assets/pokemon/cards/en/smbsp/086/art.webp",
        maskUrl: "/assets/pokemon/cards/en/smbsp/086/mask.webp",
        label: "Pikachu · Promo General Mills SM86",
      },
    ],
    OVER_ART,
  ),
  AcidWash: motif(
    "acidWash",
    [
      sample(
        "en/ex16/103",
        "Énergie Plante · Power Keepers n°103, motif des énergies de Ligue 2006",
      ),
    ],
    OVER_ART,
  ),
  Disco: motif(
    "disco",
    [
      sample(
        "en/base1/004",
        "Charizard · Set de Base, motif des essais d'impression",
      ),
      sample(
        "en/base1/003",
        "Chansey · Set de Base, motif des essais d'impression",
      ),
    ],
    OVER_ART,
  ),
};

export function listHouseFoilNames(): string[] {
  return Object.keys(HOUSE_FOILS);
}

export function houseFoil(name: string): HouseFoil | null {
  return Object.hasOwn(HOUSE_FOILS, name) ? HOUSE_FOILS[name]! : null;
}
