/**
 * Valeurs par défaut des propriétés d'un shader extrait (ADR-053).
 *
 * Un matériau Unity ne dit pas tout : une propriété qu'il n'écrit pas, ou une
 * texture qu'il laisse vide, prend le défaut que le shader déclare. L'extraction
 * du pack range ces défauts dans `data/<pack>/foil/shaderProps.json`, le pack les
 * attache à ses matériaux (`FoilMaterial.shaderDefaults`) et le renderer les
 * applique en dernier, après le bloc de propriétés et la fiche.
 */

import type {
  FoilFilter,
  FoilMaterial,
  FoilTextureRole,
  FoilWrap,
} from "./types";

export type FoilShaderDefaults = {
  /** Fichier et objet du client d'où viennent toutes les valeurs. */
  source: string;
  /** Par propriété : nom de la texture intégrée d'Unity (`white`, `black`…). */
  textures: Record<string, string>;
  floats: Record<string, number>;
  colors: Record<string, number[]>;
  /**
   * Échantillonneur que le fragment impose à une texture, à la place des
   * réglages de celle-ci. Absent : la texture garde les siens.
   */
  samplers?: Record<string, { wrap: FoilWrap; filter: FoilFilter }>;
  /** Cubemaps que le shader impose à tous ses matériaux, par échantillonneur. */
  cubemaps?: Record<string, FoilCubemap>;
};

export type FoilCubemap = {
  /** Fichier du kit, sous `textures/`. */
  file: string;
  srgb: boolean;
  source: string;
};

/** Forme de `shaderProps.json` : les défauts, par nom de shader du client. */
export type FoilShaderPropsFile = {
  version: number;
  shaders: Record<string, FoilShaderDefaults>;
};

export const FOIL_SHADER_PROPS_VERSION = 1;

export type BuiltinTexture = {
  rgba: [number, number, number, number];
  /** Valeur écrite en sRGB : un client en espace linéaire la décode. */
  srgb: boolean;
};

/**
 * Textures intégrées d'Unity, telles que sa documentation ShaderLab les donne
 * (« Material properties »). Ce sont des constantes du moteur Unity, pas d'un
 * client : aucun fichier extrait ne les porte.
 */
const BUILTIN_TEXTURES: Record<string, BuiltinTexture> = {
  white: { rgba: [255, 255, 255, 255], srgb: true },
  black: { rgba: [0, 0, 0, 255], srgb: true },
  gray: { rgba: [128, 128, 128, 255], srgb: true },
  linearGray: { rgba: [128, 128, 128, 255], srgb: false },
  bump: { rgba: [128, 128, 255, 128], srgb: false },
  red: { rgba: [255, 0, 0, 255], srgb: true },
};
BUILTIN_TEXTURES.grey = BUILTIN_TEXTURES.gray!;
BUILTIN_TEXTURES.linearGrey = BUILTIN_TEXTURES.linearGray!;

/** Texture par défaut d'un slot que rien ne remplit ; `null` : non attestée. */
export function defaultTexture(
  defaults: FoilShaderDefaults | null | undefined,
  slot: string,
): BuiltinTexture | null {
  const name = defaults?.textures[slot];
  return (name && BUILTIN_TEXTURES[name]) || null;
}

/** Rien n'atteste la couleur d'un slot vide : il ne dessine rien. */
export const UNATTESTED_TEXTURE: BuiltinTexture = {
  rgba: [0, 0, 0, 0],
  srgb: false,
};

/**
 * Calques de la face rangés par carte. Un fichier absent est un manque chez
 * nous, pas un slot vide du client : la face du dessous reste visible.
 */
const FACE_LAYERS: ReadonlySet<FoilTextureRole> = new Set([
  "front",
  "middle",
  "frame",
  "frameTop",
  "ink",
]);

/** Ce qu'un slot montre tant que rien ne le remplit. */
export function slotFallback(
  material: Pick<FoilMaterial, "textures" | "shaderDefaults">,
  slot: string,
): BuiltinTexture {
  const role = material.textures[slot]?.role;
  if (role && FACE_LAYERS.has(role)) return UNATTESTED_TEXTURE;
  return defaultTexture(material.shaderDefaults, slot) ?? UNATTESTED_TEXTURE;
}

function record(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

function keep<T>(
  raw: unknown,
  valid: (value: unknown) => value is T,
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record(raw)).filter((entry): entry is [string, T] =>
      valid(entry[1]),
    ),
  );
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value !== "";
const isVector = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length === 4 && value.every(isNumber);

/**
 * Les défauts d'un shader relus dans `shaderProps.json`. `null` quand le
 * fichier ou le shader manque, ou sans preuve : le moteur ne devine rien.
 */
export function parseShaderDefaults(
  raw: unknown,
  shader: string,
): FoilShaderDefaults | null {
  const entry = record(record(record(raw).shaders)[shader]);
  if (!isText(entry.source)) return null;
  const samplers = record(entry.samplers) as NonNullable<
    FoilShaderDefaults["samplers"]
  >;
  const cubemaps = record(entry.cubemaps) as NonNullable<
    FoilShaderDefaults["cubemaps"]
  >;
  return {
    source: entry.source,
    textures: keep(entry.textures, isText),
    floats: keep(entry.floats, isNumber),
    colors: keep(entry.colors, isVector),
    ...(Object.keys(samplers).length > 0 ? { samplers } : {}),
    ...(Object.keys(cubemaps).length > 0 ? { cubemaps } : {}),
  };
}
