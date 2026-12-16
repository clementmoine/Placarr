import { detectPlatformKey } from "@/core/identify/query";
import {
  pickPlatformKeyFromSignals,
  type PlatformSignal,
} from "@/core/identify/platformPick";
import { containsGameClassicsKeyword } from "@/core/identify/listingTerms";
import { selectConsensusTitle } from "@/core/identify/evidence/consensusTitle";
import { cleanSearchQuery } from "@/core/enrich/search/query";
import { createGameBarcodeEnrichmentDeps } from "@/core/catalog/barcode";

import type { GameBarcodeEnrichmentDeps } from "@/types/providerModule";
import { isAbortError } from "@/lib/http/abort";
import { createLog } from "@/lib/log";

const barcodeEnrichLog = createLog("Barcode enrich");

export type { PlatformSignal } from "@/core/identify/platformPick";
export { pickPlatformKeyFromSignals } from "@/core/identify/platformPick";

export type NamedListing = {
  name: string;
  /** New/used price (cents) when the source resolved to a single product (e.g. ChasseAuxLivres). */
  priceNew?: number;
  priceUsed?: number;
  productUrl?: string;
  shippingNew?: number;
  shippingUsed?: number;
  /** Catalog category / physical format ("DVD") when the source sheet exposes it. */
  category?: string | null;
  /** Brand / label ("DISNEY JUNIOR") for shelf estimation. */
  brand?: string | null;
  /** Listing photo when the source sheet exposes one (Freakxy, …). */
  coverUrl?: string | null;
};

export type GameLookupInputs = {
  pc: { title?: string; platform?: string } | null;
  sd: {
    igdb_metadata?: {
      name?: string;
      platform?: { name?: string | null } | null;
    } | null;
  } | null;
  ice: { title?: string; platform?: string | null } | null;
  catalogTitleHint?: string | null;
  /**
   * Annonces de places de marché, un groupe par source. Aucune source n'est
   * nommée ni préférée : chaque groupe compte pour une voix, et le titre de
   * repli est celui que les annonces corroborent.
   */
  listingGroups: NamedListing[][];
  contextPlatformKey: string | null;
};

/** Poids d'une annonce dans le choix de plateforme, le même pour toute source. */
const LISTING_PLATFORM_WEIGHT = 0.9;

/**
 * Titre que les annonces corroborent entre elles (`selectConsensusTitle`) :
 * l'accord des sources, jamais le rang de l'une d'elles.
 */
function consensusListingTitle(groups: readonly NamedListing[][]): string {
  const names = groups.flat().map((listing) => listing.name);
  return selectConsensusTitle({ canonical: [], marketplace: names }) ?? "";
}

function pushListingSignals(
  listings: NamedListing[],
  candidates: string[],
  platformSignals: PlatformSignal[],
  weight: number,
  providerKey: string,
) {
  listings.forEach((listing) => {
    candidates.push(listing.name);
    platformSignals.push({ value: listing.name, weight, providerKey });
  });
}

export function buildGameLookupContext(inputs: GameLookupInputs) {
  const candidates: string[] = [];
  const productPlatformSignals: PlatformSignal[] = [];

  if (inputs.pc?.title) {
    const value = inputs.pc.platform
      ? `${inputs.pc.title} (${inputs.pc.platform})`
      : inputs.pc.title;
    candidates.push(value);
    productPlatformSignals.push({
      value,
      weight: inputs.pc.platform ? 3.5 : 1.2,
      providerKey: "referencePrice",
    });
  }
  if (inputs.sd?.igdb_metadata?.name) {
    const sdPlatform = inputs.sd.igdb_metadata.platform?.name;
    const value = sdPlatform
      ? `${inputs.sd.igdb_metadata.name} (${sdPlatform})`
      : inputs.sd.igdb_metadata.name;
    candidates.push(value);
    productPlatformSignals.push({
      value,
      weight: sdPlatform ? 1.4 : 0.8,
      providerKey: "screenDatabase",
    });
  }
  if (inputs.ice?.title) {
    const icePlatformKey = inputs.ice.platform
      ? detectPlatformKey(inputs.ice.platform)
      : null;
    const platformConflict =
      inputs.contextPlatformKey &&
      icePlatformKey &&
      icePlatformKey !== inputs.contextPlatformKey;

    if (!platformConflict) {
      const value = inputs.ice.platform
        ? `${inputs.ice.title} (${inputs.ice.platform})`
        : inputs.ice.title;
      candidates.push(value);
      productPlatformSignals.push({
        value,
        weight: inputs.ice.platform ? 2.6 : 1,
        providerKey: "catalogIce",
      });
    }
  }
  if (inputs.catalogTitleHint) {
    candidates.push(inputs.catalogTitleHint);
    if (inputs.contextPlatformKey) {
      productPlatformSignals.push({
        value: inputs.contextPlatformKey,
        weight: 2.4,
        providerKey: "catalogHint",
      });
    }
  }

  inputs.listingGroups.forEach((listings, index) => {
    pushListingSignals(
      listings,
      candidates,
      productPlatformSignals,
      LISTING_PLATFORM_WEIGHT,
      // Une voix par source, sans la nommer.
      `listings:${index}`,
    );
  });

  const detectedPlatform =
    pickPlatformKeyFromSignals(productPlatformSignals) ||
    inputs.contextPlatformKey;

  let gameTitle = "";
  if (inputs.pc?.title) gameTitle = inputs.pc.title;
  else if (inputs.sd?.igdb_metadata?.name) {
    gameTitle = inputs.sd.igdb_metadata.name;
  } else if (inputs.catalogTitleHint) gameTitle = inputs.catalogTitleHint;
  else if (inputs.ice?.title) gameTitle = inputs.ice.title;
  else gameTitle = consensusListingTitle(inputs.listingGroups);

  const hasNtscIndicator = candidates.some((candidate) =>
    /\b(ntsc|us|usa|jp|jpn|japan)\b/i.test(candidate),
  );

  return {
    candidates,
    platformSignals: productPlatformSignals,
    detectedPlatform,
    gameTitle,
    isPal: !hasNtscIndicator,
    isClassics: candidates.some(containsGameClassicsKeyword),
  };
}

