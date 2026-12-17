/**
 * Matériaux Unity des cartes Fusion World, tels que le client les livre
 * (`data/<pack>/foil/cardMaterials.json`, écrit par l'extraction du pack).
 * Lecture seule : aucune valeur de rendu n'est écrite ici.
 */
import type { FoilTextureRole } from "@/core/render/foil/types";
import { loadFoilCardMaterials } from "@/lib/foilMetaLoad";

/**
 * Ce qu'un matériau lie à une propriété de texture :
 * - `role` : un calque de la carte, déjà rangé par l'extraction des faces ;
 * - `file` : une texture partagée du kit (`foil/textures/`) ;
 * - `card` : un fichier posé à côté de la face de la carte ;
 * - `null` : liée dans le client, mais pas extraite.
 */
export type CardTextureRef =
  { role: FoilTextureRole } | { file: string } | { card: string } | null;

/** Un matériau ; une propriété absente vaut le défaut du shader. */
export type CardMaterialRecord = {
  keywords: string[];
  floats: Record<string, number>;
  colors: Record<string, number[]>;
  textures: Record<string, CardTextureRef>;
};

export type CardMaterialEntry = {
  /** Rang dans `materials`. */
  material: number;
  /**
   * Le client livre une seconde version de la même carte, avec des couches
   * d'effets. Laquelle il affiche selon la vue n'est pas attesté.
   */
  effects?: number;
};

export type CardMaterialsFile = {
  version: number;
  /** Fichiers et objets du client qui portent les matériaux. */
  source: string;
  shader: string;
  materials: CardMaterialRecord[];
  /** `set/dossier` de la carte → son matériau. */
  cards: Record<string, CardMaterialEntry>;
  /** Matériaux types du client, sans carte, par nom. */
  library: Record<string, number>;
};

export const CARD_MATERIALS_VERSION = 1;

/** Matériau d'une carte ; `null` : non relevé. */
export function cardMaterialFor(
  face: string | null | undefined,
  opts?: { effects?: boolean },
): CardMaterialRecord | null {
  const file = loadFoilCardMaterials<CardMaterialsFile>();
  const entry = face ? file?.cards?.[face.trim().toLowerCase()] : undefined;
  if (!file || !entry) return null;
  const index = opts?.effects
    ? (entry.effects ?? entry.material)
    : entry.material;
  return file.materials[index] ?? null;
}

/** Matériau type du client, par son nom Unity. */
export function libraryMaterial(name: string): CardMaterialRecord | null {
  const file = loadFoilCardMaterials<CardMaterialsFile>();
  const index = file?.library?.[name];
  return index === undefined ? null : (file!.materials[index] ?? null);
}

/** Shader que ces matériaux visent, clé de `shaderProps.json`. */
export function cardMaterialShader(): string | null {
  return loadFoilCardMaterials<CardMaterialsFile>()?.shader ?? null;
}

/** Ce matériau dessine un foil, un holo ou des couches d'effets. */
export function isLit(record: CardMaterialRecord | null): boolean {
  if (!record) return false;
  return (
    (record.floats._FoilType ?? 0) > 0 ||
    (record.floats._HoloFoilEnabled ?? 0) > 0 ||
    !record.keywords.includes("EFFECTS_LAYER_COUNT_ZERO")
  );
}

/**
 * `dbsfw:st01-004-p1` → `st01/004-p1`.
 * `dbsfw:fs02-15-para-1an` → `fs02/15-para-1an` (le dossier garde ses tirets).
 */
export function dbsFwCatalogueFacePath(
  printKey: string | null | undefined,
): string | null {
  const match = /^dbsfw:([^-]+)-(.+)$/.exec(
    printKey?.trim().toLowerCase() ?? "",
  );
  return match ? `${match[1]}/${match[2]}` : null;
}
