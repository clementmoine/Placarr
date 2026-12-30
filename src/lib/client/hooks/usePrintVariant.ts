"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import {
  normalizeVariantOptions,
  resolveStoredVariant,
} from "@/core/enrich/variants";
import { applyHouseFoilFallback, getEffectPack } from "@/core/render/foil";
import {
  peekPrintVariant,
  requestPrintVariant,
  subscribeToPrintVariants,
} from "@/lib/client/printVariantStore";
import type { FoilSheetStyle } from "@/core/render/foil/types";
import { isHoloShaderId } from "@/core/render/holoShaderIds";
import { isPrintRoleAssetUrl } from "@/lib/packAssetUrls";
// Packs load via `ensureEffects()` / FoilCardImage — not eagerly here.
// Full CSS look tables stay in holoShaders.ts; tiles only need `{ id }`.

/** What the provider says a printing exists as. Shape mirrors `PrintCandidate`. */
export type PrintVariantInfo = {
  finishes?: string[];
  plainFinishes?: string[];
  /** See `PrintCandidate.defaultFinish`. */
  defaultFinish?: string;
  /** Sealed PE bag when `sealed` is offered. See `PrintCandidate.sealedBag`. */
  sealedBag?: boolean | null;
  /** Effect pack id from `src/effects/<id>`. See `PrintCandidate.effectPack`. */
  effectPack?: string | null;
  /** Finish -> shader id. See `PrintCandidate.finishShaders`. */
  finishShaders?: Record<string, string>;
  /** Style de feuille par finition. Voir `PrintCandidate.finishSheets`. */
  finishSheets?: Record<string, FoilSheetStyle>;
  /** Foil mask per catalogue finish. See `PrintCandidate.finishFoilMaskUrls`. */
  finishFoilMaskUrls?: Record<string, string>;
  /** Varnish name -> shader id, and which varnish this print carries. */
  varnishShaders?: Record<string, string>;
  varnishType?: string | null;
  /** Hue the stamped coat throws. See `PrintCandidate.varnishColor`. */
  varnishColor?: string | null;
  /** A second stamped coat. See `PrintCandidate.secondVarnishMaskUrl`. */
  secondVarnishMaskUrl?: string | null;
  secondVarnishColor?: string | null;
  variantImageUrls?: Record<string, string>;
  /**
   * Catalogue face (`/assets/…/prints/s1-cl0001-fr/face` — shelf stem without
   * finish). User `/uploads/` pins still win; stale `/cards/…/art.*` item
   * covers lose to these live roles.
   */
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  foilMaskUrl?: string | null;
  varnishMaskUrl?: string | null;
  /** Print-specific back / alt face when the catalogue supplies one. */
  cardBackUrl?: string | null;
  /** Set code for set-scoped pack backs. */
  setCode?: string | null;
  /**
   * Quarters of a turn for faces that share the shelf format but sit on their
   * side (Pokémon BREAK → 1). Omit / 0 = upright.
   */
  faceQuarterTurns?: 0 | 1 | 2 | 3;
  /** Native landscape scan — swap display aspect without rotating pixels. */
  landscapeFace?: boolean;
  landscapePrint?: boolean;
  /** Kayou portrait scan gutter trim — single-face strips. */
  scanCrop?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  } | null;
  /** Kayou HR lenticular sprite grid from the catalogue index. */
  lenticularGrid?: { cols: number; rows: number } | null;
  /** Kayou fixed lenticular crop profile — skips auto pixel detection. */
  lenticularCropProfile?: string | null;
};

/**
 * Ask the provider what this printing exists as.
 *
 * Asked live rather than read from storage: `Metadata.facts` is rebuilt from
 * field evidence after every store, so a persisted copy both has to survive two
 * allow-lists and drifts when a set is corrected. The provider's index is held
 * in memory server-side, so the answer is cheap.
 *
 * Every caller shares one store, so a page of cards costs one request per media
 * type rather than one per card — see `printVariantStore`. That is why this can
 * be called from a tile: it used to be too expensive to, which is how five
 * lists of cards ended up drawing foils as plain.
 *
 * `numberingLanguage` is the copy's own (`presentItem`), set only when that
 * language numbers its cards apart: without it the answer is another card's.
 */
export function usePrintVariant(
  printKey: string | null | undefined,
  shelfType: string | null | undefined,
  numberingLanguage?: string | null,
): PrintVariantInfo | null {
  const snapshot = useCallback(
    () => peekPrintVariant(printKey, shelfType, numberingLanguage),
    [printKey, shelfType, numberingLanguage],
  );
  const info = useSyncExternalStore(
    subscribeToPrintVariants,
    snapshot,
    // Nothing is known during the server render, and a card with no effect is
    // the honest placeholder for one whose effect is not resolved yet.
    () => null,
  );

  useEffect(() => {
    requestPrintVariant(printKey, shelfType, numberingLanguage);
  }, [printKey, shelfType, numberingLanguage]);

  return info;
}