export async function enrichGameBarcodeLookups(params: {
  cleanedBarcode: string;
  contextPlatformKey: string | null;
  inputs: GameLookupInputs;
  pc: unknown;
  searchLabel: "games" | "generic";
  enrichmentDeps?: GameBarcodeEnrichmentDeps;
}): Promise<{ pc: unknown; ss: unknown }> {
  const deps = params.enrichmentDeps ?? createGameBarcodeEnrichmentDeps();
  const context = buildGameLookupContext(params.inputs);
  const gameDbPlatform = context.detectedPlatform || params.contextPlatformKey;
  let pc = params.pc;

  if (
    !pc &&
    context.gameTitle &&
    gameDbPlatform &&
    deps.fetchReferencePriceByBarcode
  ) {
    try {
      barcodeEnrichLog.info(
        `Reference-price fallback for ${context.gameTitle} (pal=${context.isPal}, classics=${context.isClassics})`,
      );
      pc = await deps.fetchReferencePriceByBarcode(
        params.cleanedBarcode,
        context.gameTitle,
        gameDbPlatform,
        context.isPal,
        context.isClassics,
      );
    } catch (error) {
      barcodeEnrichLog.error(
        `Reference-price fallback failed (${params.searchLabel}):`,
        error,
      );
    }
  }

  let ss: unknown = null;
  if (gameDbPlatform && deps.fetchGameMediaByBarcode) {
    try {
      ss = await deps.fetchGameMediaByBarcode(
        context.gameTitle,
        params.cleanedBarcode,
        gameDbPlatform,
      );
    } catch (error) {
      barcodeEnrichLog.error(
        `Game media lookup failed (${params.searchLabel}):`,
        error,
      );
    }
  }

  return { pc, ss };
}

export function pickMovieTitleFromListings(
  listingGroups: readonly NamedListing[][],
): string {
  return consensusListingTitle(listingGroups);
}

/**
 * Réponse de la source de films, avec le slot où elle déclare la ranger.
 * Si la source échoue, le slot reste vide et `failed` le dit : le scan rend ce
 * que les autres ont répondu, sans passer pour complet.
 */
export async function fetchMovieForListingTitle(
  movieTitle: string,
  logLabel: string,
  enrichmentDeps?: GameBarcodeEnrichmentDeps,
): Promise<{ slot: string; hit: unknown; failed?: boolean } | null> {
  if (!movieTitle) return null;

  const deps = enrichmentDeps ?? createGameBarcodeEnrichmentDeps();
  if (!deps.fetchMovieByTitle || !deps.movieByTitleSlot) return null;

  try {
    const cleanedMovieTitle = cleanSearchQuery(movieTitle);
    if (!cleanedMovieTitle) return null;

    barcodeEnrichLog.info(
      `Movie name-database lookup (${logLabel}): "${cleanedMovieTitle}"`,
    );
    const hit = await deps.fetchMovieByTitle(cleanedMovieTitle);
    return { slot: deps.movieByTitleSlot, hit };
  } catch (error: unknown) {
    // Job annulé : la résolution s'arrête, ce n'est pas un échec de la source.
    if (isAbortError(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    barcodeEnrichLog.error(
      `Movie name-database lookup failed (${logLabel}):`,
      message,
    );
    return { slot: deps.movieByTitleSlot, hit: null, failed: true };
  }
}
