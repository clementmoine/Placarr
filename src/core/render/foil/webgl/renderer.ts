import {
  fetchArrayBuffer,
  fetchFragmentSource,
  fetchImageBitmap,
} from "@/core/render/foil/cache";
import { neutralCubeTexture, uploadCubeTexture } from "./cubeTexture";
import { compositeOptionalOverlay } from "./layerComposite";
import { dosedMaskBitmap } from "./maskDose";
import {
  astcFormatConstant,
  compressedLevelSize,
  foilForceRasterOverride,
  foilFragmentNeedsLinearEncode,
  foilTextureInternalFormat,
  getFoilCapabilities,
  preferAstcTextureUpload,
  preferS3tcTextureUpload,
  s3tcFormatConstant,
} from "@/core/render/foil/capabilities";
import { squarePlacement } from "@/core/render/unity/cardCrop";
import { cardFrame, varyingPacking } from "../cardPose";
import {
  deviceRotationBucket,
  isSettled,
  smoothDamp,
  tiltPhase,
  type Damped,
  type FoilGravity,
} from "../clientMotion";
import { foilClockSeconds, subscribeFoilFrame } from "../clock";
import { FOIL_MAX_TILT_DEG } from "../leanPolicy";
import {
  cardViewpoint,
  deviceRotationLawOf,
  foilTimeAt,
  meshFace,
  meshUvTransform,
  propertyBlockValue,
  restPose,
  tiltPhaseLawOf,
  timeGlobals,
  type FoilTimeLaw,
} from "../scene";
import {
  slotFallback,
  UNATTESTED_TEXTURE,
  type BuiltinTexture,
} from "../shaderDefaults";
import { baseLevelUniform } from "@/lib/unity/cubeLevels";

import type {
  FoilAstcBinding,
  FoilFilter,
  FoilMaterial,
  FoilS3tcBinding,
  FoilTextureBinding,
  FoilWrap,
} from "@/core/render/foil/types";

import type {
  WebglFoilRenderer,
  WebglFoilScrollMode,
  WebglFoilSurfaces,
} from "./webglTypes";

export type { WebglFoilRenderer, WebglFoilSurfaces } from "./webglTypes";

/**
 * The mobile app's own foil shaders, run in the browser.
 *
 * Fragment programs under `${assetBase}/shaders/` are extracted from the app's
 * GLES3 build — the exact GLSL dialect WebGL2 speaks. This file supplies what
 * the engine supplied around them: a quad, the material's recorded uniforms,
 * and the two scroll drivers (`_SCROLLMODE_TIME` at rest, `_SCROLLMODE_TILT`
 * under the pointer / gyroscope).
 *
 * Everything here is name-driven off the program's own reflection
 * (`getActiveUniform`): the renderer knows no shader by name and carries no
 * per-effect logic.
 */

/**
 * Quad plein écran → UV, plus les varyings d'une carte Unity posée et
 * inclinée. Les fragments à UV seuls lisent `vs_INTERP*` ; les autres suivent
 * l'une des conventions de `varyingPacking`. `GRAPH_VARYINGS` choisit celle du
 * Shader Graph, qui donne d'autres types aux mêmes noms.
 *
 * La base monde de la carte (`u_CardTangent`, `u_CardBitangent`,
 * `u_CardNormal`) arrive déjà inclinée : voir `cardFrame`.
 */
