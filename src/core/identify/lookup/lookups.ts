import {
  enrichGameBarcodeLookups,
  fetchMovieForListingTitle,
  pickMovieTitleFromListings,
} from "@/core/identify/gameLookup";
import {
  buildBarcodeRecordEnrichmentDeps,
  isBarcodeRecordSlimMode,
  resolveBarcodeLookupTasks,
} from "@/core/identify/lookup/recordMode";
import {
  asLeDenicheurHit,
  asMetadataHit,
  asNamedListings,
  asPriceChartingHit,
  asScanDexHit,
  asICollectHit,
  catalogIceBarcodeHit,
  CORE_BARCODE_LOOKUP_SLOT_DEFAULTS,
  collectRetailerBarcodeHits,
  createEmptyBarcodeLookupPayload,
  namedListingGroups,
  type BarcodeLookupPayload,
} from "@/core/identify/lookup/payload";
import type { PriceChartingMetadata } from "@/core/identify/lookup/providerTypes";
import type { BarcodeLookupTaskBuilder } from "@/core/catalog/barcode";
import { scrapeCatalogRetailerLookupEntries } from "@/core/catalog/catalog";
import type { BarcodeLookupType } from "@/types/providerModule";
import { barcodeLookupSlotDefaults } from "@/core/catalog/barcodePrices";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const recordStepLog = createLog("record step");

type BarcodeLookupTaskBuilders = Record<
  BarcodeLookupType,
  BarcodeLookupTaskBuilder
>;

type MappedLookups = {
  payload: BarcodeLookupPayload;
  catalogTitleHint: string | null;
};

/**
 * Slots que le mapping par type ne lit pas, dont tous ceux qu'un provider
 * déclare lui-même (`declare module … BarcodeLookupSlots`). Le core ne les
 * nomme pas, il les reconnaît à leur valeur vide :
 * - une liste : slot d'annonces, n'y entrent que des annonces nommées ;
 * - `null` : slot objet, n'y entre qu'une réponse titrée.
 */
function assignProviderOwnedSlots(
  payload: BarcodeLookupPayload,
  lookups: Record<string, unknown>,
  read: Set<string>,
): void {
  const defaults = barcodeLookupSlotDefaults() as Record<string, unknown>;
  const slots = payload as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(lookups)) {
    if (read.has(key) || !(key in defaults) || value == null) continue;
    if (Array.isArray(slots[key])) slots[key] = asNamedListings(value);
    // Un slot du core a sa propre forme, pas forcément titrée.
    else if (key in CORE_BARCODE_LOOKUP_SLOT_DEFAULTS) slots[key] = value;
    else slots[key] = asMetadataHit(value);
  }
}

/**
 * Résultats des tâches → payload, sans appel réseau. Rejoué à chaque vague de
 * réponses (scan progressif) puis une dernière fois quand tout est arrivé ;
 * une source qui n'a pas encore répondu laisse son slot vide.
 */
export function mapBarcodeLookups(
  type: string | null,
  lookups: Record<string, unknown>,
  contextPlatformKey: string | null,
): MappedLookups {
  const payload = createEmptyBarcodeLookupPayload(barcodeLookupSlotDefaults());
  const read = new Set<string>(
    scrapeCatalogRetailerLookupEntries().map((entry) => entry.lookupKey),
  );
  // Lecture suivie : chaque slot lu par le mapping du type est noté, les
  // autres (déclarés par un provider) sont rangés par leur forme à la fin.
  const seen = new Proxy(lookups, {
    get(target, key) {
      if (typeof key === "string") read.add(key);
      return target[key as string];
    },
  }) as Record<string, unknown>;
  let catalogTitleHint: string | null = null;
  const ice = () => {
    const iceCatalog = catalogIceBarcodeHit(
      asICollectHit(seen.ice),
      contextPlatformKey,
    );
    catalogTitleHint = iceCatalog.catalogTitleHint;
    return iceCatalog.ice;
  };

  if (type === "games" || type === "hardware") {
    payload.pc = asPriceChartingHit(seen.pc);
    payload.ice = ice();
    payload.calJeuxVideo = asNamedListings(seen.cal);
    if (type === "games") payload.sd = asScanDexHit(seen.sd);
    payload.amc = asNamedListings(seen.amc);
    payload.leDenicheur = asLeDenicheurHit(seen.leDenicheur);
    payload.retailers = collectRetailerBarcodeHits(lookups);
  } else if (type === "books") {
    payload.ol = asMetadataHit(seen.ol);
    payload.calFr = asNamedListings(seen.cal);
    payload.amc = asNamedListings(seen.amc);
    payload.leDenicheur = asLeDenicheurHit(seen.leDenicheur);
  } else if (type === "musics") {
    payload.mb = asMetadataHit(seen.mb);
    payload.calMusic = asNamedListings(seen.cal);
    payload.amc = asNamedListings(seen.amc);
    payload.leDenicheur = asLeDenicheurHit(seen.leDenicheur);
  } else if (type === "movies") {
    payload.calDvd = asNamedListings(seen.cal);
    payload.amc = asNamedListings(seen.amc);
    payload.leDenicheur = asLeDenicheurHit(seen.leDenicheur);
  } else if (type === "boardgames") {
    payload.sd = asScanDexHit(seen.sd);
    payload.calToys = asNamedListings(seen.cal);
    payload.amc = asNamedListings(seen.amc);
    payload.leDenicheur = asLeDenicheurHit(seen.leDenicheur);
    payload.retailers = collectRetailerBarcodeHits(lookups);
  } else if (type === "tcg" || type === "toys") {
    // Pas encore de chemin code-barres spécialisé : vide honnête.
    return { payload, catalogTitleHint };
  } else {
    payload.ol = asMetadataHit(seen.ol);
    payload.pc = asPriceChartingHit(seen.pc);
    payload.ice = ice();
    payload.calGeneric = asNamedListings(seen.cal);
    payload.sd = asScanDexHit(seen.sd);
    payload.amc = asNamedListings(seen.amc);
    payload.leDenicheur = asLeDenicheurHit(seen.leDenicheur);
    // Board-game retailers, in parity with the video-game stack above, so a
    // board game scanned without a type has a trusted source and is not
    // misclassified as "games". Retailers are routed by their declared types.
    payload.retailers = collectRetailerBarcodeHits(lookups);
  }
  assignProviderOwnedSlots(payload, lookups, read);
  return { payload, catalogTitleHint };
}

