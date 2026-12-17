/**
 * Ce que le playroom montre du client Fusion World : une carte réelle par rendu
 * du shader. Aucune valeur de matériau ici, elles viennent du client
 * (`cardMaterials.ts`).
 */

const ASSET = "/assets/dragonball/fw";

export type DbsFwClientRender = {
  id: string;
  label: string;
  /** Carte sous `cards/en/` (par exemple `st01/004-p1`). */
  face: string;
  /** Montre la version à couches d'effets de cette carte. */
  effects?: boolean;
  /** Matériau type du client posé sur cette carte, au lieu du sien. */
  library?: string;
};

/** Absolute `/assets/…/art.client.webp` for a playroom face path. */
export function dbsFwPlayroomFaceUrl(face: string): string {
  return dbsFwFaceFileUrl(face, "art.client.webp");
}

/** Absolute `/assets/…/<face>/<file>` beside a print. */
export function dbsFwFaceFileUrl(face: string, file: string): string {
  return `${ASSET}/cards/en/${face}/${file}`;
}

export const DBS_FW_CLIENT_RENDERS: readonly DbsFwClientRender[] = [
  { id: "card", label: "Carte", face: "fs09/03" },
  { id: "foil-holo", label: "Foil et holo", face: "st01/004-p1" },
  { id: "para", label: "Holo seul", face: "e/111-p1" },
  { id: "foil-1", label: "Foil type 1", face: "fb02/086-para-1anv" },
  { id: "foil-3", label: "Foil type 3", face: "fs02/15-para-1an" },
  {
    id: "superpara",
    label: "Super parallèle, effets",
    face: "fb01/139-superpara",
    effects: true,
  },
  {
    id: "effects-four",
    label: "Quatre couches d'effets",
    face: "fb11/088-p1",
    effects: true,
  },
  {
    id: "effects-uv-rainbow",
    label: "Cinq couches d'effets",
    face: "fb02/036",
    effects: true,
  },
  { id: "pakipaki", label: "Pakipaki", face: "fb04/129-superpara" },
  {
    id: "card-hologram",
    label: "Hologramme de championnat",
    face: "fb01/015-para-re",
  },
  {
    id: "tabac-holo",
    label: "Tabac holo (matériau type)",
    face: "st01/020",
    library: "Card Tabac_holo",
  },
  {
    id: "energy-holo",
    label: "Energy holo (matériau type)",
    face: "e/106-p1",
    library: "Card Variant Energy_holo",
  },
];
