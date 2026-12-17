/**
 * Renderer de comparaison : les fragments extraits, alimentés par une scène
 * Unity déclarée (`UnityCardScene`) plutôt que par des réglages du moteur.
 *
 * Module isolé du spike « écarts clients Unity » : il importe l'existant sans
 * le modifier et ne sert que la page `/admin/foil-deltas`. Ce qu'il change par
 * rapport à `core/render/foil/webgl/renderer.ts` :
 *
 * - `vs_TEXCOORD0` porte les UV du mesh (rectangle déclaré), et les textures
 *   de carte retrouvent leur disposition carrée d'origine ;
 * - la carte pivote, la lumière et la caméra restent fixes ; les matrices
 *   objet ↔ monde sont celles de cette rotation ;
 * - le bloc de propriétés du client passe par-dessus la fiche du matériau ;
 * - les globaux posés par script reçoivent une valeur ;
 * - aucune réécriture de fragment propre à un échantillonneur ou à un finish.
 */

import {
  fetchFragmentSource,
  fetchImageBitmap,
} from "@/core/render/foil/cache";
import { foilTextureInternalFormat } from "@/core/render/foil/capabilities";
import { subscribeFoilFrame } from "@/core/render/foil/clock";
import type {
  FoilMaterial,
  FoilTextureBinding,
} from "@/core/render/foil/types";
import { compositeOptionalOverlay } from "@/core/render/foil/webgl/layerComposite";
import {
  alignFragmentVaryings,
  encodeLinearFoilOutput,
  foilCosTime,
  foilSinTime,
  restoreOpaqueFoilOutput,
  ROLE_TEXTURE_FALLBACK,
  UNBOUND_TEXTURE_FALLBACK,
} from "@/core/render/foil/webgl/renderer";
import type { WebglFoilSurfaces } from "@/core/render/foil/webgl/webglTypes";

import { squarePlacement } from "@/core/render/unity/cardCrop";
import {
  baseLevelUniform,
  declaredSamplers,
  finestCubeLevel,
  inlineUnboundSamplers,
  mipCountUniform,
} from "./faithfulFragment";
import {
  objectToWorldColumns,
  varyingPacking,
  worldToObjectColumns,
} from "@/core/render/foil/cardPose";
import {
  advanceGlobal,
  cameraPosition,
  cardBasisFromPointer,
  type UnityCardScene,
} from "./unityCardMath";

export type UnityCardRendererOptions = {
  scene: UnityCardScene;
  /**
   * Ce que le fragment lit sous le nom `_Time` : le vecteur intégré
   * `(t/20, t, 2t, 3t)`, ou les paramètres de temps `(t, sin t, cos t, 0)`.
   */
  timeUniform: "builtin" | "timeParameters";
  /** Correction de l'adaptation du fragment, déclarée par client. */
  patchFragment?: (source: string) => string;
  /**
   * Mélange du matériau : une cible opaque ignore l'alpha du fragment, un
   * mélange prémultiplié le garde (coins et liseré transparents).
   */
  output: "opaque" | "premultiplied";
  /**
   * Phase d'inclinaison que le client pose par script sur un vec2. Au repos
   * elle suit `amplitude × cos(t)`, la loi de la variante au repos du même
   * fragment ; sous le pointeur, le pointeur borné à la même amplitude.
   */
  tiltPhase?: { uniform: string; amplitudeFloat: string };
  /**
   * Couleurs que le client pose par script : uniforme → couleur de la carte
   * qui le remplit. Un uniforme que le fragment ne déclare pas est ignoré.
   */
  scriptedColors?: Readonly<
    Record<string, "hotFoilColor" | "secondHotFoilColor">
  >;
  /**
   * Couleur de la texture par défaut des propriétés du shader (0..255), pour
   * une texture de carte absente ou une propriété non liée.
   */
  unboundTexture?: readonly [number, number, number, number];
  /** Adresse d'un fragment retraduit du client, à la place du fichier extrait. */
  fragmentUrl?: (fragment: string) => string | null;
  /**
   * Textures en tableau du client : pour chaque tranche, la surface de la
   * carte qui la remplit (`null` : tranche vide).
   */
  arraySlices?: Readonly<
    Record<string, readonly (keyof WebglFoilSurfaces | null)[]>
  >;
  /**
   * Adresse des faces d'un cubemap du client, par échantillonneur, à partir
   * du niveau de mip le plus fin que le fragment lit.
   */
  cubemapUrl?: (sampler: string, fromLevel: number) => string | null;
  /**
   * Remplace par leur constante les textures que le matériau ne lie pas,
   * comme Unity : elles ne consomment plus d'unité de texture.
   */
  inlineUnbound?: boolean;
};

