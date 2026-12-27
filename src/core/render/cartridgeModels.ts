/**
 * Modèles 3D des cartouches, par plateforme (fichiers et crédits sous
 * `public/models/cartridges/`). Chaque modèle déclare seulement où son
 * étiquette se trouve dans son atlas et dans quel sens est son haut ; le
 * repère, la rotation et le miroir sont lus dans la géométrie (`labelFrame`).
 *
 * L'étiquette d'origine du modèle (un vrai jeu ou un gabarit) est recouverte
 * par celle de l'objet à l'affichage ; `blank` efface les autres
 * illustrations d'origine (étiquette de tranche) pour ne rien laisser voir
 * d'un autre jeu.
 */
import type { LabelCrop } from "./cartridgeLabelCrop";
import type { AtlasDirection } from "./labelFrame";

export type LabelShape = "rect" | "notched" | "round";

export type CartridgeModelSpec = {
  /** Fichier sous `/models/cartridges/`. */
  file: string;
  /** Révision à inclure dans l’URL quand le GLB change sous le même nom. */
  revision?: string;
  /** Matériau qui porte l'étiquette ; sinon le premier matériau texturé. */
  labelMaterial?: string;
  /** Fenêtre de l'autocollant dans l'atlas du matériau (fractions). */
  label: LabelCrop;
  /** Sens du haut de l'étiquette dans l'atlas. */
  labelTop: AtlasDirection;
  /**
   * Forme de l'autocollant : rectangle (défaut), coin bas-gauche coupé
   * (cartes DS / 3DS) ou rond (étiquette d'un UMD).
   */
  labelShape?: LabelShape;
  /** Matériaux « unlit » du modèle éclairés (sinon un aplat sans relief). */
  shade?: boolean;
  /** Teinte de la coque sous l'autocollant et des zones effacées. */
  fill: string;
  /** Illustrations d'origine à effacer dans l'atlas. */
  blank?: LabelCrop[];
  /** Matériaux masqués (effets décoratifs du modèle d'origine). */
  hide?: string[];
  /** Couleurs de matériaux remplacées (coque d'une autre teinte). */
  tints?: Record<string, string>;
  /**
   * Le modèle range l'en-tête et l'illustration à deux profondeurs : un seul
   * autocollant est reposé à plat sur la coque et l'insert est masqué.
   */
  flattenInsert?: { shell: string; insert: string };
  /**
   * Étiquette de tranche (le dessus de la cartouche, côté du haut de
   * l'étiquette) : une source la publie comme une photo du dessus, recadrée
   * sur l'étiquette. `width` / `depth` : plus grande part du dessus qu'elle
   * couvre (fractions de sa largeur et de son épaisseur) ; `photoFrame` :
   * cadre type de l'étiquette dans une telle photo, quand les pixels ne le
   * donnent pas. Sans plus, elle est centrée et se lit depuis l'avant ;
   * `center` : son centre vu de l'avant (part de la largeur depuis la gauche,
   * de l'épaisseur depuis l'avant) ; `readFrom: "back"` : haut du texte vers
   * la face avant.
   */
  endLabel?: {
    width: number;
    depth: number;
    photoFrame: LabelCrop;
    center?: { x: number; depth: number };
    readFrom?: "front" | "back";
  };
};

/**
 * Taille de l'étiquette de tranche sur le dessus (mêmes unités que `top`) :
 * le plus grand rectangle au rapport de l'image qui tient dans la part
 * déclarée, pour ne jamais déformer ni rogner le scan.
 */
export function cartridgeEndLabelSize(
  top: { width: number; depth: number },
  area: NonNullable<CartridgeModelSpec["endLabel"]>,
  imageAspect: number,
): { width: number; height: number } {
  const maxWidth = top.width * area.width;
  const maxHeight = top.depth * area.depth;
  if (!(imageAspect > 0)) return { width: maxWidth, height: maxHeight };
  const width = Math.min(maxWidth, maxHeight * imageAspect);
  return { width, height: width / imageAspect };
}

const FULL: LabelCrop = { left: 0, top: 0, width: 1, height: 1 };

const DS: CartridgeModelSpec = {
  file: "ds.glb",
  labelMaterial: "Material.001",
  label: { left: 0.126, top: 0.076, width: 0.744, height: 0.784 },
  labelTop: "up",
  labelShape: "notched",
  fill: "#29292b",
  flattenInsert: { shell: "Material", insert: "presetNdsiCartridgeFront4" },
};

const SWITCH: CartridgeModelSpec = {
  file: "switch.glb",
  labelMaterial: "texture",
  label: FULL,
  labelTop: "up",
  fill: "#141414",
};

