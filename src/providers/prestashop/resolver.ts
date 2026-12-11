import {
  acceptRetailerCatalogCandidate,
  retailerSearchHitLimit,
} from "@/core/commerce/retailer/metadataLookup";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { retailerCatalogBarcodeGate } from "@/core/commerce/retailer/productUrl";
import { normalizeBoardGamePlayerCount } from "@/core/enrich/boardGame";
import {
  makeObservationUsage,
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import { resolveGameAttachmentPlatformKey } from "@/core/enrich/media/platformKeyStamp";
import type { MetadataAdapterContext } from "@/types/providerModule";
import type {
  MetadataObservation,
  ObservationEvidenceSignal,
} from "@/types/metadataObservation";

import {
  fetchPrestashopProductPage,
  mapPrestashopSearchProduct,
  prestashopImageId,
  PrestashopAccessDeniedError,
  searchPrestashopHits,
  searchPrestashopProduct,
} from "./fetch";

import type { PrestashopProduct, PrestashopRetailerConfig } from "./types";
import { logHttpFailure } from "@/lib/http/failureLog";
import { euroFactText } from "@/lib/money/formatEuros";

const PRESTASHOP_LANGUAGE = "fr";

function buildPrestashopFacts(
  product: PrestashopProduct,
  label: string,
): MetadataFact[] {
  const facts: MetadataFact[] = [
    {
      kind: "external-link",
      label,
      value: "Voir la fiche",
      url: product.productUrl,
      source: product.source,
      confidence: 0.68,
      priority: 38,
    },
  ];

  if (product.priceCents != null && Number.isFinite(product.priceCents)) {
    facts.push({
      kind: "price",
      label: `Prix ${label}`,
      value: euroFactText(product.priceCents),
      source: product.source,
      confidence: 0.66,
      priority: 52,
    });
  }

  if (product.players) {
    facts.push({
      kind: "players",
      label: "Joueurs",
      value: normalizeBoardGamePlayerCount(product.players),
      source: product.source,
      confidence: 0.72,
      priority: 84,
    });
  }

  if (product.playtime) {
    facts.push({
      kind: "playtime",
      label: "Durée d'une partie",
      value: product.playtime,
      source: product.source,
      confidence: 0.7,
      priority: 82,
    });
  }

  if (product.ageRating) {
    facts.push({
      kind: "age-rating",
      label: "Âge recommandé",
      value: product.ageRating,
      source: product.source,
      confidence: 0.68,
      priority: 72,
    });
  }

  if (product.reference) {
    facts.push({
      kind: "identifier",
      label: "Référence",
      value: product.reference,
      source: product.source,
      confidence: 0.58,
      priority: 32,
    });
  }

  return facts;
}

function buildPrestashopObservations(
  product: PrestashopProduct,
  label: string,
  metadata: MetadataResult,
): MetadataObservation[] {
  const evidenceSignals: ObservationEvidenceSignal[] = ["structured_data"];
  const mappedObservations = observationsFromMetadataResult(metadata, {
    providerId: product.source,
    providerLabel: label,
    sourceDocumentRole: "catalog_product",
    sourceUrl: product.productUrl,
    evidenceSignals,
    titleRole: "catalog_title",
    aliasRole: "provider_grouped_alias",
    imageRole: "cover_front",
    factRole: "structured_fact",
    language: PRESTASHOP_LANGUAGE,
  });
  const observations: MetadataObservation[] = [];
  for (const observation of mappedObservations) {
    if (
      observation.kind === "image" &&
      observation.type !== "cover" &&
      observation.role === "cover_front"
    ) {
      observations.push({
        ...observation,
        role: "gallery_image",
      });
      continue;
    }
    observations.push(observation);
  }

  if (product.priceCents != null && Number.isFinite(product.priceCents)) {
    observations.push({
      kind: "offer",
      role: "retail_offer",
      priceCents: product.priceCents,
      currency: "EUR",
      provenance: {
        providerId: product.source,
        providerLabel: label,
        sourceDocumentRole: "offer",
        sourceUrl: product.productUrl,
        evidenceSignals,
      },
      usage: makeObservationUsage({
        displayCandidate: false,
        searchAlias: "none",
        evidence: "weak",
      }),
    });
  }

  if (metadata.barcode) {
    observations.push({
      kind: "external-id",
      role: "barcode",
      idKind: "ean13",
      value: metadata.barcode,
      provenance: {
        providerId: product.source,
        providerLabel: label,
        sourceDocumentRole: "catalog_product",
        sourceUrl: product.productUrl,
        evidenceSignals,
      },
      usage: makeObservationUsage({
        evidence: "strong",
      }),
    });
  }

  return observations;
}

export function mapPrestashopMetadata(
  product: PrestashopProduct,
  label: string,
  galleryImages: string[] = [],
  _context?: { shelfName?: string | null },
): MetadataResult {
  const coverId = prestashopImageId(product.imageUrl);
  const platformKey = resolveGameAttachmentPlatformKey({
    title: product.title,
    productUrl: product.productUrl,
    imageUrl: product.imageUrl,
  });
  const attachments: MetadataAttachment[] = [];
  if (product.imageUrl) {
    attachments.push({
      type: "cover",
      url: product.imageUrl,
      role: PRESTASHOP_LANGUAGE,
      source: product.source,
      ...(platformKey ? { platformKey } : {}),
    });
  }
  for (const url of galleryImages) {
    // La couverture est déjà ajoutée ; on évite de la redupliquer.
    if (prestashopImageId(url) === coverId) continue;
    attachments.push({
      type: "image",
      url,
      role: PRESTASHOP_LANGUAGE,
      source: product.source,
      ...(platformKey ? { platformKey } : {}),
    });
  }

  const metadata: MetadataResult = {
    title: product.title,
    platformKey: platformKey || undefined,
    description: product.description,
    imageUrl: product.imageUrl,
    barcode: normalizeProductBarcode(product.barcode),
    releaseDate: product.releaseDate,
    regionalTitles: product.title
      ? [{ region: PRESTASHOP_LANGUAGE, text: product.title }]
      : undefined,
    publishers: product.manufacturer
      ? [{ name: product.manufacturer }]
      : undefined,
    attachments: attachments.length > 0 ? attachments : undefined,
    facts: buildPrestashopFacts(product, label),
  };
  return {
    ...metadata,
    observations: buildPrestashopObservations(product, label, metadata),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

async function acceptPrestashopCatalogProduct(
  config: PrestashopRetailerConfig,
  product: PrestashopProduct,
  requestedName: string,
  normalizedBarcode: string | null,
  input: {
    searchQuery?: string;
    shelfName?: string | null;
    shelfType?: string | null;
  },
): Promise<MetadataResult | null> {
  if (!product.title) return null;

  const gate = retailerCatalogBarcodeGate({
    productUrl: product.productUrl,
    productBarcode: product.barcode,
    itemBarcode: normalizedBarcode,
  });

  if (gate.barcodeContradicted || gate.urlBarcodeConflicts) return null;
  if (normalizedBarcode && !gate.catalogBarcodeConfirmed) return null;

  if (
    !acceptRetailerCatalogCandidate({
      requestedName,
      searchQuery: input.searchQuery,
      shelfName: input.shelfName,
      shelfType: input.shelfType,
      catalogTitle: product.title,
      barcodeConfirmed: gate.catalogBarcodeConfirmed,
      trustConfirmedProductBarcode: true,
      itemBarcode: normalizedBarcode,
    })
  ) {
    return null;
  }

  const page = await fetchPrestashopProductPage(product.productUrl);
  // Description courte vide (fréquent) : la description longue de la page.
  const withDescription = product.description
    ? product
    : { ...product, description: page.description };
  return mapPrestashopMetadata(withDescription, config.label, page.gallery, {
    shelfName: input.shelfName,
  });
}

export function createPrestashopResolver(config: PrestashopRetailerConfig) {
  return async function fetchFromPrestashopRetailer(
    ctx: MetadataAdapterContext,
  ): Promise<MetadataResult | null> {
    const requestedName = ctx.name.trim();
    const normalizedBarcode = normalizeProductBarcode(ctx.barcode);
    const queries =
      ctx.lookupQueries && ctx.lookupQueries.length > 0
        ? ctx.lookupQueries
        : [requestedName].filter(Boolean);
    if (queries.length === 0 && !normalizedBarcode) return null;

    try {
      const seenProductKeys = new Set<string>();

      const tryProduct = async (
        product: PrestashopProduct | null,
        input: {
          searchQuery?: string;
          shelfName?: string | null;
          shelfType?: string | null;
        },
      ): Promise<MetadataResult | null> => {
        if (!product?.title) return null;
        const key =
          product.productUrl || product.title.trim().toLowerCase() || "";
        if (!key || seenProductKeys.has(key)) return null;
        seenProductKeys.add(key);
        return acceptPrestashopCatalogProduct(
          config,
          product,
          requestedName,
          normalizedBarcode,
          input,
        );
      };

      if (normalizedBarcode) {
        const fromSearch = await searchPrestashopProduct(
          config,
          requestedName,
          normalizedBarcode,
          queries,
        );
        const searchResult = await tryProduct(fromSearch, {
          shelfName: ctx.shelfName,
          shelfType: ctx.type,
        });
        if (searchResult) return searchResult;

        const barcodeHitLimit = retailerSearchHitLimit({
          requestedName,
          searchQuery: requestedName,
          shelfName: ctx.shelfName,
        });
        const barcodeHits = (
          await searchPrestashopHits(config, normalizedBarcode)
        ).slice(0, barcodeHitLimit);

        for (const hit of barcodeHits) {
          const mapped = mapPrestashopSearchProduct(config, hit);
          const result = await tryProduct(mapped, {
            shelfName: ctx.shelfName,
            shelfType: ctx.type,
          });
          if (result) return result;
        }
      }

      for (const query of queries) {
        if (!query) continue;

        const hitLimit = retailerSearchHitLimit({
          requestedName,
          searchQuery: query,
          shelfName: ctx.shelfName,
        });
        const hits = (await searchPrestashopHits(config, query)).slice(
          0,
          hitLimit,
        );

        for (const hit of hits) {
          const product = mapPrestashopSearchProduct(config, hit);
          const result = await tryProduct(product, {
            searchQuery: query,
            shelfName: ctx.shelfName,
            shelfType: ctx.type,
          });
          if (result) return result;
        }
      }

      return null;
    } catch (error) {
      if (error instanceof PrestashopAccessDeniedError) throw error;
      logHttpFailure(`[${config.label}] Metadata lookup failed`, error);
      return null;
    }
  };
}

export { buildPrestashopFacts };