/** Ce que le renderer a constaté en préparant le matériau. */
export type UnityCardReport = {
  packing: "rows" | "vectors";
  /** Uniformes déclarés qui restent sans valeur après fiche, bloc et globaux. */
  unset: string[];
  /** Uniformes que le bloc de propriétés ou un global a fournis. */
  fromScene: string[];
  squareTextures: boolean;
  /** Textures non liées, remplacées par leur constante. */
  inlined: string[];
  /** Unités de texture consommées, et ce que le GPU en offre. */
  textureUnits: number;
  maxTextureUnits: number;
};

export type UnityCardRenderer = {
  ready: Promise<UnityCardReport>;
  /** Pointeur en ±1 au bord, y vers le haut. */
  setPointer(x: number, y: number, active?: boolean): void;
  destroy(): void;
};

const VERTEX_SRC = `#version 300 es
layout(location = 0) in vec2 position;
uniform vec4 u_UvRect;
uniform vec2 u_CardSize;
uniform vec3 u_T;
uniform vec3 u_B;
uniform vec3 u_N;
uniform float u_Vectors;
out highp vec4 vs_INTERP0;
out highp vec4 vs_INTERP2;
out highp vec2 vs_TEXCOORD0;
out highp vec4 vs_TEXCOORD1;
out highp vec4 vs_TEXCOORD2;
out highp vec4 vs_TEXCOORD3;
out highp vec4 vs_TEXCOORD4;
out highp vec3 vs_NORMAL0;
out highp vec3 vs_WORLD_NORMAL;
void main() {
  vec2 unit = position * 0.5 + 0.5;
  vec2 uv = u_UvRect.xy + unit * u_UvRect.zw;
  vec3 world = u_T * ((unit.x - 0.5) * u_CardSize.x)
    + u_B * ((unit.y - 0.5) * u_CardSize.y);
  vs_INTERP0 = vec4(uv, 0.0, 0.0);
  vs_INTERP2 = vec4(1.0);
  vs_TEXCOORD0 = uv;
  if (u_Vectors > 0.5) {
    vs_TEXCOORD1 = vec4(u_T, 1.0);
    vs_TEXCOORD2 = vec4(u_N, 0.0);
    vs_TEXCOORD3 = vec4(u_B, 0.0);
  } else {
    vs_TEXCOORD1 = vec4(u_T.x, u_B.x, u_N.x, world.x);
    vs_TEXCOORD2 = vec4(u_T.y, u_B.y, u_N.y, world.y);
    vs_TEXCOORD3 = vec4(u_T.z, u_B.z, u_N.z, world.z);
  }
  vs_TEXCOORD4 = vec4(world, 1.0);
  vs_NORMAL0 = vec3(0.0, 0.0, 1.0);
  vs_WORLD_NORMAL = u_N;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const ENGINE_UNIFORMS = new Set([
  "_Time",
  "_TimeParameters",
  "_SinTime",
  "_CosTime",
  "_WorldSpaceCameraPos",
  "hlslcc_mtx4x4unity_WorldToObject",
  "hlslcc_mtx4x4unity_ObjectToWorld",
]);

function compile(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("createShader failed");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader compile: ${log}`);
  }
  return shader;
}

function wrapMode(gl: WebGL2RenderingContext, wrap: string): number {
  if (wrap === "clamp") return gl.CLAMP_TO_EDGE;
  if (wrap === "mirror" || wrap === "mirrorOnce") return gl.MIRRORED_REPEAT;
  return gl.REPEAT;
}

/** Encodage sRGB de la sortie, y compris quand `out` n'a pas de `layout`. */
function encodeLinearOutput(source: string): string {
  const encoded = encodeLinearFoilOutput(source);
  if (encoded !== source) return encoded;
  const out = /^\s*out\s+(?:\w+\s+)?vec4\s+(\w+)\s*;/m.exec(source);
  if (!out || !source.includes("void main()")) return source;
  const target = out[1]!;
  return `${source.replace("void main()", "void foil_linear_main()")}
void main() {
  foil_linear_main();
  vec3 lin = max(${target}.xyz, vec3(0.0));
  ${target}.xyz = mix(
    lin * 12.92,
    1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), lin)
  );
}
`;
}

