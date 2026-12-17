/**
 * Défauts des propriétés d'un `Shader` Unity (`m_ParsedForm.m_PropInfo`) et
 * réglages d'import d'une `Texture2D` (`m_TextureSettings`), lus dans un bundle.
 *
 * Deux formes du même objet : l'arbre de types brut (`m_…`) quand le bundle le
 * porte, l'objet décodé par `unityfs-js` sinon.
 */

import {
  FOIL_SHADER_PROPS_VERSION,
  type FoilShaderDefaults,
  type FoilShaderPropsFile,
} from "@/core/render/foil/shaderDefaults";
import type { FoilFilter, FoilWrap } from "@/core/render/foil/types";

type Loose = Record<string, unknown>;

const loose = (value: unknown): Loose =>
  value && typeof value === "object" ? (value as Loose) : {};

/** `SerializedProperty.Type` d'Unity, en nombre (arbre) ou en mot (objet). */
const PROPERTY_KIND: Record<string, "color" | "float" | "texture"> = {
  0: "color",
  1: "color",
  2: "float",
  3: "float",
  4: "texture",
  5: "float",
  Color: "color",
  Vector: "color",
  Float: "float",
  Range: "float",
  Texture: "texture",
  Int: "float",
};

/** Précision d'un flottant 32 bits, sans la queue binaire du double. */
const single = (value: unknown): number => Number(Number(value).toPrecision(7));

function defaultVector(property: Loose): number[] {
  const raw = property.defaultValue;
  const values = Array.isArray(raw)
    ? raw
    : [0, 1, 2, 3].map((i) => property[`m_DefValue[${i}]`]);
  return [0, 1, 2, 3].map((i) => single(values[i] ?? 0));
}

/** Nom du shader et défauts de ses propriétés ; `null` si rien n'est lisible. */
export function readShaderDefaults(
  shader: unknown,
  file: string,
): { name: string; defaults: FoilShaderDefaults } | null {
  const object = loose(shader);
  const form = loose(object.m_ParsedForm ?? object.parsedForm);
  const info = loose(form.m_PropInfo ?? form.propInfo);
  const name = String(form.m_Name ?? form.name ?? "");
  const properties = info.m_Props ?? info.properties;
  if (!name || !Array.isArray(properties)) return null;

  const defaults: FoilShaderDefaults = {
    source: `${file}, Shader ${name}, m_ParsedForm.m_PropInfo`,
    textures: {},
    floats: {},
    colors: {},
  };
  for (const item of properties) {
    const property = loose(item);
    const key = String(property.m_Name ?? property.name ?? "");
    const kind = PROPERTY_KIND[String(property.m_Type ?? property.type)];
    if (!key || !kind) continue;
    if (kind === "texture") {
      const texture = loose(property.m_DefTexture ?? property.defaultTexture);
      const builtin = String(
        texture.m_DefaultName ?? texture.defaultName ?? "",
      );
      if (builtin) defaults.textures[key] = builtin;
    } else if (kind === "float") {
      defaults.floats[key] = defaultVector(property)[0]!;
    } else {
      defaults.colors[key] = defaultVector(property);
    }
  }
  return { name, defaults };
}

/**
 * Échantillonneurs inline d'un fragment Metal (`SamplerState_Linear_Clamp…`),
 * par texture lue. Une texture lue avec le sien n'y figure pas.
 */
export function readInlineSamplers(
  metal: string,
): NonNullable<FoilShaderDefaults["samplers"]> {
  const samplers: NonNullable<FoilShaderDefaults["samplers"]> = {};
  for (const [, texture, filter, wrap] of metal.matchAll(
    /(\w+)\.sample\(\s*\w*SamplerState_(Point|Linear|Trilinear)_(Repeat|Clamp|Mirror)/gi,
  )) {
    samplers[texture!] = {
      wrap: wrap!.toLowerCase() as FoilWrap,
      filter:
        filter!.toLowerCase() === "linear"
          ? "bilinear"
          : (filter!.toLowerCase() as FoilFilter),
    };
  }
  return Object.fromEntries(
    Object.entries(samplers).sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

/** `shaderProps.json` pour ces shaders, triés par nom. */
export function buildShaderPropsFile(
  shaders: Iterable<unknown>,
  file: string,
  wanted: (name: string) => boolean = () => true,
): FoilShaderPropsFile {
  const found: [string, FoilShaderDefaults][] = [];
  for (const shader of shaders) {
    const read = readShaderDefaults(shader, file);
    if (read && wanted(read.name)) found.push([read.name, read.defaults]);
  }
  return {
    version: FOIL_SHADER_PROPS_VERSION,
    shaders: Object.fromEntries(
      found.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  };
}

export type UnityTextureSettings = {
  wrap: FoilWrap;
  /** Seulement quand l'axe vertical diffère de l'horizontal. */
  wrapV?: FoilWrap;
  filter: FoilFilter;
  mipmaps: boolean;
  aniso: number;
};

/** Réglages d'une texture partagée, avec leur preuve. */
export type TextureFlags = {
  /** `m_ColorSpace = sRGB`. */
  srgb: boolean;
  /** Fichier et objet du client qui portent les réglages. */
  source: string;
} & Partial<UnityTextureSettings>;

const WRAPS: readonly FoilWrap[] = ["repeat", "clamp", "mirror", "mirrorOnce"];
const FILTERS: readonly FoilFilter[] = ["point", "bilinear", "trilinear"];

/**
 * Réglages d'import d'une texture ; `null` quand l'objet ne les porte pas (une
 * valeur par défaut ressemblerait à une valeur lue).
 */
export function readTextureSettings(
  texture: unknown,
): UnityTextureSettings | null {
  const object = loose(texture);
  const settings = loose(object.m_TextureSettings ?? object.textureSettings);
  const wrap = WRAPS[Number(settings.m_WrapU ?? settings.wrapMode)];
  const wrapV = WRAPS[Number(settings.m_WrapV ?? settings.wrapV)];
  const filter = FILTERS[Number(settings.m_FilterMode ?? settings.filterMode)];
  const aniso = Number(settings.m_Aniso ?? settings.anisotropicFiltering);
  const mips = Number(object.m_MipCount ?? object.mipCount);
  if (!wrap || !filter || !Number.isFinite(aniso) || !Number.isFinite(mips)) {
    return null;
  }
  return {
    wrap,
    ...(wrapV && wrapV !== wrap ? { wrapV } : {}),
    filter,
    mipmaps: mips > 1,
    aniso,
  };
}
