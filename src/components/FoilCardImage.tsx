"use client";

import type { FoilSheetStyle } from "@/core/render/foil/types";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
} from "react";

import { HOLO_FACE_ATTR, HoloCardImage } from "@/components/HoloCardImage";
import { LenticularStripArt } from "@/components/LenticularStripArt";
import { SealedBagOverlay } from "@/components/SealedBagOverlay";
import {
  foilLookSuppressed,
  foilSurfacesReady,
} from "@/components/foilFaceReady";
import {
  releaseDetachedCanvas,
  useWebglSlot,
} from "@/lib/client/hooks/useWebglSlot";
import {
  applyHouseFoilFallback,
  cssFinishResolveKey,
  pickFinishCssId,
  FOIL_MAX_TILT_DEG,
  foilScrollModeForInteraction,
  getEffectPack,
  getFoilCapabilities,
  tiltFromLight,
  selectFoilBackend,
  type FoilBackendPreference,
  type FoilCapabilities,
  type FoilMaterial,
  foilRenderScale,
} from "@/core/render/foil";
import { applyFoilPointerCss } from "@/core/render/foil/pointerCss";
import {
  foilMaterialHasTimeSibling,
  resolveFoilCardMaterial,
} from "@/core/render/foil/resolveCardMaterial";
import { tiltPhaseLawOf } from "@/core/render/foil/scene";
import {
  lenticularNormFromIdleLean,
  lenticularNormFromLean,
} from "@/core/render/kayouLenticularArt";
import {
  leanForFaceQuarterTurns,
  leanFromPointer,
  type Lean,
} from "@/core/render/deviceTilt";
import {
  holoShader,
  varnishShader as varnishShaderFor,
  type HoloTuning,
} from "@/core/render/holoShaders";
import { isSealedFinish } from "@/core/render/sealedBag";
import {
  useDeviceTilt,
  type DeviceTilt,
} from "@/lib/client/hooks/useDeviceTilt";
import { useFoilIdleLean } from "@/lib/client/hooks/useFoilIdleLean";
import { cn } from "@/lib/shared/utils";

import "@/effects";
import { createLog } from "@/lib/log";

const foilLog = createLog("foil");

/**
 * Product face for foil prints: metadata in, engine out.
 *
 * Callers pass catalogue finish / varnish / masks — never Unity material names
 * and never a backend choice (except the playroom override or grid `css`).
 * Default is WebGL when WebGL2 + resolved material + pool slot allow; otherwise
 * the full CSS stack via `HoloCardImage`. Grids force `backend="css"`; detail
 * and fullscreen leave `auto`. While WebGL loads the face stays empty so the
 * parent card-back skeleton shows — no CSS→canvas flash.
 */