const VERTEX_SRC = `#version 300 es
layout(location = 0) in vec2 position;
uniform vec3 u_CardTangent;
uniform vec3 u_CardBitangent;
uniform vec3 u_CardNormal;
// Normale de la face en espace objet.
uniform vec3 u_ObjectNormal;
// Largeur et hauteur de la face, dans l'unité de la caméra.
uniform vec2 u_CardSize;
// 1 : le fragment lit tangente, normale et bitangente en vecteurs entiers.
uniform float u_VectorVaryings;
// UV du mesh de carte sur sa texture (scène du matériau) : décalage, étendue.
uniform vec4 u_MeshUv;
out highp vec4 vs_INTERP0;
#ifdef GRAPH_VARYINGS
out highp vec4 vs_INTERP1;
out highp vec3 vs_INTERP2;
out highp vec3 vs_INTERP3;
#else
out highp vec4 vs_INTERP2;
#endif
out highp vec2 vs_TEXCOORD0;
out highp vec4 vs_TEXCOORD1;
out highp vec4 vs_TEXCOORD2;
out highp vec4 vs_TEXCOORD3;
out highp vec3 vs_NORMAL0;
out highp vec3 vs_WORLD_NORMAL;
out highp vec4 vs_TEXCOORD4;
void main() {
  vec2 uv = position * 0.5 + 0.5;
  // Les fragments calculent leurs motifs dans les UV du mesh ; la géométrie
  // de la face, elle, reste celle du quad.
  vec2 meshUv = u_MeshUv.xy + uv * u_MeshUv.zw;
  vs_TEXCOORD0 = meshUv;
  // La position monde doit varier sur la carte : des fragments en tirent un
  // décalage de vue par dFdx/dFdy ; une constante donne inversesqrt(0) = ∞.
  // uv.y croît vers le haut de la carte.
  vec2 local = (uv - 0.5) * u_CardSize;
  vec3 T = u_CardTangent;
  vec3 B = u_CardBitangent;
  vec3 N = u_CardNormal;
  vec3 worldPos = T * local.x + B * local.y;
#ifdef GRAPH_VARYINGS
  // Le fragment refait la bitangente : cross(N, T) × signe.
  vs_INTERP0 = vec4(T, dot(cross(N, T), B) < 0.0 ? -1.0 : 1.0);
  vs_INTERP1 = vec4(meshUv, 0.0, 0.0);
  vs_INTERP2 = worldPos;
  vs_INTERP3 = N;
#else
  vs_INTERP0 = vec4(meshUv, 0.0, 0.0);
  vs_INTERP2 = vec4(1.0);
#endif
  if (u_VectorVaryings > 0.5) {
    vs_TEXCOORD1 = vec4(T, 1.0);
    vs_TEXCOORD2 = vec4(N, 0.0);
    vs_TEXCOORD3 = vec4(B, 0.0);
  } else {
    // TEXCOORD<i> = (T.<i>, B.<i>, N.<i>, posMonde.<i>).
    vs_TEXCOORD1 = vec4(T.x, B.x, N.x, worldPos.x);
    vs_TEXCOORD2 = vec4(T.y, B.y, N.y, worldPos.y);
    vs_TEXCOORD3 = vec4(T.z, B.z, N.z, worldPos.z);
  }
  vs_NORMAL0 = u_ObjectNormal;
  vs_WORLD_NORMAL = N;
  vs_TEXCOORD4 = vec4(worldPos, 1.0);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

/** Le vertex qui parle la convention de varyings de ce fragment. */
export function vertexSourceFor(fragmentSrc: string): string {
  return varyingPacking(fragmentSrc) === "graph"
    ? VERTEX_SRC.replace("\n", "\n#define GRAPH_VARYINGS\n")
    : VERTEX_SRC;
}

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

function linkProgram(
  gl: WebGL2RenderingContext,
  fragmentSrc: string,
): WebGLProgram {
  const linked = gl.createProgram();
  if (!linked) throw new Error("createProgram failed");
  gl.attachShader(
    linked,
    compile(gl, gl.VERTEX_SHADER, vertexSourceFor(fragmentSrc)),
  );
  gl.attachShader(linked, compile(gl, gl.FRAGMENT_SHADER, fragmentSrc));
  gl.linkProgram(linked);
  if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
    throw new Error(`link: ${gl.getProgramInfoLog(linked)}`);
  }
  return linked;
}

/**
 * Unity's `_CosTime`: `(cos(t/8), cos(t/4), cos(t/2), cos(t))` with `t` in
 * seconds — what the Time-scroll fragments read as their light driver.
 */
export function foilCosTime(
  seconds: number,
): readonly [number, number, number, number] {
  return [
    Math.cos(seconds / 8),
    Math.cos(seconds / 4),
    Math.cos(seconds / 2),
    Math.cos(seconds),
  ];
}

/**
 * Unity's `_SinTime`: `(sin(t/8), sin(t/4), sin(t/2), sin(t))`.
 * Some fragments reconstruct a holo angle via `1/max(|sin|,|cos|)` on `.yz` —
 * leaving this at the WebGL zero default makes `1/|cos|` blow up whenever
 * `cos(t/4)` or `cos(t/2)` crosses zero (black card + neon NaN edges).
 */
export function foilSinTime(
  seconds: number,
): readonly [number, number, number, number] {
  return [
    Math.sin(seconds / 8),
    Math.sin(seconds / 4),
    Math.sin(seconds / 2),
    Math.sin(seconds),
  ];
}

/**
 * Rend visible un fragment qui écrit α = 0 en dur. Un fragment qui calcule sa
 * couverture la garde : sortie prémultipliée, comme le canvas.
 */
export function restoreOpaqueFoilOutput(source: string): string {
  let out = source;
  /*
    FlatSilver / SvUltra GLES dumps hardcode `SV_Target0.w = 0.0` (Unity wrote
    colour into an opaque target and ignored α). On WebGL that makes the whole
    foil canvas invisible — force opaque coverage.
  */
  out = out.replace(
    /\bSV_Target0\.w\s*=\s*0(?:\.0)?\s*;/g,
    "SV_Target0.w = 1.0;",
  );
  out = out.replace(
    /\bSV_TARGET0\.w\s*=\s*0(?:\.0)?\s*;/g,
    "SV_TARGET0.w = 1.0;",
  );
  return out;
}

/**
 * FlatSilver / SvUltra declare `in highp vec4 vs_TEXCOORD0` while the shared
 * quad VS emits `vec2` (and every other Live dump already expects `vec2`).
 * WebGL2 rejects the type mismatch at link. Those two frags only swizzle
 * `.xy` / `.xyxy` / `.x` / `.yy` — never `.zw` — so collapse the input.
 */
export function alignFragmentVaryings(source: string): string {
  return source.replace(
    /\bin\s+highp\s+vec4\s+vs_TEXCOORD0\s*;/g,
    "in highp vec2 vs_TEXCOORD0;",
  );
}

/**
 * Colonnes d'une matrice pour un uniforme `hlslcc_mtx4x4unity_*`, tableau de
 * vec4.
 *
 * GL liste le tableau entier comme un seul uniforme actif `nom[first]` dont
 * `size` est le nombre d'éléments : une écriture `uniform4f` ne remplit que
 * la colonne `first` et laisse les autres à zéro ; `normalize(WorldToObject ·
 * n)` tombe alors sur `inversesqrt(0)` = NaN et emporte des étages entiers.
 */
export function matrixColumns(
  matrix: readonly (readonly number[])[],
  first: number,
  size: number,
): number[] {
  const cols = Math.max(size, 1);
  const data: number[] = [];
  for (let c = 0; c < cols; c++) {
    data.push(...(matrix[first + c] ?? [0, 0, 0, 0]));
  }
  return data;
}

/**
 * Unity Linear pipeline: the fragment emits linear colour and the app's sRGB
 * framebuffer encodes it in hardware. WebGL2's default framebuffer stores the
 * value raw, so the encode has to live in the shader — wrap `main` and apply
 * the exact sRGB OETF to the colour output (alpha stays linear coverage).
 *
 * No-op when the fragment's output declaration is not found.
 */
export function encodeLinearFoilOutput(source: string): string {
  const out = /^(?:layout\(location = 0\) )?out (?:\w+ )?vec4 (\w+);/m.exec(
    source,
  );
  if (!out || !source.includes("void main()")) return source;
  const target = out[1];
  return (
    source.replace("void main()", "void foil_linear_main()") +
    `