const MODELS: Record<string, CartridgeModelSpec> = {
  ds: DS,
  "3ds": {
    file: "3ds.glb",
    label: { left: 0.549, top: 0.043, width: 0.393, height: 0.42 },
    labelTop: "up",
    labelShape: "notched",
    fill: "#dbdad6",
  },
  switch: SWITCH,
  // Mêmes dimensions, coque rouge.
  switch2: { ...SWITCH, tints: { "Material.001": "#b3121b" } },
  gb: {
    file: "gb.glb",
    label: { left: 0.5117, top: 0.1709, width: 0.334, height: 0.3164 },
    labelTop: "down",
    fill: "#696969",
  },
  gbc: {
    file: "gbc.glb",
    labelMaterial: "label",
    label: FULL,
    labelTop: "up",
    fill: "#e9e9e6",
    // Coque translucide sans les paillettes du modèle.
    hide: ["glitter"],
  },
  gba: {
    file: "gba.glb",
    label: { left: 0.1074, top: 0.409, width: 0.417, height: 0.215 },
    labelTop: "down",
    fill: "#2e2e2e",
  },
  nes: {
    file: "nes.glb",
    // Le renfoncement de la face : l'impression de l'atlas d'origine déborde.
    label: { left: 0.695, top: 0.539, width: 0.264, height: 0.443 },
    labelTop: "down",
    fill: "#808080",
    // Étiquettes du jeu d'origine : face, puis tranche et son pourtour clair.
    blank: [
      { left: 0.666, top: 0.5088, width: 0.3066, height: 0.4756 },
      { left: 0.262, top: 0.565, width: 0.23, height: 0.093 },
    ],
    // Haut de l'autocollant replié sur le dessus, au-dessus de la face avant.
    // Photo du dessus : cartouche vue de l'arrière, face avant en haut.
    endLabel: {
      width: 0.449,
      depth: 0.7,
      photoFrame: { left: 0.129, top: 0.04, width: 0.467, height: 0.4 },
      center: { x: 0.635, depth: 0.4 },
      readFrom: "back",
    },
  },
  famicom: {
    file: "famicom.glb",
    labelMaterial: "Label",
    label: FULL,
    labelTop: "up",
    fill: "#dbb033",
  },
  // Coque PAL / Super Famicom (arrondie), la plus courante en Europe.
  snes: {
    file: "snes-pal.glb",
    label: { left: 0.004, top: 0.076, width: 0.484, height: 0.162 },
    labelTop: "up",
    fill: "#2b2b2b",
  },
  "snes-us": {
    file: "snes-us.glb",
    labelMaterial: "Label",
    label: FULL,
    labelTop: "up",
    fill: "#8c8a93",
  },
  n64: {
    file: "n64.glb",
    label: { left: 0.2568, top: 0.5273, width: 0.3047, height: 0.3555 },
    labelTop: "down",
    fill: "#a2a1a1",
  },
  megadrive: {
    file: "md.glb",
    label: { left: 0.125, top: 0.6182, width: 0.498, height: 0.3477 },
    labelTop: "down",
    fill: "#1a1a1a",
  },
  mastersystem: {
    file: "sms.glb",
    labelMaterial: "label",
    label: FULL,
    labelTop: "up",
    fill: "#202020",
  },
  gamegear: {
    file: "gg.glb",
    labelMaterial: "label",
    label: FULL,
    labelTop: "up",
    fill: "#f2f2f0",
  },
  // Étiquette sur un maillage à part, sans texture (l'atlas est créé) ; l'UV
  // de la face avant est en miroir, le repère le lit dans la géométrie.
  atari2600: {
    file: "atari2600.glb",
    labelMaterial: "CartLabelBlank",
    label: { left: 0.709, top: 0.762, width: 0.173, height: 0.237 },
    labelTop: "up",
    fill: "#161616",
    // L'autocollant du dessus couvre ~85 % de sa largeur ; sur une photo du
    // dessus (≈ 4:1), la coque noire le borde à gauche, à droite et en bas.
    endLabel: {
      width: 0.86,
      depth: 0.84,
      photoFrame: { left: 0.075, top: 0.02, width: 0.85, height: 0.83 },
    },
  },
  // UMD : disque optique dans sa coque, étiquette ronde sur l'avant.
  psp: {
    file: "umd.glb",
    labelMaterial: "Material.005",
    label: { left: 0.023, top: 0.01, width: 0.467, height: 0.48 },
    labelTop: "down",
    labelShape: "round",
    fill: "#d8d8d6",
    shade: true,
  },
  psvita: {
    file: "psvita.glb",
    revision: "2",
    labelMaterial: "Label",
    label: FULL,
    labelTop: "up",
    fill: "#242427",
  },
  // Coque AES (la MVS, d'arcade, a une autre forme).
  neogeo: {
    file: "neogeo.glb",
    revision: "5",
    labelMaterial: "Label",
    label: FULL,
    labelTop: "up",
    fill: "#29292b",
  },
};

/** Modèle 3D de la plateforme, ou `null` (repli dessiné). */
export function cartridgeModelSpec(
  platformKey?: string | null,
): CartridgeModelSpec | null {
  return MODELS[platformKey ?? ""] ?? null;
}