type FoilCardImageProps = {
  effectPack?: string | null;
  /** Provider-neutral print anchor — packs may resolve finish → dumped recipe. */
  printKey?: string | null;
  /** Catalogue title — Live name join when set+num misses. */
  title?: string | null;
  imageUrl: string;
  alt: string;
  /** Catalogue finish name (e.g. Magma), not a shader id. */
  finish?: string | null;
  /** Wrap the face in the shared sealed-bag overlay. */
  sealedBag?: boolean | null;
  varnishType?: string | null;
  /**
   * Exact dumped material (playroom). When set, WebGL uses this material
   * instead of finish+varnish resolution — varnish-only materials have no finish.
   */
  materialName?: string | null;
  /**
   * Live `foil_mask` (CastAndCure, ReverseLaminate*, …). Packs may enable CC
   * foil layers from it — playroom passes the dumped seed's mask.
   */
  liveFoilMask?: string | null;
  maskUrl?: string | null;
  /**
   * Shelf prints with no mask of their own still wear the pack's full foil.
   * The playroom turns this off when the face is already chosen: a missing
   * mask must not be replaced by another plate.
   */
  useMaskFallback?: boolean;
  /** Foil plate, intersected with the coverage mask — see `HoloCardImage`. */
  foilPlateUrl?: string | null;
  varnishMaskUrl?: string | null;
  secondVarnishMaskUrl?: string | null;
  secondVarnishColor?: string | null;
  varnishColor?: string | null;
  /**
   * Pre-resolved CSS look ids (from `variantRendering` / pack.resolveCss).
   * When set, preferred over re-resolving from finish — keeps the grid foil
   * alive even if `effectPack` is briefly missing from a stale print cache.
   */
  cssFinishShaderId?: string | null;
  cssVarnishShaderId?: string | null;
  /** Style servi par la feuille de sa source, quand le catalogue en joint un. */
  cssSheet?: FoilSheetStyle | null;
  /** Kayou HR/BP sprite crop — from print lookup or playroom resolveCss. */
  lenticularGrid?: { cols: number; rows: number } | null;
  /** Kayou fixed lenticular crop profile — skips auto pixel detection. */
  lenticularCropProfile?: string | null;
  /** Kayou portrait scan gutter trim — single-face strips. */
  scanCrop?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  } | null;
  fit?: "cover" | "contain";
  tuning?: HoloTuning;
  tilt?: boolean;
  trackPointer?: boolean;
  /** Sheen drift at rest. Leave on in grids; `tilt` only controls the 3D lean. */
  idle?: boolean;
  /** Simey `--card-glow` (Radiant type colour). */
  cardGlow?: string | null;
  /**
   * CSS face rotation in quarter-turns (BREAK / TURBO). Lean is remapped into
   * card-local axes so WebGL tip matches the oriented face.
   */
  faceQuarterTurns?: 0 | 1 | 2 | 3 | null;
  /** Playroom override. Product leaves `auto`. */
  backend?: FoilBackendPreference;
  /** Fired when the artwork finishes loading (for letterbox edge bleed, etc.). */
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  className?: string;
  children?: React.ReactNode;
};

type WebglHandle = {
  ready: Promise<void>;
  setTilt: (x: number, y: number) => void;
  setLeanDegrees: (x: number, y: number) => void;
  setScrollMode: (mode: "time" | "tilt") => void;
  setDeviceGravity: (gravity: { x: number; z: number }) => void;
  /** Carte lenticulaire : quelle image la vue montre. */
  setView?: (view: { x: number; y: number }) => void;
  destroy: () => void;
};

function materialNeedsRole(
  material: FoilMaterial,
  role: "foilMask" | "varnishMask" | "secondVarnishMask",
): boolean {
  return Object.values(material.textures).some(
    (binding) => binding.role === role,
  );
}

function parseCssColor(
  color: string | null | undefined,
): readonly [number, number, number, number] | null {
  if (!color) return null;
  const hex = color.trim().replace(/^#/, "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const value = Number.parseInt(full, 16);
  return [
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
    1,
  ];
}

function CssFoilFace({
  imageUrl,
  alt,
  maskUrl,
  foilPlateUrl,
  varnishMaskUrl,
  secondVarnishMaskUrl,
  secondVarnishColor,
  varnishColor,
  finishShaderId,
  varnishShaderId,
  sheet,
  lenticularGrid,
  lenticularCropProfile,
  scanCrop,
  fit,
  tuning,
  tilt,
  trackPointer,
  lightFromParent,
  idle,
  onLoad,
  className,
  children,
  cardGlow,
}: {
  imageUrl: string;
  alt: string;
  maskUrl?: string | null;
  foilPlateUrl?: string | null;
  varnishMaskUrl?: string | null;
  secondVarnishMaskUrl?: string | null;
  secondVarnishColor?: string | null;
  varnishColor?: string | null;
  finishShaderId: string | null;
  varnishShaderId: string | null;
  sheet: FoilSheetStyle | null;
  lenticularGrid?: { cols: number; rows: number } | null;
  lenticularCropProfile?: string | null;
  scanCrop?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  } | null;
  fit?: "cover" | "contain";
  tuning?: HoloTuning;
  tilt?: boolean;
  trackPointer?: boolean;
  lightFromParent?: boolean;
  idle?: boolean;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  className?: string;
  children?: React.ReactNode;
  cardGlow?: string | null;
}) {
  return (
    <HoloCardImage
      imageUrl={imageUrl}
      alt={alt}
      maskUrl={maskUrl}
      foilPlateUrl={foilPlateUrl}
      varnishMaskUrl={varnishMaskUrl}
      secondVarnishMaskUrl={secondVarnishMaskUrl}
      secondVarnishColor={secondVarnishColor}
      varnishColor={varnishColor}
      fit={fit}
      shader={holoShader(finishShaderId)}
      varnishShader={varnishShaderFor(varnishShaderId)}
      sheet={sheet}
      lenticularGrid={lenticularGrid}
      lenticularCropProfile={lenticularCropProfile}
      scanCrop={scanCrop}
      tuning={tuning}
      tilt={tilt}
      trackPointer={trackPointer}
      lightFromParent={lightFromParent}
      idle={idle}
      cardGlow={cardGlow}
      onLoad={onLoad}
      className={className}
    >
      {children}
    </HoloCardImage>
  );
}