function lookupTasksFor(
  type: string | null,
  taskBuilders: BarcodeLookupTaskBuilders,
  cleanedBarcode: string,
  contextPlatformKey: string | null,
): Record<string, Promise<unknown>> | null {
  if (type === "tcg" || type === "toys") return null;
  if (type === "games") {
    return taskBuilders.games({
      barcode: cleanedBarcode,
      platformKey: contextPlatformKey,
    });
  }
  if (
    type === "books" ||
    type === "musics" ||
    type === "movies" ||
    type === "boardgames" ||
    type === "hardware"
  ) {
    return taskBuilders[type]({ barcode: cleanedBarcode });
  }
  return taskBuilders.generic({ barcode: cleanedBarcode });
}

/** Film trouvé par le titre des annonces, rangé dans le slot de sa source. */
async function assignMovieForListingTitle(
  payload: BarcodeLookupPayload,
  logLabel: string,
  onIncomplete?: () => void,
): Promise<void> {
  const found = await fetchMovieForListingTitle(
    pickMovieTitleFromListings(namedListingGroups(payload)),
    logLabel,
  );
  if (!found) return;
  if (found.failed) onIncomplete?.();
  Object.assign(payload, { [found.slot]: asMetadataHit(found.hit) });
}

/** Étapes qui demandent tout ce qui est arrivé (recherches secondaires). */
async function finishBarcodeLookups(
  type: string | null,
  mapped: MappedLookups,
  cleanedBarcode: string,
  contextPlatformKey: string | null,
  onIncomplete?: () => void,
): Promise<BarcodeLookupPayload> {
  const { payload, catalogTitleHint } = mapped;
  // Jeux, et le chemin générique (sans type ou type inconnu).
  if (type === "games" || type === null || !KNOWN_TYPES.has(type)) {
    const generic = type !== "games";
    const enriched = await enrichGameBarcodeLookups({
      cleanedBarcode,
      contextPlatformKey,
      pc: payload.pc,
      searchLabel: generic ? "generic" : "games",
      inputs: buildGameLookupInputs(
        payload,
        contextPlatformKey,
        catalogTitleHint,
      ),
      enrichmentDeps: buildBarcodeRecordEnrichmentDeps(),
    });
    payload.pc = enriched.pc as PriceChartingMetadata | null;
    if (isBarcodeRecordSlimMode()) {
      if (generic) payload.ss = null;
      return payload;
    }
    payload.ss = asMetadataHit(enriched.ss);
    if (generic) {
      await assignMovieForListingTitle(payload, "Generic Lookup", onIncomplete);
    }
    return payload;
  }
  if (type === "movies" && !isBarcodeRecordSlimMode()) {
    await assignMovieForListingTitle(payload, "Movie Lookup", onIncomplete);
  }
  return payload;
}

const KNOWN_TYPES = new Set([
  "games",
  "books",
  "musics",
  "movies",
  "boardgames",
  "hardware",
  "tcg",
  "toys",
]);

export async function runBarcodeLookups(params: {
  cleanedBarcode: string;
  type: string | null;
  contextPlatformKey: string | null;
  taskBuilders: BarcodeLookupTaskBuilders;
  /**
   * Scan progressif : payload partiel à chaque source qui répond (sans les
   * recherches secondaires, faites à la fin).
   */
  onPartialPayload?: (payload: BarcodeLookupPayload) => void;
  /**
   * La recherche de film par titre a échoué : le payload est bon à rendre, pas
   * à garder. Les tâches principales n'en préviennent pas — une source lente
   * parmi toutes est courante, rien ne serait plus jamais gardé.
   */
  onIncomplete?: () => void;
}): Promise<BarcodeLookupPayload> {
  const {
    cleanedBarcode,
    type,
    contextPlatformKey,
    taskBuilders,
    onPartialPayload,
    onIncomplete,
  } = params;
  const tasks = lookupTasksFor(
    type,
    taskBuilders,
    cleanedBarcode,
    contextPlatformKey,
  );
  if (!tasks) {
    return createEmptyBarcodeLookupPayload(barcodeLookupSlotDefaults());
  }
  const lookups = await resolveBarcodeLookupTasks(
    tasks,
    onPartialPayload
      ? (settledSoFar) =>
          onPartialPayload(
            mapBarcodeLookups(type, settledSoFar, contextPlatformKey).payload,
          )
      : undefined,
  );
  if (readEnv("RECORD") && type === "games") {
    recordStepLog.info("lookups:tasks-settled");
  }
  return finishBarcodeLookups(
    type,
    mapBarcodeLookups(type, lookups, contextPlatformKey),
    cleanedBarcode,
    contextPlatformKey,
    onIncomplete,
  );
}

function buildGameLookupInputs(
  payload: BarcodeLookupPayload,
  contextPlatformKey: string | null,
  catalogTitleHint: string | null = null,
) {
  return {
    pc: payload.pc,
    sd: payload.sd,
    ice: payload.ice,
    catalogTitleHint,
    listingGroups: namedListingGroups(payload),
    contextPlatformKey,
  };
}