export type VariantRendering = {
  /** Artwork to show: the variant's own file when the provider has one. */
  imageUrl: string | null;
  /** Masks to composite, empty when this copy carries no effect. */
  foilMaskUrl: string | null;
  varnishMaskUrl: string | null;
  /**
   * CSS look id for FoilCardImage (`holoShader` resolves the recipe there).
   * Shelf tiles must not import the full shader tables — only the id.
   */
  shader: { id: string } | null;
  /** Varnish coat look id, same contract as {@link shader}. */
  varnish: { id: string } | null;
  /** Style servi par la feuille de sa source ; prioritaire sur `shader`. */
  sheet: FoilSheetStyle | null;
  /** Kayou HR sprite sheet — one panel at a time. */
  lenticularGrid: { cols: number; rows: number } | null;
  /** Kayou fixed lenticular crop profile — skips auto pixel detection. */
  lenticularCropProfile: string | null;
  /** Kayou portrait scan crop — single-face HR/MR/BP strips. */
  scanCrop: { left: number; top: number; right: number; bottom: number } | null;
  /** The hue that coat throws, when the provider knows it. */
  varnishColor: string | null;
  /** The second coat, on the prints that carry two. */
  secondVarnishMaskUrl: string | null;
  secondVarnishColor: string | null;
  /** Effect pack for WebGL foil *and* card-back resolve. Kept on plain finishes
   * so the pack default back still applies; null only when unknown. */
  effectPackId: string | null;
  /** Catalogue finish name for this copy. Null when plain or unknown. */
  finish: string | null;
  /**
   * Live / Unity leaf for WebGL (`PikachuFoil`, `SunPillar`, …). From
   * `finishShaders` when that value is not a CSS look id. Client packs cannot
   * open `card_foil` SQLite, so the shelf must carry the leaf this way.
   */
  materialName: string | null;
  /** Catalogue varnish type for this copy. Null when plain or absent. */
  varnishType: string | null;
};

export type VariantRenderingOptions = {
  /** Shelf grid: prefer catalogue `/prints/…/thumb` over `/face`. */
  preferThumb?: boolean;
};

function isUserPinnedCover(url: string): boolean {
  const u = url.trim();
  return u.startsWith("/uploads/") || u.startsWith("data:");
}

/**
 * Only a *stale* `/prints/…` stem is auto-upgraded to the live catalogue face
 * (Mythos stem renames, etc.). Legacy `/cards/…/art.*` Affiche picks and other
 * gallery URLs stay — otherwise Modifier l'objet looked like a no-op on the
 * fiche. Corpus Sync densifies `item.imageUrl` when the pack face moves.
 */
function isUpgradeableCatalogueCover(
  url: string,
  liveCatalogue: string | null,
): boolean {
  if (!isPrintRoleAssetUrl(url)) return false;
  if (!liveCatalogue) return false;
  return url.trim() !== liveCatalogue.trim();
}

/**
 * Face to draw: user pin → explicit item cover → finish art → live print
 * roles → leftover paths.
 */
function resolveFaceUrl(
  info: PrintVariantInfo | null,
  fallbackImageUrl: string | null,
  finish?: string | null,
  opts?: VariantRenderingOptions,
): string | null {
  const thumb = info?.thumbnailUrl?.trim() || null;
  const face = info?.imageUrl?.trim() || null;
  const catalogue = opts?.preferThumb && thumb ? thumb : (face ?? thumb);
  const fallback = fallbackImageUrl?.trim() || null;
  const finishArt =
    finish && info?.variantImageUrls?.[finish]
      ? (info.variantImageUrls[finish] ?? null)
      : null;

  if (fallback && isUserPinnedCover(fallback)) return fallback;
  if (fallback && !isUpgradeableCatalogueCover(fallback, catalogue)) {
    return fallback;
  }
  if (finishArt) return finishArt;
  if (catalogue && isPrintRoleAssetUrl(catalogue)) return catalogue;
  return fallback ?? catalogue ?? null;
}

/**
 * How a copy should be drawn, given its variant.
 *
 * A plain finish gets nothing — the point of a foil effect is that it separates
 * a foil copy from a normal one, so shimmering on both would say nothing. An
 * unrecognized variant is treated as plain rather than guessed at.
 *
 * CSS looks come from `pack.resolveCss`. Pokémon `finishShaders` often store
 * Unity leaf names (`PikachuFoil`) — those drive WebGL via {@link materialName}
 * and are also the resolveCss input (leaf → Simey/CSS recipe). Lorcana stores
 * real CSS ids there; those still feed the CSS path via `isHoloShaderId`.
 */