type SamplerKind = "2d" | "array" | "cube";

/** Niveaux d'une chaîne de mips complète pour une texture de cette taille. */
function fullMipLevels(width: number, height: number): number {
  return Math.floor(Math.log2(Math.max(width, height, 1))) + 1;
}

export function createUnityCardRenderer(
  canvas: HTMLCanvasElement,
  material: FoilMaterial,
  surfaces: WebglFoilSurfaces,
  assetBase: string,
  options: UnityCardRendererOptions,
): UnityCardRenderer {
  const context = canvas.getContext("webgl2", {
    premultipliedAlpha: true,
    alpha: true,
  });
  if (!context || context.isContextLost()) {
    throw new Error("WebGL2 indisponible");
  }
  const gl: WebGL2RenderingContext = context;
  const { scene } = options;
  const textureBase = `${assetBase}/textures/`;

  let destroyed = false;
  let program: WebGLProgram | null = null;
  let pointer: readonly [number, number] = [0, 0];
  let hovering = false;
  let lastSeconds: number | null = null;
  let unsubscribe: (() => void) | null = null;
  const globalValues = new Map<string, number>();
  const textures = new Map<
    string,
    {
      texture: WebGLTexture;
      target: number;
      levels?: number;
      baseLevel?: number;
      size?: readonly [number, number];
    }
  >();
  const mipCounts: { location: WebGLUniformLocation; slot: string }[] = [];
  const baseLevels: { location: WebGLUniformLocation; slot: string }[] = [];
  const texelSizes: { location: WebGLUniformLocation; slot: string }[] = [];
  /** Niveau le plus fin que le fragment lit dans chaque cubemap. */
  const cubeLevels = new Map<string, number>();
  const samplers: {
    location: WebGLUniformLocation;
    unit: number;
    slot: string;
    kind: SamplerKind;
  }[] = [];
  const dynamic: {
    time: WebGLUniformLocation | null;
    timeParameters: WebGLUniformLocation | null;
    sinTime: WebGLUniformLocation | null;
    cosTime: WebGLUniformLocation | null;
    worldToObject: WebGLUniformLocation | null;
    objectToWorld: WebGLUniformLocation | null;
    t: WebGLUniformLocation | null;
    b: WebGLUniformLocation | null;
    n: WebGLUniformLocation | null;
    globals: { location: WebGLUniformLocation; name: string }[];
    tiltPhase: WebGLUniformLocation | null;
  } = {
    time: null,
    timeParameters: null,
    sinTime: null,
    cosTime: null,
    worldToObject: null,
    objectToWorld: null,
    t: null,
    b: null,
    n: null,
    globals: [],
    tiltPhase: null,
  };

  function solid(
    rgba: readonly number[],
    kind: SamplerKind,
  ): { texture: WebGLTexture; target: number } {
    const texture = gl.createTexture()!;
    const target =
      kind === "array"
        ? gl.TEXTURE_2D_ARRAY
        : kind === "cube"
          ? gl.TEXTURE_CUBE_MAP
          : gl.TEXTURE_2D;
    gl.bindTexture(target, texture);
    const pixel = new Uint8Array(rgba);
    if (kind === "cube") {
      for (let face = 0; face < 6; face++) {
        gl.texImage2D(
          gl.TEXTURE_CUBE_MAP_POSITIVE_X + face,
          0,
          gl.RGBA,
          1,
          1,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixel,
        );
      }
    } else if (kind === "array") {
      gl.texImage3D(
        target,
        0,
        gl.RGBA8,
        1,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixel,
      );
    } else {
      gl.texImage2D(
        target,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixel,
      );
    }
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { texture, target };
  }

  function internalFormat(binding: FoilTextureBinding | undefined): number {
    return foilTextureInternalFormat({
      linearOutput: material.linearOutput,
      srgb: binding?.srgb,
    }) === "srgb8_alpha8"
      ? gl.SRGB8_ALPHA8
      : gl.RGBA8;
  }

  function samplerState(
    target: number,
    binding: FoilTextureBinding | undefined,
  ): void {
    const wrap = binding?.role ? "clamp" : (binding?.wrap ?? "repeat");
    const point = binding?.filter === "point";
    const mipmaps =
      target === gl.TEXTURE_2D && !binding?.role && Boolean(binding?.mipmaps);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrapMode(gl, wrap));
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrapMode(gl, wrap));
    gl.texParameteri(
      target,
      gl.TEXTURE_MAG_FILTER,
      point ? gl.NEAREST : gl.LINEAR,
    );
    gl.texParameteri(
      target,
      gl.TEXTURE_MIN_FILTER,
      !mipmaps
        ? point
          ? gl.NEAREST
          : gl.LINEAR
        : binding?.filter === "trilinear"
          ? gl.LINEAR_MIPMAP_LINEAR
          : gl.LINEAR_MIPMAP_NEAREST,
    );
    if (mipmaps) gl.generateMipmap(target);
  }

  /** Une texture de carte recadrée, reposée dans sa texture carrée. */
  function restoreSquare(image: ImageBitmap): TexImageSource {
    if (!scene.uvRect) return image;
    const placed = squarePlacement(scene.uvRect, image.width, image.height);
    const square = document.createElement("canvas");
    square.width = placed.size;
    square.height = placed.size;
    const ctx = square.getContext("2d");
    if (!ctx) return image;
    // Fond étiré : le filtrage au bord du rectangle ne tire pas du vide.
    ctx.drawImage(image, 0, 0, placed.size, placed.size);
    ctx.clearRect(placed.x, placed.y, placed.width, placed.height);
    ctx.drawImage(image, placed.x, placed.y, placed.width, placed.height);
    return square;
  }

  function roleUrl(binding: FoilTextureBinding): string | null {
    switch (binding.role) {
      case "art":
        return surfaces.artUrl;
      case "foilMask":
        return surfaces.foilMaskUrl ?? null;
      case "holoMask":
        return surfaces.holoMaskUrl ?? surfaces.foilMaskUrl ?? null;
      case "varnishMask":
        return surfaces.varnishMaskUrl ?? null;
      case "secondVarnishMask":
        return surfaces.secondVarnishMaskUrl ?? null;
      case "front":
        return surfaces.frontUrl ?? null;
      case "middle":
        return surfaces.middleUrl ?? null;
      case "frame":
        return surfaces.frameUrl ?? null;
      case "ink":
        return surfaces.inkUrl ?? null;
      default:
        return null;
    }
  }

  async function loadArray(
    layers: readonly FoilTextureBinding[],
    empty: "white" | "transparent",
  ): Promise<WebGLTexture | null> {
    const bitmaps: (ImageBitmap | null)[] = [];
    for (const layer of layers) {
      if (!layer.file) {
        bitmaps.push(null);
        continue;
      }
      const url = layer.file.startsWith("/")
        ? layer.file
        : textureBase + layer.file;
      bitmaps.push(await fetchImageBitmap(url).catch(() => null));
    }
    const first = bitmaps.find((bitmap) => bitmap !== null);
    if (!first || destroyed) return null;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texStorage3D(
      gl.TEXTURE_2D_ARRAY,
      1,
      internalFormat(layers[0]),
      first.width,
      first.height,
      bitmaps.length,
    );
    bitmaps.forEach((bitmap, index) => {
      const sized = document.createElement("canvas");
      sized.width = first.width;
      sized.height = first.height;
      const ctx = sized.getContext("2d");
      if (!ctx) return;
      if (bitmap) ctx.drawImage(bitmap, 0, 0, first.width, first.height);
      else if (empty === "white") {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, first.width, first.height);
      }
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        index,
        first.width,
        first.height,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        sized,
      );
    });
    samplerState(gl.TEXTURE_2D_ARRAY, layers[0]);
    return texture;
  }

  /** Surfaces qu'une tranche de tableau consomme : pas recollées ailleurs. */
  const sliced = new Set<keyof WebglFoilSurfaces>(
    Object.values(options.arraySlices ?? {})
      .flat()
      .filter((key): key is keyof WebglFoilSurfaces => key !== null),
  );

  /**
   * Cubemap livré en `taille, premier niveau, nombre de niveaux`, puis six
   * faces RGBA par niveau.
   */
  async function loadCube(
    url: string,
  ): Promise<{ texture: WebGLTexture; baseLevel: number } | null> {
    const response = await fetch(url);
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const header = new DataView(bytes.buffer);
    const size = header.getUint32(0, true);
    const baseLevel = header.getUint32(4, true);
    const levels = header.getUint32(8, true);
    if (destroyed) return null;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    let cursor = 12;
    for (let level = 0; level < levels; level++) {
      const edge = Math.max(1, size >> level);
      for (let face = 0; face < 6; face++) {
        const length = edge * edge * 4;
        if (cursor + length > bytes.length) return null;
        gl.texImage2D(
          gl.TEXTURE_CUBE_MAP_POSITIVE_X + face,
          level,
          material.linearOutput ? gl.SRGB8_ALPHA8 : gl.RGBA8,
          edge,
          edge,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          bytes.subarray(cursor, cursor + length),
        );
        cursor += length;
      }
    }
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAX_LEVEL, levels - 1);
    gl.texParameteri(
      gl.TEXTURE_CUBE_MAP,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, parameter, gl.CLAMP_TO_EDGE);
    }
    return { texture, baseLevel };
  }

  async function loadSlot(slot: string, kind: SamplerKind): Promise<void> {
    const binding = material.textures[slot];
    const fallback =
      options.unboundTexture ??
      (binding?.role && ROLE_TEXTURE_FALLBACK[binding.role]) ??
      UNBOUND_TEXTURE_FALLBACK;
    textures.set(
      slot,
      solid(kind === "2d" ? fallback : UNBOUND_TEXTURE_FALLBACK, kind),
    );

    if (kind === "cube") {
      const url = options.cubemapUrl?.(slot, cubeLevels.get(slot) ?? 0);
      const cube = url ? await loadCube(url).catch(() => null) : null;
      if (cube) {
        textures.set(slot, {
          texture: cube.texture,
          target: gl.TEXTURE_CUBE_MAP,
          baseLevel: cube.baseLevel,
        });
      }
      return;
    }

    const slices = options.arraySlices?.[slot];
    if (kind === "array" && slices) {
      const layers = slices.map((key): FoilTextureBinding => {
        const url = key ? surfaces[key] : null;
        return typeof url === "string"
          ? { file: url, srgb: binding?.srgb }
          : {};
      });
      const texture = await loadArray(layers, "transparent");
      if (texture && !destroyed) {
        textures.set(slot, { texture, target: gl.TEXTURE_2D_ARRAY });
      }
      return;
    }
    if (!binding) return;

    if (binding.arrayLayers?.length) {
      const texture = await loadArray(binding.arrayLayers, "white");
      if (texture && !destroyed) {
        textures.set(slot, { texture, target: gl.TEXTURE_2D_ARRAY });
      }
      return;
    }
    if (kind === "array") return;

    const url = binding.file
      ? binding.file.startsWith("/")
        ? binding.file
        : textureBase + binding.file
      : roleUrl(binding);
    if (!url) return;
    let image: ImageBitmap;
    try {
      image = await fetchImageBitmap(url);
    } catch {
      return;
    }
    if (binding.role === "ink") {
      const overlays: (keyof WebglFoilSurfaces)[] = [
        "frameTopUrl",
        "costRingUrl",
        "badgeUrl",
      ];
      for (const key of overlays) {
        if (sliced.has(key)) continue;
        const overlay = surfaces[key];
        image = await compositeOptionalOverlay(
          image,
          typeof overlay === "string" ? overlay : null,
          fetchImageBitmap,
        );
      }
    }
    if (destroyed) return;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      internalFormat(binding),
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      binding.role ? restoreSquare(image) : image,
    );
    samplerState(gl.TEXTURE_2D, binding);
    textures.set(slot, {
      texture,
      target: gl.TEXTURE_2D,
      levels:
        binding.mipmaps && !binding.role
          ? fullMipLevels(image.width, image.height)
          : 1,
      size: [image.width, image.height],
    });
  }

  function bindStatic(linked: WebGLProgram, report: UnityCardReport): void {
    const count = gl.getProgramParameter(linked, gl.ACTIVE_UNIFORMS) as number;
    const camera = cameraPosition(scene);
    const globalNames = new Set(scene.globals.map((driver) => driver.name));
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(linked, i);
      if (!info) continue;
      const location = gl.getUniformLocation(linked, info.name);
      if (!location) continue;
      const name = info.name.replace(/\[\d+\]$/, "");
      const mipPrefix = mipCountUniform("");
      if (name.startsWith(mipPrefix)) {
        mipCounts.push({ location, slot: name.slice(mipPrefix.length) });
        continue;
      }
      const basePrefix = baseLevelUniform("");
      if (name.startsWith(basePrefix)) {
        baseLevels.push({ location, slot: name.slice(basePrefix.length) });
        continue;
      }
      if (
        info.type === gl.SAMPLER_2D ||
        info.type === gl.SAMPLER_2D_ARRAY ||
        info.type === gl.SAMPLER_CUBE ||
        name.startsWith("u_")
      ) {
        continue;
      }
      if (options.tiltPhase?.uniform === name) continue;
      if (globalNames.has(name)) {
        dynamic.globals.push({ location, name });
        report.fromScene.push(name);
        continue;
      }
      if (name === "_Time") dynamic.time = location;
      else if (name === "_TimeParameters") dynamic.timeParameters = location;
      else if (name === "_SinTime") dynamic.sinTime = location;
      else if (name === "_CosTime") dynamic.cosTime = location;
      else if (name === "hlslcc_mtx4x4unity_WorldToObject") {
        dynamic.worldToObject = location;
      } else if (name === "hlslcc_mtx4x4unity_ObjectToWorld") {
        dynamic.objectToWorld = location;
      }
      // Intégrés d'Unity que tout pipeline fournit, quel que soit le matériau.
      if (info.type === gl.FLOAT_VEC4 && /_TexelSize$/.test(name)) {
        texelSizes.push({ location, slot: name.replace(/_TexelSize$/, "") });
        continue;
      }
      if (name === "_ScaledScreenParams") {
        const { width, height } = canvas;
        gl.uniform4f(location, width, height, 1 + 1 / width, 1 + 1 / height);
        continue;
      }
      if (name === "_GlobalMipBias") {
        // Biais de mip global nul : (biais, 2^biais).
        gl.uniform2f(location, 0, 1);
        continue;
      }
      if (name === "_ProjectionParams") {
        // Pas d'inversion verticale ; plans proche et lointain par défaut
        // d'une caméra Unity (0,3 et 1000).
        gl.uniform4f(location, 1, 0.3, 1000, 1 / 1000);
        continue;
      }
      if (name === "hlslcc_mtx4x4unity_MatrixV") {
        // Vue de la caméra au repos : droite, haut, et l'opposé de la visée.
        const { tangent: t, bitangent: b, normal: n } = scene.rest;
        gl.uniform4fv(location, [
          t[0],
          b[0],
          n[0],
          0,
          t[1],
          b[1],
          n[1],
          0,
          t[2],
          b[2],
          n[2],
          0,
          0,
          0,
          0,
          1,
        ]);
        continue;
      }
      if (name === "unity_OrthoParams") {
        // Caméra perspective : le quatrième terme vaut 0.
        gl.uniform4f(location, 0, 0, 0, 0);
        continue;
      }
      if (ENGINE_UNIFORMS.has(name)) {
        if (name === "_WorldSpaceCameraPos") {
          if (info.type === gl.FLOAT_VEC4) {
            gl.uniform4f(location, camera[0], camera[1], camera[2], 1);
          } else {
            gl.uniform3f(location, camera[0], camera[1], camera[2]);
          }
        }
        continue;
      }

      const scripted = options.scriptedColors?.[name];
      const scriptedColor = scripted ? surfaces[scripted] : null;
      if (scriptedColor) {
        report.fromScene.push(name);
        if (info.type === gl.FLOAT_VEC3) {
          gl.uniform3f(
            location,
            scriptedColor[0],
            scriptedColor[1],
            scriptedColor[2],
          );
        } else if (info.type === gl.FLOAT_VEC4) {
          gl.uniform4f(
            location,
            scriptedColor[0],
            scriptedColor[1],
            scriptedColor[2],
            scriptedColor[3] ?? 1,
          );
        }
        continue;
      }
      const blockFloat = scene.propertyBlock.floats[name];
      const blockVector = scene.propertyBlock.vectors[name];
      if (blockFloat !== undefined || blockVector !== undefined) {
        report.fromScene.push(name);
      }
      const float = blockFloat ?? material.floats[name];
      const vector = blockVector ?? material.colors[name];
      if (info.type === gl.FLOAT) {
        if (float !== undefined) gl.uniform1f(location, float);
        else report.unset.push(name);
      } else if (info.type === gl.FLOAT_VEC2) {
        if (vector) gl.uniform2f(location, vector[0]!, vector[1]!);
        else report.unset.push(name);
      } else if (info.type === gl.FLOAT_VEC3) {
        if (vector) gl.uniform3f(location, vector[0]!, vector[1]!, vector[2]!);
        else report.unset.push(name);
      } else if (info.type === gl.FLOAT_VEC4) {
        if (vector) {
          gl.uniform4f(
            location,
            vector[0]!,
            vector[1]!,
            vector[2]!,
            vector[3] ?? 0,
          );
        } else if (/_ST$/.test(name)) {
          // Tiling / offset absent de la fiche : identité, comme Unity.
          gl.uniform4f(location, 1, 1, 0, 0);
        } else {
          report.unset.push(name);
        }
      }
    }
  }

  function draw(seconds: number): void {
    if (destroyed || !program) return;
    const delta = lastSeconds === null ? 0 : seconds - lastSeconds;
    lastSeconds = seconds;
    for (const driver of scene.globals) {
      globalValues.set(
        driver.name,
        advanceGlobal(driver, globalValues.get(driver.name) ?? 0, delta),
      );
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);

    const basis = cardBasisFromPointer(
      scene.rest,
      scene.maxTiltDeg,
      pointer[0],
      pointer[1],
    );
    if (dynamic.t) gl.uniform3fv(dynamic.t, [...basis.tangent]);
    if (dynamic.b) gl.uniform3fv(dynamic.b, [...basis.bitangent]);
    if (dynamic.n) gl.uniform3fv(dynamic.n, [...basis.normal]);
    if (dynamic.worldToObject) {
      gl.uniform4fv(dynamic.worldToObject, worldToObjectColumns(basis).flat());
    }
    if (dynamic.objectToWorld) {
      gl.uniform4fv(dynamic.objectToWorld, objectToWorldColumns(basis).flat());
    }
    const timeParameters = [seconds, Math.sin(seconds), Math.cos(seconds), 0];
    if (dynamic.time) {
      if (options.timeUniform === "timeParameters") {
        gl.uniform4fv(dynamic.time, timeParameters);
      } else {
        gl.uniform4f(
          dynamic.time,
          seconds / 20,
          seconds,
          seconds * 2,
          seconds * 3,
        );
      }
    }
    if (dynamic.timeParameters) {
      gl.uniform4fv(dynamic.timeParameters, timeParameters);
    }
    if (dynamic.sinTime) gl.uniform4fv(dynamic.sinTime, foilSinTime(seconds));
    if (dynamic.cosTime) gl.uniform4fv(dynamic.cosTime, foilCosTime(seconds));
    if (dynamic.tiltPhase && options.tiltPhase) {
      const amplitude = material.floats[options.tiltPhase.amplitudeFloat] ?? 0;
      if (hovering) {
        gl.uniform2f(
          dynamic.tiltPhase,
          (pointer[0] * amplitude) / 2,
          (pointer[1] * amplitude) / 2,
        );
      } else {
        gl.uniform2f(dynamic.tiltPhase, amplitude * Math.cos(seconds), 0);
      }
    }
    for (const global of dynamic.globals) {
      gl.uniform1f(global.location, globalValues.get(global.name) ?? 0);
    }

    for (const sampler of samplers) {
      gl.uniform1i(sampler.location, sampler.unit);
      gl.activeTexture(gl.TEXTURE0 + sampler.unit);
      const entry = textures.get(sampler.slot);
      if (entry) gl.bindTexture(entry.target, entry.texture);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  const ready = (async (): Promise<UnityCardReport> => {
    const raw = await fetchFragmentSource(
      options.fragmentUrl?.(material.fragment) ??
        `${assetBase}/shaders/${material.fragment}`,
    );
    let patched = options.patchFragment ? options.patchFragment(raw) : raw;
    let inlined: string[] = [];
    if (options.inlineUnbound) {
      const bound = new Set<string>([
        ...Object.keys(material.textures),
        ...Object.keys(options.arraySlices ?? {}),
      ]);
      for (const [name, type] of declaredSamplers(patched)) {
        if (type !== "samplerCube") continue;
        const level = finestCubeLevel(patched, name);
        cubeLevels.set(name, level);
        if (options.cubemapUrl?.(name, level)) bound.add(name);
      }
      const result = inlineUnboundSamplers(patched, bound, [0, 0, 0, 0]);
      patched = result.source;
      inlined = result.inlined;
    }
    const aligned = alignFragmentVaryings(patched);
    const opaque =
      options.output === "opaque" ? restoreOpaqueFoilOutput(aligned) : aligned;
    const source = material.linearOutput ? encodeLinearOutput(opaque) : opaque;
    const report: UnityCardReport = {
      packing: varyingPacking(raw),
      unset: [],
      fromScene: [],
      squareTextures: Boolean(scene.uvRect),
      inlined,
      textureUnits: 0,
      maxTextureUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) as number,
    };
    if (destroyed) return report;

    const linked = gl.createProgram()!;
    gl.attachShader(linked, compile(gl, gl.VERTEX_SHADER, VERTEX_SRC));
    gl.attachShader(linked, compile(gl, gl.FRAGMENT_SHADER, source));
    gl.linkProgram(linked);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
      throw new Error(`link: ${gl.getProgramInfoLog(linked)}`);
    }
    program = linked;
    gl.useProgram(linked);

    const rect = scene.uvRect ?? { u0: 0, v0: 0, u1: 1, v1: 1 };
    gl.uniform4f(
      gl.getUniformLocation(linked, "u_UvRect"),
      rect.u0,
      rect.v0,
      rect.u1 - rect.u0,
      rect.v1 - rect.v0,
    );
    gl.uniform2f(gl.getUniformLocation(linked, "u_CardSize"), scene.aspect, 1);
    gl.uniform1f(
      gl.getUniformLocation(linked, "u_Vectors"),
      report.packing === "vectors" ? 1 : 0,
    );
    dynamic.t = gl.getUniformLocation(linked, "u_T");
    dynamic.tiltPhase = options.tiltPhase
      ? gl.getUniformLocation(linked, options.tiltPhase.uniform)
      : null;
    dynamic.b = gl.getUniformLocation(linked, "u_B");
    dynamic.n = gl.getUniformLocation(linked, "u_N");
    bindStatic(linked, report);

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const count = gl.getProgramParameter(linked, gl.ACTIVE_UNIFORMS) as number;
    const entries: { name: string; kind: SamplerKind }[] = [];
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(linked, i);
      if (!info) continue;
      if (info.type === gl.SAMPLER_2D) {
        entries.push({ name: info.name, kind: "2d" });
      } else if (info.type === gl.SAMPLER_2D_ARRAY) {
        entries.push({ name: info.name, kind: "array" });
      } else if (info.type === gl.SAMPLER_CUBE) {
        entries.push({ name: info.name, kind: "cube" });
      }
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    entries.forEach((entry, unit) => {
      const location = gl.getUniformLocation(linked, entry.name);
      if (location) {
        samplers.push({ location, unit, slot: entry.name, kind: entry.kind });
      }
    });
    report.textureUnits = samplers.length;
    await Promise.all(
      samplers.map((sampler) => loadSlot(sampler.slot, sampler.kind)),
    );
    if (destroyed) return report;
    gl.useProgram(linked);
    for (const entry of mipCounts) {
      gl.uniform1f(entry.location, textures.get(entry.slot)?.levels ?? 1);
    }
    for (const entry of texelSizes) {
      const [width, height] = textures.get(entry.slot)?.size ?? [1, 1];
      gl.uniform4f(entry.location, 1 / width, 1 / height, width, height);
    }
    for (const entry of baseLevels) {
      gl.uniform1f(entry.location, textures.get(entry.slot)?.baseLevel ?? 0);
    }
    unsubscribe = subscribeFoilFrame(draw);
    return report;
  })();

  return {
    ready,
    setPointer(x: number, y: number, active = true) {
      pointer = [x, y];
      hovering = active;
    },
    destroy() {
      destroyed = true;
      unsubscribe?.();
      unsubscribe = null;
      for (const entry of textures.values()) gl.deleteTexture(entry.texture);
      textures.clear();
      if (program) gl.deleteProgram(program);
      program = null;
    },
  };
}
