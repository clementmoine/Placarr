/**
 * Quels fichiers officiels forment le masque d'une carte : l'illustration, puis
 * les calques du cadre, empilés comme dans le client. Calcul pur. Une carte dont
 * un morceau n'est pas publié est refusée, jamais complétée.
 */
import type { MtgoCard } from "./cardData";
import {
  artFileName,
  type CardBox,
  type FrameCatalogue,
  type LayerKind,
} from "./frameCatalogue";

/** Ce que Scryfall dit du cadre imprimé. */
export type FoilFacts = {
  /** Numéro de catalogue Magic Online. */
  id: number;
  frame: string;
  border: string;
  layout: string;
  effects: string[];
  type: string;
  cost: string;
  /** Lettres des couleurs, sans séparateur. */
  colors: string;
  power: boolean;
  stamp: string | null;
};

export type UnderprintFile = { path: string; hash: string };
export type UnderprintPlan = {
  art: UnderprintFile & { box: CardBox };
  layers: UnderprintFile[];
  /** Forme de la carte sans son bord : hors d'elle, rien ne brille. */
  border: UnderprintFile;
};
export type UnderprintRefusal = "premium" | "frame" | "art" | "layer";

/** Effet premium « foil traditionnel ». */
const TRADITIONAL_PREMIUM = 1;
/** Codes de style du client, par famille de cadre imprimé. */
const FRAME_FAMILIES = [
  {
    style: 3,
    border: "black",
    codes: [31, 37, 39, 42, 43, 46, 51, 52, 73, 80, 176, 243],
    effects: [] as string[],
  },
  {
    style: 4,
    border: "borderless",
    codes: [79, 106, 124, 180, 182, 212],
    effects: ["inverted"],
  },
];
/** Effets de cadre que les calques savent rendre. */
const KNOWN_EFFECTS = ["legendary", "enchantment", "snow", "miracle", "devoid"];
const GENERAL_ART = 1;
/** Illustration glissée sous tout le cadre des cartes incolores. */
const COLORLESS_ART = 4;

/** Valeur de chaque morceau de clé, relevée dans `frame.db`. */
const KEY_PARTS: Record<string, number> = {
  General: 2 ** 7,
  Ordinary: 2 ** 14,
  Legendary: 2 ** 15,
  Regular: 2 ** 17,
  Miracle: 2 ** 18,
  Nyx: 2 ** 19,
  Snow: 2 ** 20,
  Normal: 2 ** 21,
  Land: 2 ** 22,
  Artifact: 2 ** 23,
  Vehicle: 2 ** 24,
  Devoid: 2 ** 25,
  Generic: 2 ** 28,
  White: 2 ** 30,
  Blue: 2 ** 31,
  Black: 2 ** 32,
  Red: 2 ** 33,
  Green: 2 ** 34,
  Colorless: 2 ** 35,
  Gold: 2 ** 36,
  PT_NO_SCR: 2 ** 38,
  NO_PT_SCR: 2 ** 39,
  PT_SCR: 2 ** 38 + 2 ** 39,
  NO_PT_NO_SCR: 2 ** 40,
};
const HYBRID = 2 ** 29;
const COLOR_NAMES: Record<string, string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
};
/** Ordre des lettres dans les noms de fichiers. */
const PAIRS = "WU WB UB UR BR BG RG RW GW GU".split(" ");

const partValue = (part: string) => {
  const pair = /^(Gold|Hybrid)_(\w)(\w)$/.exec(part);
  if (!pair) return KEY_PARTS[part]!;
  const colors =
    KEY_PARTS[COLOR_NAMES[pair[2]!]!]! + KEY_PARTS[COLOR_NAMES[pair[3]!]!]!;
  return colors + (pair[1] === "Hybrid" ? HYBRID : 0);
};
const keyOf = (parts: readonly string[]) =>
  parts.reduce((sum, part) => sum + partValue(part), 0);
/** Clé d'un calque de masque : le premier bit le distingue du calque dessiné. */
export const frameAssetKey = (parts: readonly string[]) => keyOf(parts) + 1;