export function variantRendering(
  variant: string | null | undefined,
  info: PrintVariantInfo | null,
  fallbackImageUrl: string | null,
  opts?: VariantRenderingOptions,
): VariantRendering {
  const plain = {
    imageUrl: resolveFaceUrl(info, fallbackImageUrl, null, opts),
    foilMaskUrl: null,
    varnishMaskUrl: null,
    shader: null,
    varnish: null,
    sheet: null,
    lenticularGrid: null,
    lenticularCropProfile: null,
    scanCrop: null,
    varnishColor: null,
    secondVarnishMaskUrl: null,
    secondVarnishColor: null,
    effectPackId: null,
    finish: null,
    materialName: null,
    varnishType: null,
  };
  if (!info) return plain;

  const packId = info.effectPack ?? null;
  /*
    Blank variant + exactly one catalogue finish (foil-only print, e.g. JCC
    Holo): imply that finish. Multi-finish prints (Naruto normal|holo, Lorcana
    None|Silver) stay flat until the copy picks one — do not collapse onto the
    plain option via ownership helpers.

    A *stale* stored variant that the catalogue no longer offers (retail
    `normal` after a non-holo alt moved to `*-prerelease`) must not fall
    through to the sole remaining finish — that painted foil on opened bags.
  */
  const finishes = normalizeVariantOptions(info.finishes);
  const storedAttempt = Boolean(variant?.trim());
  const resolved =
    resolveStoredVariant(variant, info.finishes) ??
    (storedAttempt
      ? null
      : finishes.length === 1
        ? finishes[0]!
        : (info.defaultFinish ?? null));
  // Keep pack id even without a finish: backs (flip / skeleton) resolve from
  // the pack; foil layers stay null until a finish is known.
  if (!resolved) {
    return {
      ...plain,
      imageUrl: resolveFaceUrl(info, fallbackImageUrl, null, opts),
      effectPackId: packId,
      varnishType: info.varnishType ?? null,
    };
  }

  const isPlainFinish = (info.plainFinishes ?? []).some(
    (finish) => finish.toLowerCase() === resolved.toLowerCase(),
  );
  // Plain finish: no foil layers, but keep the pack id so the card back
  // (pack default / set / print) still resolves for flip + skeleton.
  if (isPlainFinish) {
    return {
      ...plain,
      imageUrl: resolveFaceUrl(info, fallbackImageUrl, resolved, opts),
      effectPackId: packId,
      finish: resolved,
      varnishType: info.varnishType ?? null,
    };
  }

  const finishShader = info.finishShaders?.[resolved] ?? null;
  const unityLeaf =
    finishShader && !isHoloShaderId(finishShader) ? finishShader : null;
  // Unity leaf → CSS recipe (PikachuFoil → radiantHolo). CSS id in finishShaders
  // (Lorcana) stays on the catalogue finish name for pack.resolveCss.
  const cssFinish = unityLeaf ?? resolved;

  const pack = getEffectPack(info.effectPack);
  const css = pack?.resolveCss(cssFinish, info.varnishType) ?? null;
  // Prefer pack.resolveCss. If the pack id is missing (stale session cache,
  // partial candidate), accept provider finishShaders / varnishShaders only
  // when they are real CSS look ids — never Unity material names (Pokémon).
  // Non-plain finish with no dedicated CSS → house flare (all TCG packs).
  const finishShaderId = applyHouseFoilFallback(
    css?.finishShaderId ??
      (isHoloShaderId(info.finishShaders?.[resolved])
        ? info.finishShaders![resolved]
        : null),
    resolved,
  );
  const varnishShaderId =
    css?.varnishShaderId ??
    (info.varnishType && isHoloShaderId(info.varnishShaders?.[info.varnishType])
      ? info.varnishShaders![info.varnishType]
      : null);

  const lenticularGrid = css?.lenticularGrid ?? info.lenticularGrid ?? null;
  const scanCrop = info.scanCrop ?? null;
  const lenticularPanels =
    lenticularGrid && lenticularGrid.cols * lenticularGrid.rows > 1;
  const effectiveFinishShaderId =
    lenticularPanels && (!finishShaderId || finishShaderId === "flare")
      ? "kayouLenticular"
      : finishShaderId;

  return {
    imageUrl: resolveFaceUrl(info, fallbackImageUrl, resolved, opts),
    foilMaskUrl:
      info.finishFoilMaskUrls?.[resolved] ?? info.foilMaskUrl ?? null,
    varnishMaskUrl: info.varnishMaskUrl ?? null,
    shader: effectiveFinishShaderId ? { id: effectiveFinishShaderId } : null,
    varnish: varnishShaderId ? { id: varnishShaderId } : null,
    sheet: info.finishSheets?.[resolved] ?? null,
    lenticularGrid,
    lenticularCropProfile: info.lenticularCropProfile ?? null,
    scanCrop,
    varnishColor: info.varnishColor ?? null,
    secondVarnishMaskUrl: info.secondVarnishMaskUrl ?? null,
    secondVarnishColor: info.secondVarnishColor ?? null,
    effectPackId: info.effectPack ?? null,
    finish: resolved,
    materialName: unityLeaf,
    varnishType: info.varnishType ?? null,
  };
}