const NO_FOIL_CAPS: FoilCapabilities = {
  supportsWebgl2: false,
  supportsAstc: false,
  supportsS3tc: false,
  supportsS3tcSrgb: false,
};

function subscribeFoilCaps() {
  return () => {};
}

/**
 * Capabilities must be read on the client: a first render without `document`
 * (SSR) would otherwise cache `supportsWebgl2: false`.
 */
function useFoilCapabilities(): FoilCapabilities {
  return useSyncExternalStore(
    subscribeFoilCaps,
    getFoilCapabilities,
    () => NO_FOIL_CAPS,
  );
}

export function FoilCardImage({
  effectPack: effectPackId,
  printKey,
  title,
  imageUrl,
  alt,
  finish,
  sealedBag = null,
  varnishType,
  materialName,
  liveFoilMask,
  maskUrl,
  useMaskFallback = true,
  foilPlateUrl,
  varnishMaskUrl,
  secondVarnishMaskUrl,
  secondVarnishColor,
  varnishColor,
  cssFinishShaderId,
  cssVarnishShaderId,
  cssSheet,
  lenticularGrid: lenticularGridProp,
  lenticularCropProfile: lenticularCropProfileProp,
  scanCrop: scanCropProp,
  fit = "contain",
  tuning,
  tilt = true,
  trackPointer = tilt,
  backend: preference = "auto",
  idle = true,
  cardGlow = null,
  faceQuarterTurns = 0,
  onLoad,
  className,
  children,
}: FoilCardImageProps) {
  const pack = getEffectPack(effectPackId);
  const [metaReady, setMetaReady] = useState(typeof window === "undefined");

  useEffect(() => {
    let cancelled = false;
    void import("@/lib/foilMetaLoad")
      .then((m) => m.hydrateFoilMetaFromAssets())
      .finally(() => {
        if (!cancelled) setMetaReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Memoize: materialForPrint often returns a fresh object (foil_mask /
  // USESECONDTOPLAYER clones). A new identity remounts WebGL every lean tick.
  // `metaReady` re-resolves after browser foil-meta hydrate.
  const material = useMemo(() => {
    void metaReady;
    return resolveFoilCardMaterial({
      pack,
      materialName,
      finish,
      varnishType,
      secondVarnishMaskUrl,
      // Product often omits liveFoilMask; pack joins printKey → foil_mask
      // (CastAndCure / laminates) so WebGL CC layers match Live.
      foilMask: liveFoilMask,
      printKey,
      title,
    });
  }, [
    pack,
    materialName,
    finish,
    varnishType,
    secondVarnishMaskUrl,
    liveFoilMask,
    printKey,
    title,
    metaReady,
  ]);

  /** Outer bag chrome — finish `sealed` *or* an explicit bag flag (foil+bag). */
  const bagged = Boolean(sealedBag) || isSealedFinish(finish);
  /** Packaging-only: no house foil idle on the face. Foil+bag keeps a shine. */
  const packagingOnly = isSealedFinish(finish);
  const effectiveMaskUrl = packagingOnly
    ? null
    : (maskUrl ??
      (useMaskFallback ? (pack?.fallbackFoilMaskUrl ?? null) : null));
  /**
   * Un matériau qui réclame un masque n'a rien à dessiner sans lui.
   *
   * Le WebGL le refusait déjà (`foilSurfacesReady`), mais la retombée CSS,
   * elle, n'a jamais consulté le masque : elle étalait la finition sur toute
   * la carte au lieu des seules zones foilées. Mieux vaut une carte plate
   * qu'un foil au mauvais endroit — un tirage sans masque n'est pas un
   * tirage sans zones, c'est un tirage dont on ignore les zones.
   */
  const foilMaskMissing = foilLookSuppressed({
    hasMaterial: Boolean(material),
    needsFoilMask: material ? materialNeedsRole(material, "foilMask") : false,
    foilMaskUrl: effectiveMaskUrl,
  });
  const cssFinishKey = cssFinishResolveKey({
    finish,
    materialName,
    parseMaterialName: pack?.parseMaterialName,
  });
  const fromPack = pack
    ? pack.resolveCss(cssFinishKey, varnishType, {
        foilMask: liveFoilMask,
        printKey,
        title,
      })
    : { finishShaderId: null, varnishShaderId: null };
  // Prefer pack resolve (sees Live foil_mask) when it yields a look; fall back
  // to pre-resolved ids when the pack is briefly missing from a stale cache.
  // Plain leaves (`webgl: false`, Live NonFoil) must stay shader-less even if
  // a stale `finish` prop names another print's foil.
  // Shiny finish with no dedicated CSS → house flare (all TCG packs) — except
  // when the user forced Unity: then a CSS fallback must stay flat, not paint
  // house holofoil over every WebGL leaf waiting on the pool / shader.
  // Packaging-only bags stay flat; foil+bag demos keep the shine.
  const packCssId = pickFinishCssId(fromPack.finishShaderId, cssFinishShaderId);
  const forceUnity = preference === "webgl";
  const resolvedFinishShaderId =
    packagingOnly || material?.webgl === false || foilMaskMissing
      ? null
      : forceUnity && material
        ? packCssId
        : applyHouseFoilFallback(packCssId, finish);
  const cssRecipe =
    packagingOnly || material?.webgl === false || foilMaskMissing
      ? { finishShaderId: null, varnishShaderId: null, lenticularGrid: null }
      : {
          finishShaderId: resolvedFinishShaderId,
          varnishShaderId:
            fromPack.varnishShaderId ?? cssVarnishShaderId ?? null,
          lenticularGrid: lenticularGridProp ?? fromPack.lenticularGrid ?? null,
          ...((lenticularCropProfileProp ?? fromPack.lenticularCropProfile)
            ? {
                lenticularCropProfile:
                  lenticularCropProfileProp ??
                  fromPack.lenticularCropProfile ??
                  null,
              }
            : {}),
        };

  /**
   * Plusieurs images sous des lentilles : la planche a son propre rendu WebGL,
   * quel que soit le pack. Un matériau de foil y dessinerait la planche entière.
   */
  const lenticularCols = cssRecipe.lenticularGrid?.cols ?? 1;
  const lenticularRows = cssRecipe.lenticularGrid?.rows ?? 1;
  const lenticularCropProfile = cssRecipe.lenticularCropProfile ?? null;
  const lenticular = useMemo(
    () =>
      lenticularCols * lenticularRows > 1
        ? { cols: lenticularCols, rows: lenticularRows }
        : null,
    [lenticularCols, lenticularRows],
  );

  const frameRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebglHandle | null>(null);
  const tiltUniformRef = useRef<readonly [number, number]>([0, 0]);
  const leanDegreesRef = useRef<readonly [number, number]>([0, 0]);

  const foilIdentity = [
    preference,
    materialName,
    finish,
    varnishType,
    effectPackId,
    printKey,
  ].join("\0");
  const [failed, setFailed] = useState(false);
  const [failedFor, setFailedFor] = useState(foilIdentity);
  if (failedFor !== foilIdentity) {
    setFailedFor(foilIdentity);
    setFailed(false);
  }
  const [rendererReady, setRendererReady] = useState(false);
  const [isActive, setIsActive] = useState(false);

  const caps = useFoilCapabilities();
  const surfacesReady =
    lenticular !== null ||
    foilSurfacesReady({
      hasMaterial: Boolean(material),
      needsFoilMask: material ? materialNeedsRole(material, "foilMask") : false,
      foilMaskUrl: effectiveMaskUrl,
    });

  /**
   * WebGL is *desired* for this card (material + caps + preference). Visibility
   * and pool are applied separately — the frame must stay mounted whenever
   * this is true so IntersectionObserver can flip `inView`.
   *
   * Grids pass `backend="css"`; detail / fullscreen leave `auto` (WebGL with
   * CSS fallback). `material.webgl === false` (Live NonFoil) stays CSS.
   */
  const webglMaterial =
    lenticular !== null ||
    (Boolean(material) &&
      material?.webgl !== false &&
      !(effectiveMaskUrl && pack?.isCssOnlyFoilMask?.(effectiveMaskUrl)));
  const eligible =
    !failed &&
    surfacesReady &&
    selectFoilBackend({
      preference,
      supportsWebgl2: caps.supportsWebgl2,
      hasMaterial: webglMaterial,
      hasPoolSlot: true,
    }) === "webgl";

  // Place dans le pool WebGL partagé par tous les objets (ordonnanceur, ADR-048).
  const { inView, hasSlot: poolOk } = useWebglSlot(eligible, frameRef);

  const useWebgl =
    eligible &&
    inView &&
    poolOk &&
    selectFoilBackend({
      preference,
      supportsWebgl2: caps.supportsWebgl2,
      hasMaterial: webglMaterial,
      hasPoolSlot: poolOk,
    }) === "webgl";

  const deviceTilt = useDeviceTilt(FOIL_MAX_TILT_DEG, trackPointer && useWebgl);
  const { lean: deviceLean, turn: deviceTurn, acceleration } = deviceTilt;
  const isDriven = isActive || Boolean(deviceLean);

  /** Lorcana dual-frag only — Pokémon keeps one Live frag with `_Time` + light. */
  const hasTimeSibling = foilMaterialHasTimeSibling(material);
  const followsTilt =
    hasTimeSibling && tiltPhaseLawOf(material?.scene) !== null;

  const applyLean = useCallback(
    (
      lean: Lean,
      opts?: {
        engageTiltProgram?: boolean;
        glare?: number;
        /** Rotation réelle de l'appareil, quand c'est lui qui mène. */
        turn?: DeviceTilt["turn"];
        /** Balancement au repos : sa course réduite couvre toutes les images. */
        idle?: boolean;
      },
    ) => {
      // Screen lean → card-local when OrientedMediaRotator spun the face.
      const local = leanForFaceQuarterTurns(lean, faceQuarterTurns);
      const xy = tiltFromLight(local.lightX, local.lightY);
      tiltUniformRef.current = xy;
      const renderer = rendererRef.current;
      if (renderer) {
        // Dual-frag (Lorcana): hover must flip to the tilt sibling immediately.
        // Single-frag Live (Pokémon): stay on the clock — engageTilt would freeze
        // `_Time` and pose the foil under the cursor.
        if (opts?.engageTiltProgram && followsTilt) {
          renderer.setScrollMode("tilt");
        }
        renderer.setTilt(xy[0], xy[1]);
        if (lenticular) {
          renderer.setView?.(
            opts?.idle
              ? lenticularNormFromIdleLean(lenticular, local)
              : lenticularNormFromLean(lenticular, local.lightX, local.lightY),
          );
        }
      }
      // The same lean as an angle, for the shaders that rotate rather than
      // scroll. `tiltX`/`tiltY` are rotations *about* X and Y, so they land on
      // the Euler components of the same name. Tip sits *inside* the rotator,
      // so use remapped degrees (not screen-space).
      // L'appareil en main tourne vraiment : le client suit cet angle-là, pas
      // l'inclinaison que l'app dessine en retour.
      const turned = opts?.turn
        ? leanForFaceQuarterTurns({ ...lean, ...opts.turn }, faceQuarterTurns)
        : local;
      leanDegreesRef.current = [turned.tiltX, turned.tiltY];
      renderer?.setLeanDegrees(turned.tiltX, turned.tiltY);
      const frame = frameRef.current;
      if (frame) {
        frame.style.setProperty("--rotateX", `${local.tiltY}deg`);
        frame.style.setProperty("--rotateY", `${local.tiltX}deg`);
        // Foil+bag: one lean drives bag pose and face light (no second idle).
        if (bagged && !packagingOnly) {
          const face = frame.querySelector(`[${HOLO_FACE_ATTR}]`);
          if (face instanceof HTMLElement) {
            applyFoilPointerCss(face, local, opts?.glare ?? 0.66);
          }
        }
      }
    },
    [followsTilt, bagged, packagingOnly, faceQuarterTurns, lenticular],
  );

  // Physical lean follows the same `cos(t)` Time mode uses for the foil, with
  // a release blend so leaving the card is not a snap.
  // Sealed CSS faces also lean here (bag + card share one transform); plain
  // CSS foil still idles inside HoloCardImage.
  // Idle lean (shared cos(t) sweep) keeps the view-dependent foil + CSS tip
  // alive at rest; pause only while pointer/device drives, or when tip/idle are off.
  const { noteLean } = useFoilIdleLean(
    isDriven || !tilt || !idle || (!useWebgl && !bagged),
    FOIL_MAX_TILT_DEG,
    (lean, glare) => applyLean(lean, { glare, idle: true }),
    frameRef,
  );

  useEffect(() => {
    if (!useWebgl || (!lenticular && (!material || !pack))) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    setRendererReady(false);
    // Contexte repris par le navigateur : la carte repasse en CSS, pas en blanc.
    const onContextLost = () => setFailed(true);
    canvas.addEventListener("webglcontextlost", onContextLost);

    void (async () => {
      try {
        if (lenticular) {
          const [{ loadLenticularSheet }, { createLenticularRenderer }] =
            await Promise.all([
              import("@/lib/client/lenticularSheet"),
              import("@/core/render/lenticular/webglRenderer"),
            ]);
          const { image, sheet } = await loadLenticularSheet(
            imageUrl,
            lenticular,
            lenticularCropProfile,
          );
          if (cancelled) return;
          rendererRef.current = createLenticularRenderer(canvas, image, sheet, {
            reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)")
              .matches,
          });
          setRendererReady(true);
          return;
        }
        if (!material || !pack) return;
        const { createWebglFoilRenderer } =
          await import("@/core/render/foil/webgl");
        if (cancelled) return;
        const layers = pack.layerSurfaces?.(imageUrl) ?? null;
        const { fetchCatalogueFrontS3tc } =
          await import("@/core/render/foil/layerS3tc");
        const frontS3tc =
          layers?.frontS3tc ??
          (await fetchCatalogueFrontS3tc(imageUrl)) ??
          null;
        if (cancelled) return;
        const renderer = createWebglFoilRenderer(
          canvas,
          material,
          {
            artUrl: imageUrl,
            foilMaskUrl: effectiveMaskUrl,
            varnishMaskUrl,
            secondVarnishMaskUrl,
            frontUrl: layers?.frontUrl ?? null,
            frameUrl: layers?.frameUrl ?? null,
            inkUrl: layers?.inkUrl ?? null,
            middleUrl: layers?.middleUrl ?? null,
            frameTopUrl: layers?.frameTopUrl ?? null,
            costRingUrl: layers?.costRingUrl ?? null,
            badgeUrl: layers?.badgeUrl ?? null,
            holoMaskUrl: layers?.holoMaskUrl ?? null,
            frontS3tc,
            hotFoilColor: parseCssColor(varnishColor),
            secondHotFoilColor: parseCssColor(secondVarnishColor),
          },
          pack.assetBase,
        );
        if (cancelled) {
          renderer.destroy();
          return;
        }
        rendererRef.current = renderer;
        await renderer.ready;
        if (!cancelled && rendererRef.current === renderer) {
          setRendererReady(true);
        }
      } catch (err) {
        // Stay on CSS until the user switches backend / material.
        foilLog.warn("WebGL init failed", material?.fragment, err);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      canvas.removeEventListener("webglcontextlost", onContextLost);
      const renderer = rendererRef.current;
      rendererRef.current = null;
      renderer?.destroy();
      releaseDetachedCanvas(canvas);
      setRendererReady(false);
    };
  }, [
    useWebgl,
    material,
    pack,
    imageUrl,
    effectiveMaskUrl,
    varnishMaskUrl,
    secondVarnishMaskUrl,
    varnishColor,
    secondVarnishColor,
    lenticular,
    lenticularCropProfile,
  ]);

  useEffect(() => {
    if (!useWebgl) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      // Scaled to what the card is actually worth reading at — see
      // `foilRenderScale`. A grid thumbnail at x2 paid four times the fill for
      // rules text four pixels tall.
      // Une trame de lentilles agrandie par le navigateur ferait du moiré :
      // elle se dessine toujours en pixels réels.
      const ratio = window.devicePixelRatio || 1;
      const scale = lenticular
        ? Math.min(ratio, 3)
        : foilRenderScale(width, ratio);
      const nextWidth = Math.round(width * scale);
      const nextHeight = Math.round(height * scale);
      if (canvas.width === nextWidth && canvas.height === nextHeight) return;
      canvas.width = nextWidth;
      canvas.height = nextHeight;
      const [x, y] = tiltUniformRef.current;
      rendererRef.current?.setTilt(x, y);
      const [leanX, leanY] = leanDegreesRef.current;
      rendererRef.current?.setLeanDegrees(leanX, leanY);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [useWebgl, lenticular]);

  useEffect(() => {
    if (!deviceLean || isActive) return;
    noteLean(deviceLean, 0.4);
    applyLean(deviceLean, { engageTiltProgram: true, turn: deviceTurn });
  }, [deviceLean, deviceTurn, isActive, applyLean, noteLean]);

  useEffect(() => {
    if (!useWebgl || !rendererReady) return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mode = foilScrollModeForInteraction({
      isDriven,
      followsTilt,
      prefersReducedMotion: prefersReduced,
    });
    renderer.setScrollMode(mode);
    if (mode === "tilt" && prefersReduced && !isDriven) {
      renderer.setTilt(0, 0);
      renderer.setLeanDegrees(0, 0);
    }
  }, [useWebgl, rendererReady, isDriven, followsTilt]);

  useEffect(() => {
    if (!useWebgl || !rendererReady || !acceleration) return;
    rendererRef.current?.setDeviceGravity(acceleration);
  }, [useWebgl, rendererReady, acceleration]);

  const cssFace = (
    <CssFoilFace
      imageUrl={imageUrl}
      alt={alt}
      maskUrl={maskUrl}
      foilPlateUrl={foilPlateUrl}
      varnishMaskUrl={varnishMaskUrl}
      secondVarnishMaskUrl={secondVarnishMaskUrl}
      secondVarnishColor={secondVarnishColor}
      varnishColor={varnishColor}
      finishShaderId={cssRecipe.finishShaderId}
      varnishShaderId={cssRecipe.varnishShaderId}
      sheet={cssRecipe.finishShaderId ? (cssSheet ?? null) : null}
      lenticularGrid={cssRecipe.lenticularGrid}
      lenticularCropProfile={cssRecipe.lenticularCropProfile}
      scanCrop={scanCropProp}
      fit={fit}
      tuning={tuning}
      // Bagged: parent owns 3D lean + foil light (see applyLean → holo face).
      tilt={bagged ? false : tilt}
      trackPointer={bagged ? false : trackPointer}
      lightFromParent={bagged && !packagingOnly}
      idle={idle}
      cardGlow={cardGlow}
      onLoad={onLoad}
      className={eligible || bagged ? undefined : className}
    >
      {!eligible ? children : null}
    </CssFoilFace>
  );

  const onPointerMove = trackPointer
    ? (event: React.PointerEvent) => {
        const frame = frameRef.current;
        if (!frame) return;
        const rect = frame.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        setIsActive(true);
        const lean = leanFromPointer(
          ((event.clientX - rect.left) / rect.width) * 100,
          ((event.clientY - rect.top) / rect.height) * 100,
          FOIL_MAX_TILT_DEG,
        );
        noteLean(lean);
        applyLean(lean, { engageTiltProgram: true });
      }
    : undefined;

  const reset = trackPointer
    ? () => {
        setIsActive(false);
        // Idle hook eases from the last noted pose — do not snap.
      }
    : undefined;

  const ownsTiltChrome = useWebgl || bagged;
  const tiltNode = (face: ReactNode) => (
    <div
      style={
        tilt
          ? {
              transform: "rotateX(var(--rotateY)) rotateY(var(--rotateX))",
              willChange: "transform",
            }
          : undefined
      }
      className={cn(
        "relative h-full w-full rounded-[inherit]",
        // Lorcana dual-frag can ease the canvas tilt; Live / bagged follow the
        // pointer immediately (a CSS transition desynced bag lean from pose).
        tilt &&
          isDriven &&
          hasTimeSibling &&
          !bagged &&
          "transition-transform duration-200 ease-out",
      )}
    >
      {bagged ? <SealedBagOverlay side="front">{face}</SealedBagOverlay> : face}
    </div>
  );

  // No WebGL attempt: preference CSS, missing material/surfaces, or failed.
  if (!eligible) {
    if (!bagged) return cssFace;
    // Bag + art share one lean (idle + pointer). Outer chrome (shadow) rides
    // the same node so it does not float while the face tips alone.
    return (
      <div
        ref={frameRef}
        onPointerMove={onPointerMove}
        onPointerLeave={reset}
        onPointerCancel={reset}
        className={cn(
          "relative h-full w-full select-none rounded-[inherit]",
          tilt && "[perspective:900px]",
          className,
        )}
        style={
          {
            "--rotateX": "0deg",
            "--rotateY": "0deg",
          } as CSSProperties
        }
      >
        {tiltNode(cssFace)}
      </div>
    );
  }

  // Eligible: keep a stable frame for IntersectionObserver. Without this
  // wrapper, inView never flips and WebGL never starts. The plain artwork shows
  // until the canvas is ready: a grid has nothing else behind the face.
  const webglFace = (
    <div
      className={cn(
        "relative isolate h-full w-full overflow-hidden rounded-[inherit]",
        bagged ? undefined : className,
      )}
    >
      {/*
        Fill the oriented frame edge-to-edge. Aspect lives on
        OrientedMediaFrame / shelf tile — do not re-introduce aspectRatio +
        maxHeight here (that fight clips BREAK faces after rotate).

        `rounded-[inherit]` here too: the canvas asks to inherit the card
        radius, and inside a `preserve-3d` scene that own rounded box is
        the only thing that still clips it.
      */}
      <div className="relative h-full w-full rounded-[inherit]">
        <img
          src={imageUrl}
          alt={alt}
          draggable={false}
          onLoad={onLoad}
          className={cn(
            "pointer-events-none h-full w-full object-fill",
            // Une planche entière n'est pas la carte : jamais montrée telle quelle.
            (rendererReady || lenticular) && "opacity-0",
          )}
        />
        {lenticular && !rendererReady ? (
          <LenticularStripArt
            imageUrl={imageUrl}
            grid={lenticular}
            alt=""
            lenticularCropProfile={lenticularCropProfile}
            listenPointer={false}
            tilt={0}
            className="absolute inset-0 overflow-hidden rounded-[inherit]"
          />
        ) : null}
        <canvas
          ref={canvasRef}
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 h-full w-full rounded-[inherit]",
            rendererReady ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
      {children}
    </div>
  );

  return (
    <div
      ref={frameRef}
      // CSS face owns its pointer + idle; bagged / WebGL canvas need the frame
      // (canvas is pointer-events-none).
      onPointerMove={ownsTiltChrome ? onPointerMove : undefined}
      onPointerLeave={ownsTiltChrome ? reset : undefined}
      onPointerCancel={ownsTiltChrome ? reset : undefined}
      className={cn(
        "relative h-full w-full select-none rounded-[inherit]",
        ownsTiltChrome && tilt && "[perspective:900px]",
        bagged ? className : undefined,
      )}
      style={
        bagged
          ? ({
              "--rotateX": "0deg",
              "--rotateY": "0deg",
            } as CSSProperties)
          : undefined
      }
      aria-busy={useWebgl && !rendererReady ? true : undefined}
    >
      {!useWebgl ? (
        bagged ? (
          tiltNode(cssFace)
        ) : (
          <div className={cn("h-full w-full rounded-[inherit]", className)}>
            {cssFace}
          </div>
        )
      ) : (
        tiltNode(webglFace)
      )}
    </div>
  );
}