/** Couleur du cadre ; deux couleurs ont le leur, trois et plus sont dorées. */
function frameColor({ type, cost, colors, effects }: FoilFacts) {
  const pips = cost.match(/\{[^}]+\}/g) ?? [];
  const letters = [
    ...(effects.includes("devoid") ? cost.replace(/[^WUBRG]/g, "") : colors),
  ];
  const own = [...new Set(letters)];
  if (/\bLand\b/.test(type)) return { frame: "Generic", plate: "Generic" };
  if (own.length === 0) return { frame: "Colorless", plate: "Colorless" };
  if (own.length === 1) {
    const name = COLOR_NAMES[own[0]!]!;
    return { frame: name, plate: name };
  }
  const pair = PAIRS.find((p) => own.every((letter) => p.includes(letter)));
  if (own.length > 2 || !pair) return { frame: "Gold", plate: "Gold" };
  const colored = pips.filter((pip) => /[WUBRG]/.test(pip));
  const hybrid =
    colored.length > 0 && colored.every((pip) => /[WUBRG]\/[WUBRG]/.test(pip));
  return hybrid
    ? { frame: `Hybrid_${pair}`, plate: "Colorless" }
    : { frame: `Gold_${pair}`, plate: "Gold" };
}

function frameOverlay(effects: readonly string[]): string {
  if (effects.includes("enchantment")) return "Nyx";
  if (effects.includes("snow")) return "Snow";
  return effects.includes("miracle") ? "Miracle" : "Regular";
}

function frameTexture({ type, effects }: FoilFacts): string {
  if (/\bLand\b/.test(type)) return "Land";
  if (/\bVehicle\b/.test(type)) return "Vehicle";
  if (/\bArtifact\b/.test(type)) return "Artifact";
  return effects.includes("devoid") ? "Devoid" : "Normal";
}

export function planUnderprint(
  facts: FoilFacts,
  [art, code, premium]: MtgoCard,
  catalogue: FrameCatalogue,
): UnderprintPlan | { refused: UnderprintRefusal } {
  if (premium !== TRADITIONAL_PREMIUM) return { refused: "premium" };
  const family = FRAME_FAMILIES.find(
    ({ border, codes, effects }) =>
      border === facts.border &&
      codes.includes(code) &&
      facts.effects.every((effect) =>
        [...KNOWN_EFFECTS, ...effects].includes(effect),
      ),
  );
  const root = family && catalogue.roots.get(family.style);
  if (!root || facts.frame !== "2015" || facts.layout !== "normal") {
    return { refused: "frame" };
  }
  const { style } = family;

  const { frame: color, plate } = frameColor(facts);
  const found = [COLORLESS_ART, GENERAL_ART]
    .filter((type) => type === GENERAL_ART || color === "Colorless")
    .flatMap((type) =>
      catalogue.arts.filter((a) => a.style === style && a.type === type),
    )
    .map(({ file, box }) => ({ name: artFileName(art, file), box }))
    .find(({ name }) => catalogue.underprints.has(name));
  if (!found) return { refused: "art" };

  const layer = (
    kind: LayerKind,
    folder: string,
    parts: readonly string[],
    colors: readonly string[],
  ): UnderprintFile | null => {
    for (const last of new Set(colors)) {
      const names = [...parts, last];
      const key = kind === "border" ? keyOf(names) : frameAssetKey(names);
      const hash = catalogue.layers.get(kind, style, key);
      const top = kind === "border" ? "Frame_Textures" : "Frame_Textures_WUP";
      if (hash) {
        return {
          path: `${top}/${root}/${folder}/${names.join("/")}.png`,
          hash,
        };
      }
    }
    return null;
  };

  const crown = facts.effects.includes("legendary") ? "Legendary" : "Ordinary";
  const overlay = frameOverlay(facts.effects);
  const texture = frameTexture(facts);
  const stamped = Boolean(facts.stamp);
  const frame = layer(
    "frame",
    "Frame/Base",
    ["General", crown, overlay, texture],
    [color, "Generic"],
  );
  const border = layer(
    "border",
    "Border_Mask/Base",
    ["General", crown],
    [`${facts.power ? "PT" : "NO_PT"}_${stamped ? "SCR" : "NO_SCR"}`],
  );
  // Tous les cadres n'ont pas de calque pour le tampon : le client s'en passe.
  const bump = stamped
    ? layer("bump", "SCR_Bump/Base", [overlay, texture], [color, "Generic"])
    : null;
  const power = facts.power
    ? layer(
        "plate",
        "PT_Plate",
        [],
        [
          texture === "Vehicle" || texture === "Artifact" ? texture : plate,
        ].concat("Generic"),
      )
    : null;
  if (!frame || !border || (facts.power && !power)) {
    return { refused: "layer" };
  }

  return {
    art: {
      path: `Card_Art_WUP/${found.name}`,
      hash: catalogue.underprints.get(found.name)!,
      box: found.box,
    },
    layers: [frame, bump, power].filter((file) => file !== null),
    border,
  };
}
