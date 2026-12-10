/**
 * Modèles 3D des consoles nues (ADR-048, support `console`) : un GLB par
 * plateforme dans `public/models/consoles/`, crédité dans ATTRIBUTION.md, et
 * sa vue fixe (miniature d'étagère) dans `thumbnails/`, rendue depuis le
 * même modèle par `scripts/render-console-thumbnails.gd`.
 *
 * Clé = clé de plateforme de l'app ; valeur = nom du fichier, sans
 * extension. Une plateforme à plusieurs modèles (PS2 slim / fat, GBA / SP,
 * Mega Drive 1 / 2) déclare ici celui montré par défaut ; les autres
 * attendent un choix de variante.
 */
export const CONSOLE_MODELS: Readonly<Record<string, string>> = {
  dreamcast: "dreamcast",
  ds: "ds",
  gamecube: "gamecube",
  gb: "gb",
  gba: "gba",
  gbc: "gbc",
  mastersystem: "mastersystem",
  megadrive: "megadrive",
  n64: "n64",
  nes: "nes",
  ps1: "ps1",
  ps2: "ps2-slim",
  psp: "psp",
  psvita: "psvita",
  snes: "snes",
  switch: "switch",
  wii: "wii",
  xbox: "xbox",
  xbox360: "xbox360",
};

const ROOT = "/models/consoles";

export type ConsoleModel = {
  platformKey: string;
  /** Le GLB servi, à charger par le rendu WebGL. */
  model: string;
  /** Vue fixe du même modèle : miniature et repli sans WebGL. */
  thumbnail: string;
};

/** Le modèle par défaut de la plateforme, ou `null` sans modèle. */
export function consoleModel(
  platformKey: string | null | undefined,
): ConsoleModel | null {
  const file = platformKey ? CONSOLE_MODELS[platformKey] : undefined;
  if (!platformKey || !file) return null;
  return {
    platformKey,
    model: `${ROOT}/${file}.glb`,
    thumbnail: `${ROOT}/thumbnails/${file}.webp`,
  };
}