void main() {
  foil_linear_main();
  vec3 lin = max(${target}.xyz, vec3(0.0));
  ${target}.xyz = mix(
    lin * 12.92,
    1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), lin)
  );
}
`
  );
}

const WRAP_GL: Record<FoilWrap, number> = {
  repeat: 0,
  clamp: 0,
  mirror: 0,
  mirrorOnce: 0,
};

function wrapMode(
  gl: WebGL2RenderingContext,
  wrap: FoilWrap | undefined,
): number {
  switch (wrap) {
    case "clamp":
      return gl.CLAMP_TO_EDGE;
    case "mirror":
    case "mirrorOnce":
      return gl.MIRRORED_REPEAT;
    case "repeat":
    default:
      return gl.REPEAT;
  }
}

function minFilter(
  gl: WebGL2RenderingContext,
  filter: FoilFilter | undefined,
  mipmaps: boolean | undefined,
): number {
  if (!mipmaps) {
    return filter === "point" ? gl.NEAREST : gl.LINEAR;
  }
  if (filter === "trilinear") return gl.LINEAR_MIPMAP_LINEAR;
  if (filter === "point") return gl.NEAREST_MIPMAP_NEAREST;
  return gl.LINEAR_MIPMAP_NEAREST;
}

function magFilter(
  gl: WebGL2RenderingContext,
  filter: FoilFilter | undefined,
): number {
  return filter === "point" ? gl.NEAREST : gl.LINEAR;
}

function recoverFoilMaskRgb(
  image: ImageBitmap,
): ImageBitmap | Promise<ImageBitmap> {
  const probe = document.createElement("canvas");
  probe.width = Math.min(image.width, 64);
  probe.height = Math.min(image.height, 64);
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  if (!ctx) return image;
  ctx.drawImage(image, 0, 0, probe.width, probe.height);
  const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
  let whiteRgb = 0;
  let alphaMin = 255;
  let alphaMax = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250) whiteRgb += 1;
    alphaMin = Math.min(alphaMin, data[i + 3]);
    alphaMax = Math.max(alphaMax, data[i + 3]);
  }
  const pixels = data.length / 4;
  const alphaVary = alphaMax - alphaMin;
  if (whiteRgb / pixels < 0.9 || alphaVary < 40) return image;

  const full = document.createElement("canvas");
  full.width = image.width;
  full.height = image.height;
  const fullCtx = full.getContext("2d");
  if (!fullCtx) return image;
  fullCtx.drawImage(image, 0, 0);
  const fullData = fullCtx.getImageData(0, 0, full.width, full.height);
  const px = fullData.data;
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    px[i] = a;
    px[i + 1] = a;
    px[i + 2] = a;
  }
  fullCtx.putImageData(fullData, 0, 0);
  return createImageBitmap(full);
}

/** Matrices d'Unity (`hlslcc_mtx4x4unity_*`) que donne la pose de la carte. */
const FRAME_MATRICES: Record<
  string,
  "objectToWorld" | "worldToObject" | "view"
> = {
  ObjectToWorld: "objectToWorld",
  WorldToObject: "worldToObject",
  MatrixV: "view",
};

type ProgramBindings = {
  program: WebGLProgram;
  tiltLoc: WebGLUniformLocation | null;
  /** Base monde de la carte inclinée et normale objet, pour le vertex. */
  tangentLoc: WebGLUniformLocation | null;
  bitangentLoc: WebGLUniformLocation | null;
  normalLoc: WebGLUniformLocation | null;
  objectNormalLoc: WebGLUniformLocation | null;
  cardSizeLoc: WebGLUniformLocation | null;
  /** Matrices que le fragment déclare, entières ou en partie. */
  matrices: {
    loc: WebGLUniformLocation;
    which: (typeof FRAME_MATRICES)[string];
    first: number;
    size: number;
  }[];
  cameraPosLoc: WebGLUniformLocation | null;
  cameraPosSize: 3 | 4;
  cosTimeLoc: WebGLUniformLocation | null;
  sinTimeLoc: WebGLUniformLocation | null;
  timeLoc: WebGLUniformLocation | null;
  timeParametersLoc: WebGLUniformLocation | null;
  deviceRotLoc: WebGLUniformLocation | null;
  /** Globaux de temps du client, et leur loi (`FoilScene.globals`). */
  timeGlobals: { loc: WebGLUniformLocation; law: FoilTimeLaw }[];
  samplers: {
    location: WebGLUniformLocation;
    unit: number;
    slot: string;
    /** `2d_array` : plusieurs couches du client dans une seule unité. */
    target: "2d" | "2d_array" | "cube";
    /** Premier niveau livré d'un cubemap (`baseLevelUniform`). */
    baseLevelLoc?: WebGLUniformLocation | null;
  }[];
};

void WRAP_GL;

function supportsAstcOnContext(gl: WebGL2RenderingContext): boolean {
  return (
    getFoilCapabilities().supportsAstc ||
    gl.getExtension("WEBGL_compressed_texture_astc") !== null
  );
}

export function createWebglFoilRenderer(
  canvas: HTMLCanvasElement,
  material: FoilMaterial,
  surfaces: WebglFoilSurfaces,
  assetBase: string,
): WebglFoilRenderer {
  const gl = canvas.getContext("webgl2", {
    premultipliedAlpha: true,
    alpha: true,
  });
  if (!gl || gl.isContextLost()) {
    throw new Error("WebGL2 indisponible");
  }

  const meshUvRect = material.scene?.mesh.uvRect.value ?? null;
  const shaderBase = `${assetBase}/shaders/`;
  const textureBase = `${assetBase}/textures/`;

  let tiltProgram: ProgramBindings | null = null;
  let timeProgram: ProgramBindings | null = null;
  let active: ProgramBindings | null = null;
  // Always start on the clock. Live single-frag (Pokémon) reads `_Time` in the
  // same program — defaulting to `"tilt"` left `_Time` frozen until React
  // flipped the mode (and foil looked dead / stuck after hover). Lorcana
  // dual-frag also wants Time at rest; hover swaps via setScrollMode.
  let scrollMode: WebglFoilScrollMode = "time";
  let destroyed = false;
  let frame = 0;
  let paused = document.visibilityState === "hidden";
  let tilt: readonly [number, number] = [0, 0];
  const phaseLaw = tiltPhaseLawOf(material.scene);
  const rotationLaw = deviceRotationLawOf(material.scene);
  const restPhase = phaseLaw?.rest ?? [0, 0];
  let phaseTarget: readonly [number, number] = restPhase;
  let phase = restPhase.map((value): Damped => ({ value, velocity: 0 }));
  let rotationBucket: number | null = null;
  let rotation: Damped = {
    value: material.floats._DeviceRotationDegrees ?? 0,
    velocity: 0,
  };
  /** Horloge du dernier pas de lissage ; `null` : rien n'était en mouvement. */
  let motionAt: number | null = null;
  /**
   * Unsubscribe from the shared clock, when this renderer is animating.
   *
   * The origin is the clock's, not ours: cards created seconds apart while
   * scrolling used to shimmer out of phase, because each captured its own.
   */
  let unsubscribeClock: (() => void) | null = null;
  const texturesBySlot = new Map<string, WebGLTexture>();
  const cubesBySlot = new Map<
    string,
    { texture: WebGLTexture; baseLevel: number }
  >();
  /** Slots uploaded as `TEXTURE_2D_ARRAY`. */
  const arraySlots = new Set<string>();

  function onVisibilityChange() {
    paused = document.visibilityState === "hidden";
    if (paused) {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      syncClock();
      return;
    }
    if (scrollMode === "time" && active) scheduleDraw();
  }

  document.addEventListener("visibilitychange", onVisibilityChange);

  /** Comme une texture : une couleur sRGB se décode dans un client linéaire. */
  function solidFormat(srgb: boolean): number {
    return material.linearOutput && srgb ? gl!.SRGB8_ALPHA8 : gl!.RGBA8;
  }

  function solidTexture({ rgba, srgb }: BuiltinTexture): WebGLTexture {
    const texture = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      solidFormat(srgb),
      1,
      1,
      0,
      gl!.RGBA,
      gl!.UNSIGNED_BYTE,
      new Uint8Array(rgba),
    );
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    return texture!;
  }

  /** 1×1×1 array so unbound `sampler2DArray` slots stay complete. */
  function solidArrayTexture({ rgba, srgb }: BuiltinTexture): WebGLTexture {
    const texture = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D_ARRAY, texture);
    gl!.texImage3D(
      gl!.TEXTURE_2D_ARRAY,
      0,
      solidFormat(srgb),
      1,
      1,
      1,
      0,
      gl!.RGBA,
      gl!.UNSIGNED_BYTE,
      new Uint8Array(rgba),
    );
    gl!.texParameteri(gl!.TEXTURE_2D_ARRAY, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D_ARRAY, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(
      gl!.TEXTURE_2D_ARRAY,
      gl!.TEXTURE_WRAP_S,
      gl!.CLAMP_TO_EDGE,
    );
    gl!.texParameteri(
      gl!.TEXTURE_2D_ARRAY,
      gl!.TEXTURE_WRAP_T,
      gl!.CLAMP_TO_EDGE,
    );
    return texture!;
  }

  const anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");

  /**
   * Réglages de la texture du client. Une texture de carte (liée par rôle)
   * sans réglage déclaré ne se répète pas et n'a pas de mips.
   */
  function applySamplerState(
    binding: FoilTextureBinding | undefined,
    options: { levels?: number; target?: number } = {},
  ): void {
    const target = options.target ?? gl!.TEXTURE_2D;
    const wrap = binding?.wrap ?? (binding?.role ? "clamp" : "repeat");
    // Une texture compressée n'a que les niveaux de son fichier : on ne sait
    // pas en fabriquer, et un filtre de mips sans chaîne lit du noir.
    const { levels } = options;
    const mipmaps =
      levels === undefined ? Boolean(binding?.mipmaps) : levels > 1;
    const filter = binding?.filter ?? "bilinear";
    gl!.texParameteri(target, gl!.TEXTURE_WRAP_S, wrapMode(gl!, wrap));
    gl!.texParameteri(
      target,
      gl!.TEXTURE_WRAP_T,
      wrapMode(gl!, binding?.wrapV ?? wrap),
    );
    gl!.texParameteri(
      target,
      gl!.TEXTURE_MIN_FILTER,
      minFilter(gl!, filter, mipmaps),
    );
    gl!.texParameteri(target, gl!.TEXTURE_MAG_FILTER, magFilter(gl!, filter));
    if (levels !== undefined) {
      gl!.texParameteri(target, gl!.TEXTURE_MAX_LEVEL, levels - 1);
    } else if (mipmaps) {
      gl!.generateMipmap(target);
    }
    const aniso = binding?.aniso ?? 1;
    if (anisotropy && aniso > 1) {
      gl!.texParameterf(
        target,
        anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(
          aniso,
          gl!.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT),
        ),
      );
    }
  }

  /** Taille des textures chargées, pour les uniformes `<slot>_TexelSize`. */
  const sizesBySlot = new Map<string, readonly [number, number]>();

  /**
   * Un tableau de textures, une tranche par liaison. Une tranche que le client
   * laisse vide prend le défaut de sa propriété (`unity`) ; une tranche dont le
   * fichier manque reste transparente : sa couche ne dessine rien.
   */
  async function uploadTextureArray(
    slot: string,
    layers: readonly FoilTextureBinding[],
  ): Promise<WebGLTexture | null> {
    const bitmaps = await Promise.all(
      layers.map((layer) => {
        const url = bindingUrl(layer);
        return url ? fetchImageBitmap(url).catch(() => null) : null;
      }),
    );
    if (destroyed) return null;
    const { width, height } = bitmaps.find(Boolean) ?? { width: 0, height: 0 };
    if (!width || !height) return null;

    const texture = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D_ARRAY, texture);
    // Sized formats only — unsized RGBA makes texStorage3D INVALID_ENUM and
    // the incomplete array samples (0,0,0,1), so EffectsLayers contribute 0.
    const internal =
      foilTextureInternalFormat({
        linearOutput: material.linearOutput,
        srgb: layers[0]?.srgb,
      }) === "srgb8_alpha8"
        ? gl!.SRGB8_ALPHA8
        : gl!.RGBA8;
    const levels = layers[0]?.mipmaps
      ? Math.floor(Math.log2(Math.max(width, height))) + 1
      : 1;
    gl!.texStorage3D(
      gl!.TEXTURE_2D_ARRAY,
      levels,
      internal,
      width,
      height,
      layers.length,
    );
    for (let i = 0; i < bitmaps.length; i++) {
      const image = bitmaps[i];
      const { unity } = layers[i]!;
      const empty = unity ? slotFallback(material, unity) : UNATTESTED_TEXTURE;
      let source: TexImageSource =
        image ?? solidCanvas(width, height, empty.rgba);
      if (image && (image.width !== width || image.height !== height)) {
        const canvas = solidCanvas(width, height, UNATTESTED_TEXTURE.rgba);
        canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
        source = canvas;
      }
      gl!.texSubImage3D(
        gl!.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        i,
        width,
        height,
        1,
        gl!.RGBA,
        gl!.UNSIGNED_BYTE,
        source,
      );
    }
    applySamplerState(layers[0], { target: gl!.TEXTURE_2D_ARRAY });
    sizesBySlot.set(slot, [width, height]);
    return texture!;
  }

  function solidCanvas(
    w: number,
    h: number,
    rgba: readonly [number, number, number, number],
  ): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = `rgba(${rgba[0]},${rgba[1]},${rgba[2]},${rgba[3] / 255})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    return canvas;
  }

  /**
   * Une texture de carte (liée par rôle) est recadrée sur disque ; le mesh,
   * lui, l'indexe dans sa texture d'origine. Avec un rectangle d'UV de mesh,
   * elle y est reposée pour que les UV du mesh tombent au même endroit.
   */
  function restoreMeshLayout(image: ImageBitmap): TexImageSource {
    if (!meshUvRect) return image;
    const placed = squarePlacement(meshUvRect, image.width, image.height);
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

  function uploadTexture(
    image: TexImageSource,
    binding: FoilTextureBinding | undefined,
  ): WebGLTexture {
    const texture = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    const internal =
      foilTextureInternalFormat({
        linearOutput: material.linearOutput,
        srgb: binding?.srgb,
      }) === "srgb8_alpha8"
        ? gl!.SRGB8_ALPHA8
        : gl!.RGBA8;
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      // Linear apps (Pokémon Live): sRGB→linear on sample. Raw RGBA8 keeps
      // authored bytes (Gamma / data maps). Spectrum ×17.5 needs the decode
      // or SunLava neon-clamps; Direction sRGB softens UV the same way.
      internal,
      gl!.RGBA,
      gl!.UNSIGNED_BYTE,
      image,
    );
    applySamplerState(binding);
    return texture!;
  }

  function uploadCompressedTexture(
    data: ArrayBuffer,
    compressed: FoilAstcBinding | FoilS3tcBinding,
    binding: FoilTextureBinding | undefined,
    resolveFormat: (name: string) => number | null,
  ): WebGLTexture | null {
    const format = resolveFormat(compressed.format);
    if (format === null) return null;

    const texture = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    try {
      while (gl!.getError() !== gl!.NO_ERROR) {
        /* drain stale errors */
      }
      const bytes = new Uint8Array(data);
      const levels = compressed.levels ?? 1;
      let offset = 0;
      for (let level = 0; level < levels; level++) {
        const width = Math.max(1, compressed.width >> level);
        const height = Math.max(1, compressed.height >> level);
        const size = compressedLevelSize(compressed.format, width, height);
        gl!.compressedTexImage2D(
          gl!.TEXTURE_2D,
          level,
          format,
          width,
          height,
          0,
          bytes.subarray(offset, offset + size),
        );
        offset += size;
      }
      if (gl!.getError() !== gl!.NO_ERROR) {
        gl!.deleteTexture(texture);
        return null;
      }
      applySamplerState(binding, { levels: compressed.levels ?? 1 });
      return texture;
    } catch {
      gl!.deleteTexture(texture);
      return null;
    }
  }

  function bindingUrl(binding: FoilTextureBinding | undefined): string | null {
    if (!binding) return null;
    if (binding.file) {
      return binding.file.startsWith("/")
        ? binding.file
        : textureBase + binding.file;
    }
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
      case "frameTop":
        return surfaces.frameTopUrl ?? null;
      case "ink":
        return surfaces.inkUrl ?? null;
      default:
        return null;
    }
  }

  /** Reflet imposé par le shader ; absent du kit, il reste neutre. */
  async function loadCubeTexture(slot: string): Promise<void> {
    const cube = material.shaderDefaults?.cubemaps?.[slot];
    if (!cube) return;
    const data = await fetchArrayBuffer(textureBase + cube.file).catch(
      () => null,
    );
    if (destroyed || !data) return;
    const loaded = uploadCubeTexture(
      gl!,
      data,
      foilTextureInternalFormat({
        linearOutput: material.linearOutput,
        srgb: cube.srgb,
      }) === "srgb8_alpha8",
    );
    if (loaded) cubesBySlot.set(slot, loaded);
  }

  async function loadSlotTexture(
    slot: string,
    binding: FoilTextureBinding | undefined,
  ): Promise<void> {
    const role = binding?.role;
    texturesBySlot.set(slot, solidTexture(slotFallback(material, slot)));
    arraySlots.delete(slot);

    const layers = binding?.arrayLayers;
    if (layers && layers.length > 0) {
      try {
        const arrayTex = await uploadTextureArray(slot, layers);
        if (destroyed) return;
        if (arrayTex) {
          texturesBySlot.set(slot, arrayTex);
          arraySlots.add(slot);
          return;
        }
      } catch {
        // Replace the provisional 2D solid — array samplers need 2D_ARRAY.
      }
      texturesBySlot.set(slot, solidArrayTexture(slotFallback(material, slot)));
      arraySlots.add(slot);
      return;
    }

    const astc = binding?.astc;
    if (
      astc &&
      !role &&
      preferAstcTextureUpload({
        hasAstcBinding: true,
        hasRasterSibling: Boolean(binding?.file),
        supportsAstc: supportsAstcOnContext(gl!),
        forceRaster: foilForceRasterOverride(),
      })
    ) {
      try {
        const data = await fetchArrayBuffer(textureBase + astc.file);
        if (destroyed) return;
        const compressed = uploadCompressedTexture(
          data,
          astc,
          binding,
          (name) => astcFormatConstant(gl!, name),
        );
        if (compressed) {
          texturesBySlot.set(slot, compressed);
          sizesBySlot.set(slot, [astc.width, astc.height]);
          return;
        }
      } catch {
        // Fall through to PNG / WebP raster.
      }
    }

    const s3tc = binding?.s3tc;
    const caps = getFoilCapabilities();
    if (
      s3tc &&
      !role &&
      preferS3tcTextureUpload({
        hasS3tcBinding: true,
        hasRasterSibling: Boolean(binding?.file),
        supportsS3tc: caps.supportsS3tc || caps.supportsS3tcSrgb,
        forceRaster: foilForceRasterOverride(),
      })
    ) {
      try {
        const data = await fetchArrayBuffer(textureBase + s3tc.file);
        if (destroyed) return;
        const compressed = uploadCompressedTexture(
          data,
          s3tc,
          binding,
          (name) => s3tcFormatConstant(gl!, name),
        );
        if (compressed) {
          texturesBySlot.set(slot, compressed);
          sizesBySlot.set(slot, [s3tc.width, s3tc.height]);
          return;
        }
      } catch {
        // Fall through to PNG / WebP raster.
      }
    }

    // Catalogue Front: prefer layer.picture.dxt5 (absolute /assets URL) when
    // S3TC is available — GPU bilinear matches Unity; cured WebP is fallback.
    if (
      role === "front" &&
      !meshUvRect &&
      surfaces.frontS3tc &&
      preferS3tcTextureUpload({
        hasS3tcBinding: true,
        hasRasterSibling: Boolean(surfaces.frontUrl),
        supportsS3tc: caps.supportsS3tc || caps.supportsS3tcSrgb,
        forceRaster: foilForceRasterOverride(),
      })
    ) {
      try {
        const file = surfaces.frontS3tc.file;
        const data = await fetchArrayBuffer(
          file.startsWith("/") ? file : textureBase + file,
        );
        if (destroyed) return;
        const compressed = uploadCompressedTexture(
          data,
          surfaces.frontS3tc,
          binding,
          (name) => s3tcFormatConstant(gl!, name),
        );
        if (compressed) {
          texturesBySlot.set(slot, compressed);
          sizesBySlot.set(slot, [
            surfaces.frontS3tc.width,
            surfaces.frontS3tc.height,
          ]);
          return;
        }
      } catch {
        // Fall through to layer.picture.webp.
      }
    }

    const url = bindingUrl(binding);
    if (!url) return;

    let image = await fetchImageBitmap(url);
    if (destroyed) return;
    // Le coût n'est dans aucun matériau : le client le pose à l'exécution. Son
    // encart du catalogue est posé sur la plaque de texte.
    if (role === "ink") {
      image = await compositeOptionalOverlay(
        image,
        surfaces.costRingUrl,
        fetchImageBitmap,
      );
      image = await compositeOptionalOverlay(
        image,
        surfaces.badgeUrl,
        fetchImageBitmap,
      );
    }
    if (destroyed) return;
    let prepared =
      role === "foilMask" ? await recoverFoilMaskRgb(image) : image;
    if (role === "foilMask" && binding?.dose !== undefined) {
      const ink = binding.opaqueInk
        ? await fetchImageBitmap(surfaces.artUrl)
        : null;
      prepared = await dosedMaskBitmap(prepared, binding.dose, ink);
    }
    if (destroyed) return;
    sizesBySlot.set(slot, [prepared.width, prepared.height]);
    texturesBySlot.set(
      slot,
      uploadTexture(role ? restoreMeshLayout(prepared) : prepared, binding),
    );
  }

  function bindStaticUniforms(program: WebGLProgram): void {
    const uniformCount = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS);
    for (let i = 0; i < uniformCount; i++) {
      const info = gl!.getActiveUniform(program, i);
      if (!info) continue;
      const location = gl!.getUniformLocation(program, info.name);
      if (!location) continue;
      if (
        info.name === "_Tilt" ||
        info.name === "_CosTime" ||
        info.name === "_SinTime" ||
        info.name === "_DeviceRotationDegrees" ||
        info.type === gl!.SAMPLER_2D ||
        info.type === gl!.SAMPLER_2D_ARRAY ||
        info.type === gl!.SAMPLER_CUBE
      ) {
        continue;
      }

      // La couleur de plaque ne remplace que cette propriété. Un fragment qui
      // ne la lit pas garde les couleurs de son matériau, vernis compris.
      if (surfaces.hotFoilColor && info.name === "_HotFoilColor") {
        const c = surfaces.hotFoilColor;
        if (info.type === gl!.FLOAT_VEC3) {
          gl!.uniform3f(location, c[0], c[1], c[2]);
        } else if (info.type === gl!.FLOAT_VEC4) {
          gl!.uniform4f(location, c[0], c[1], c[2], c[3] ?? 1);
        }
        continue;
      }
      if (surfaces.secondHotFoilColor && info.name === "_SecondHotFoilColor") {
        const c = surfaces.secondHotFoilColor;
        if (info.type === gl!.FLOAT_VEC3) {
          gl!.uniform3f(location, c[0], c[1], c[2]);
        } else if (info.type === gl!.FLOAT_VEC4) {
          gl!.uniform4f(location, c[0], c[1], c[2], c[3] ?? 1);
        }
        continue;
      }

      // Comme Unity : le bloc de propriétés du client prime sur la fiche, qui
      // prime sur le défaut du shader.
      const block = propertyBlockValue(material.scene, info.name);
      const defaults = material.shaderDefaults;
      const float =
        typeof block === "number"
          ? block
          : (material.floats[info.name] ?? defaults?.floats[info.name]);
      const color = Array.isArray(block)
        ? block
        : (material.colors[info.name] ?? defaults?.colors[info.name]);
      if (info.type === gl!.FLOAT) {
        if (float !== undefined) gl!.uniform1f(location, float);
      } else if (info.type === gl!.FLOAT_VEC2 && color) {
        gl!.uniform2f(location, color[0], color[1]);
      } else if (info.type === gl!.FLOAT_VEC3) {
        if (color) {
          gl!.uniform3f(location, color[0], color[1], color[2]);
        }
      } else if (info.type === gl!.FLOAT_VEC4) {
        if (color) {
          gl!.uniform4f(location, color[0], color[1], color[2], color[3]);
        } else if (/_ST$/.test(info.name)) {
          // Unity `*_ST` tiling/offset — identity when the dump sheet omitted it.
          gl!.uniform4f(location, 1, 1, 0, 0);
        } else if (info.name === "_Time" || info.name.startsWith("_Time[")) {
          gl!.uniform4f(location, 0, 0, 0, 0);
        } else if (info.name === "unity_WorldTransformParams") {
          // `w` : signe de l'échelle de l'objet. La carte n'est pas en miroir.
          gl!.uniform4f(location, 0, 0, 0, 1);
        }
      }
    }
  }

  /** Unity `<slot>_TexelSize` : `(1/largeur, 1/hauteur, largeur, hauteur)`. */
  function bindTexelSizes(program: WebGLProgram): void {
    gl!.useProgram(program);
    for (const [slot, [width, height]] of sizesBySlot) {
      const location = gl!.getUniformLocation(program, `${slot}_TexelSize`);
      if (location) {
        gl!.uniform4f(location, 1 / width, 1 / height, width, height);
      }
    }
  }

  function collectSamplers(program: WebGLProgram): ProgramBindings["samplers"] {
    const samplers: ProgramBindings["samplers"] = [];
    const entries: {
      name: string;
      target: ProgramBindings["samplers"][number]["target"];
    }[] = [];
    const uniformCount = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS);
    for (let i = 0; i < uniformCount; i++) {
      const info = gl!.getActiveUniform(program, i);
      if (!info) continue;
      if (info.type === gl!.SAMPLER_2D) {
        entries.push({ name: info.name, target: "2d" });
      } else if (info.type === gl!.SAMPLER_2D_ARRAY) {
        entries.push({ name: info.name, target: "2d_array" });
      } else if (info.type === gl!.SAMPLER_CUBE) {
        entries.push({ name: info.name, target: "cube" });
      }
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    entries.forEach((entry, unit) => {
      const location = gl!.getUniformLocation(program, entry.name);
      if (location) {
        samplers.push({
          location,
          unit,
          slot: entry.name,
          target: entry.target,
          ...(entry.target === "cube"
            ? {
                baseLevelLoc: gl!.getUniformLocation(
                  program,
                  baseLevelUniform(entry.name),
                ),
              }
            : {}),
        });
      }
    });
    return samplers;
  }

  function vecBinding(
    program: WebGLProgram,
    name: string,
  ): { loc: WebGLUniformLocation | null; size: 3 | 4 } {
    const loc = gl!.getUniformLocation(program, name);
    if (!loc) return { loc: null, size: 3 };
    const count = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl!.getActiveUniform(program, i);
      if (!info || info.name.replace(/\[\d+\]$/, "") !== name) continue;
      if (info.type === gl!.FLOAT_VEC4) return { loc, size: 4 };
      return { loc, size: 3 };
    }
    return { loc, size: 3 };
  }

  /** Les matrices de la pose parmi les uniformes actifs du programme. */
  function matrixBindings(program: WebGLProgram): ProgramBindings["matrices"] {
    const out: ProgramBindings["matrices"] = [];
    const count = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl!.getActiveUniform(program, i);
      const match = info?.name.match(/^hlslcc_mtx4x4unity_(\w+)\[(\d+)\]$/);
      const which = match && FRAME_MATRICES[match[1]!];
      const loc = which && gl!.getUniformLocation(program, info!.name);
      if (!loc) continue;
      out.push({
        loc,
        which,
        first: Number(match[2]),
        size: info!.size,
      });
    }
    return out;
  }

  function buildBindings(
    program: WebGLProgram,
    fragmentSrc: string,
  ): ProgramBindings {
    gl!.useProgram(program);
    bindStaticUniforms(program);
    const meshUv = gl!.getUniformLocation(program, "u_MeshUv");
    if (meshUv) gl!.uniform4f(meshUv, ...meshUvTransform(material.scene));
    const vectors = gl!.getUniformLocation(program, "u_VectorVaryings");
    if (vectors) {
      gl!.uniform1f(vectors, varyingPacking(fragmentSrc) === "vectors" ? 1 : 0);
    }
    const camera = vecBinding(program, "_WorldSpaceCameraPos");
    return {
      program,
      tiltLoc: gl!.getUniformLocation(program, "_Tilt"),
      tangentLoc: gl!.getUniformLocation(program, "u_CardTangent"),
      bitangentLoc: gl!.getUniformLocation(program, "u_CardBitangent"),
      normalLoc: gl!.getUniformLocation(program, "u_CardNormal"),
      objectNormalLoc: gl!.getUniformLocation(program, "u_ObjectNormal"),
      cardSizeLoc: gl!.getUniformLocation(program, "u_CardSize"),
      matrices: matrixBindings(program),
      cameraPosLoc: camera.loc,
      cameraPosSize: camera.size,
      cosTimeLoc: gl!.getUniformLocation(program, "_CosTime"),
      sinTimeLoc: gl!.getUniformLocation(program, "_SinTime"),
      timeLoc: gl!.getUniformLocation(program, "_Time"),
      timeParametersLoc: gl!.getUniformLocation(program, "_TimeParameters"),
      deviceRotLoc: gl!.getUniformLocation(program, "_DeviceRotationDegrees"),
      timeGlobals: timeGlobals(material.scene).flatMap(({ name, law }) => {
        const loc = gl!.getUniformLocation(program, name);
        return loc ? [{ loc, law }] : [];
      }),
      samplers: collectSamplers(program),
    };
  }

  function draw(seconds = foilClockSeconds()) {
    frame = 0;
    if (destroyed || !active || paused) return;
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.useProgram(active.program);

    const moving = stepMotion(seconds);
    if (active.tiltLoc) {
      gl!.uniform2f(active.tiltLoc, phase[0]!.value, phase[1]!.value);
    }
    // Comme dans le client : la carte pivote, la lumière et la caméra sont des
    // constantes du monde. L'amplitude est celle de l'app (`FOIL_MAX_TILT_DEG`).
    const pose = cardFrame(
      restPose(material.scene),
      cardViewpoint(material.scene),
      tilt[0],
      tilt[1],
      FOIL_MAX_TILT_DEG,
      meshFace(material.scene),
    );
    if (active.tangentLoc) {
      gl!.uniform3f(active.tangentLoc, ...pose.basis.tangent);
    }
    if (active.bitangentLoc) {
      gl!.uniform3f(active.bitangentLoc, ...pose.basis.bitangent);
    }
    if (active.normalLoc) gl!.uniform3f(active.normalLoc, ...pose.basis.normal);
    if (active.objectNormalLoc) {
      gl!.uniform3f(active.objectNormalLoc, ...pose.objectNormal);
    }
    if (active.cardSizeLoc) gl!.uniform2f(active.cardSizeLoc, ...pose.size);
    for (const { loc, which, first, size } of active.matrices) {
      gl!.uniform4fv(loc, matrixColumns(pose[which], first, size));
    }
    if (active.cameraPosLoc) {
      const cam = pose.camera;
      if (active.cameraPosSize === 4) {
        gl!.uniform4f(active.cameraPosLoc, cam[0], cam[1], cam[2], 1);
      } else {
        gl!.uniform3f(active.cameraPosLoc, cam[0], cam[1], cam[2]);
      }
    }
    // Comme Unity : le temps est le temps. L'inclinaison passe par la pose de
    // la carte ou par `_Tilt`, jamais par l'horloge.
    if (active.cosTimeLoc) {
      const cos = foilCosTime(seconds);
      gl!.uniform4f(active.cosTimeLoc, cos[0], cos[1], cos[2], cos[3]);
    }
    if (active.sinTimeLoc) {
      const sin = foilSinTime(seconds);
      gl!.uniform4f(active.sinTimeLoc, sin[0], sin[1], sin[2], sin[3]);
    }
    if (active.timeLoc) {
      // Unity `_Time`: (t/20, t, t*2, t*3) — Live frags mostly read `.y`.
      gl!.uniform4f(
        active.timeLoc,
        seconds / 20,
        seconds,
        seconds * 2,
        seconds * 3,
      );
    }
    if (active.timeParametersLoc) {
      // URP `_TimeParameters` : (t, sin t, cos t, 0).
      gl!.uniform4f(
        active.timeParametersLoc,
        seconds,
        Math.sin(seconds),
        Math.cos(seconds),
        0,
      );
    }
    if (active.deviceRotLoc) {
      gl!.uniform1f(active.deviceRotLoc, rotation.value);
    }
    for (const { loc, law } of active.timeGlobals) {
      gl!.uniform1f(loc, foilTimeAt(law, seconds));
    }

    for (const sampler of active.samplers) {
      gl!.uniform1i(sampler.location, sampler.unit);
      gl!.activeTexture(gl!.TEXTURE0 + sampler.unit);
      if (sampler.target === "cube") {
        let cube = cubesBySlot.get(sampler.slot);
        if (!cube) {
          cube = { texture: neutralCubeTexture(gl!), baseLevel: 0 };
          cubesBySlot.set(sampler.slot, cube);
        }
        gl!.bindTexture(gl!.TEXTURE_CUBE_MAP, cube.texture);
        if (sampler.baseLevelLoc) {
          gl!.uniform1f(sampler.baseLevelLoc, cube.baseLevel);
        }
        continue;
      }
      /*
        Toujours lier : un slot vide ne doit pas reprendre la texture de
        l'unité précédente. Il prend le défaut du shader (`slotFallback`).
        `sampler2DArray` needs a 2D_ARRAY object — a 2D solid leaves the unit
        incomplete and the card draws nothing (plain CSS art underneath).
      */
      const wantsArray =
        sampler.target === "2d_array" || arraySlots.has(sampler.slot);
      let texture = texturesBySlot.get(sampler.slot);
      if (!texture || (wantsArray && !arraySlots.has(sampler.slot))) {
        texture = wantsArray
          ? solidArrayTexture(slotFallback(material, sampler.slot))
          : solidTexture(slotFallback(material, sampler.slot));
        texturesBySlot.set(sampler.slot, texture);
        if (wantsArray) arraySlots.add(sampler.slot);
      }
      const target = wantsArray ? gl!.TEXTURE_2D_ARRAY : gl!.TEXTURE_2D;
      gl!.bindTexture(target, texture);
    }

    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    if (moving) scheduleDraw();
  }

  /**
   * Avance la phase et l'orientation vers leur cible, avec le lissage du
   * client. Vrai tant que l'une d'elles est en chemin.
   */
  function stepMotion(seconds: number): boolean {
    const degrees =
      rotationLaw && rotationBucket !== null
        ? rotationLaw.buckets[rotationBucket]!.degrees
        : rotation.value;
    const settled = () =>
      phase.every((axis, i) => isSettled(axis, phaseTarget[i]!)) &&
      isSettled(rotation, degrees);
    if (settled()) {
      motionAt = null;
      return false;
    }
    const delta = motionAt === null ? 0 : Math.max(0, seconds - motionAt);
    motionAt = seconds;
    if (phaseLaw) {
      phase = phase.map((axis, i) =>
        smoothDamp(axis, phaseTarget[i]!, phaseLaw.smoothTime, delta),
      );
    }
    if (rotationLaw) {
      rotation = smoothDamp(rotation, degrees, rotationLaw.smoothTime, delta);
    }
    return !settled();
  }

  /** Follow the shared clock while animating; stop the moment we are not. */
  function syncClock() {
    const wants = scrollMode === "time" && !destroyed && !paused && !!active;
    if (wants === Boolean(unsubscribeClock)) return;
    if (wants) {
      unsubscribeClock = subscribeFoilFrame((seconds) => draw(seconds));
      return;
    }
    unsubscribeClock?.();
    unsubscribeClock = null;
  }

  /**
   * A one-off draw, for the tilt path and for state changes.
   *
   * The time path does not go through here — it is driven by the shared clock,
   * which already ticks every frame.
   */
  function scheduleDraw() {
    if (paused) return;
    syncClock();
    if (scrollMode === "time") return;
    if (!frame) frame = requestAnimationFrame(() => draw());
  }

  function activate(mode: WebglFoilScrollMode) {
    if (mode === "tilt" && scrollMode !== "tilt") {
      // Le client recentre à l'ouverture de la carte : la phase part du repos.
      phaseTarget = restPhase;
      phase = restPhase.map((value) => ({ value, velocity: 0 }));
    }
    const next =
      mode === "time"
        ? (timeProgram ?? tiltProgram)
        : (tiltProgram ?? timeProgram);
    if (!next || next === active) {
      scrollMode = mode;
      scheduleDraw();
      return;
    }
    active = next;
    scrollMode = mode;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    scheduleDraw();
  }

  const prepareFragment = (source: string): string => {
    const aligned = alignFragmentVaryings(source);
    const opaque = restoreOpaqueFoilOutput(aligned);
    return foilFragmentNeedsLinearEncode(material.linearOutput)
      ? encodeLinearFoilOutput(opaque)
      : opaque;
  };

  const ready = (async () => {
    const tiltSrc = prepareFragment(
      await fetchFragmentSource(shaderBase + material.fragment),
    );
    if (destroyed) return;
    const timeSrc = material.fragmentTime
      ? prepareFragment(
          await fetchFragmentSource(shaderBase + material.fragmentTime),
        )
      : null;
    if (destroyed) return;

    const tiltLinked = linkProgram(gl, tiltSrc);
    tiltProgram = buildBindings(tiltLinked, tiltSrc);
    if (timeSrc) {
      const timeLinked = linkProgram(gl, timeSrc);
      timeProgram = buildBindings(timeLinked, timeSrc);
    }

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const slots = new Set<string>();
    const cubes = new Set<string>();
    for (const bindings of [tiltProgram, timeProgram]) {
      if (!bindings) continue;
      for (const sampler of bindings.samplers) {
        (sampler.target === "cube" ? cubes : slots).add(sampler.slot);
      }
    }

    const reflections = Promise.all([...cubes].map(loadCubeTexture));
    await Promise.all(
      [...slots].map(async (slot) => {
        try {
          await loadSlotTexture(slot, material.textures[slot]);
        } catch (err) {
          const role = material.textures[slot]?.role;
          // A missing illustration, frame or text plate stays transparent.
          // The face underneath is the card. Any other slot still fails the draw.
          if (
            role === "front" ||
            role === "middle" ||
            role === "frame" ||
            role === "ink"
          ) {
            return;
          }
          throw err;
        }
      }),
    );
    await reflections;
    if (destroyed) return;
    for (const bindings of [tiltProgram, timeProgram]) {
      if (bindings) bindTexelSizes(bindings.program);
    }
    activate(scrollMode);
  })();

  /**
   * Always redraw — even in `time` mode. Pointer hover used to land while the
   * idle clock was still driving, and `scheduleDraw` bails in that mode, so the
   * uniform change stayed invisible until the next tick (or forever, for
   * fragments that only read `_Tilt` in the tilt program).
   */
  function redraw() {
    if (paused || destroyed) return;
    syncClock();
    if (!frame) frame = requestAnimationFrame(() => draw());
  }

  return {
    ready,
    setTilt(x: number, y: number) {
      tilt = [x, y];
      redraw();
    },
    setLeanDegrees(x: number, y: number) {
      if (!phaseLaw) return;
      phaseTarget = tiltPhase(phaseLaw, x, y);
      redraw();
    },
    setScrollMode(mode: WebglFoilScrollMode) {
      if (mode === scrollMode && active) {
        scheduleDraw();
        return;
      }
      activate(mode);
    },
    setDeviceGravity(gravity: FoilGravity) {
      if (!rotationLaw) return;
      rotationBucket = deviceRotationBucket(
        rotationLaw,
        gravity,
        rotationBucket,
      );
      scheduleDraw();
    },
    destroy() {
      destroyed = true;
      // Before anything else: a live subscription would keep the shared clock
      // ticking for a renderer whose context is about to be lost.
      unsubscribeClock?.();
      unsubscribeClock = null;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (frame) cancelAnimationFrame(frame);
      for (const { texture } of cubesBySlot.values()) {
        gl.deleteTexture(texture);
      }
      for (const texture of texturesBySlot.values()) {
        gl.deleteTexture(texture);
      }
      texturesBySlot.clear();
      // Do not `loseContext()`: React Strict Mode and backend switches remount
      // the effect on the same <canvas>. A lost context then makes the next
      // `getContext("webgl2")` compile with a null log (HotFoil especially).
      // The caller releases the context once the element has left the page
      // (`releaseDetachedCanvas`).
      if (tiltProgram) gl.deleteProgram(tiltProgram.program);
      if (timeProgram && timeProgram !== tiltProgram) {
        gl.deleteProgram(timeProgram.program);
      }
      tiltProgram = null;
      timeProgram = null;
      active = null;
    },
  };
}
