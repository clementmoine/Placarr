import {
  acceptRetailerCatalogCandidate,
  retailerListingHitWorthOpening,
  retailerSearchHitLimit,
} from "@/core/commerce/retailer/metadataLookup";
import {
  barcodesEquivalent,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import {
  retailerProductBarcodeConfirmed,
  retailerProductUrlBarcodeConflicts,
} from "@/core/commerce/retailer/productUrl";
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
import type { MetadataAdapterContext } from "@/types/providerModule";
import type {
  MetadataObservation,
  ObservationEvidenceSignal,
} from "@/types/metadataObservation";
import { logHttpFailure } from "@/lib/http/failureLog";
import { euroFactText } from "@/lib/money/formatEuros";

type RetailerIdentity = { id: string; label: string };

type RetailerCatalogueProduct = {
  productUrl: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  images?: readonly string[];
  barcode?: string;
  priceCents?: number;
  listingTitles?: string[];
};

type RetailerCatalogueAdapter<
  P extends RetailerCatalogueProduct = RetailerCatalogueProduct,
> = RetailerIdentity & {
  search: (
    query: string,
    barcode: string | null,
    limit: number,
  ) => Promise<readonly { url: string; title?: string }[]>;
  fetchProduct: (url: string) => Promise<P>;
  listingLabel?: (url: string) => string | null;
  useSearchResultTitle?: boolean;
  /**
   * La recherche par code-barres de la source ne rend que des fiches de ce
   * code : une fiche qui n'affiche pas de code-barres est alors confirmée.
   */
  barcodeSearchConfirms?: boolean;
  /** Fiche → résultat ; défaut : fiche revendeur générique. */
  map?: (product: P) => MetadataResult;
};

const CATALOGUE_REGION = "fr";

function buildRetailerProductFacts(
  retailer: RetailerIdentity,
  product: RetailerCatalogueProduct,
): MetadataFact[] {
  const facts: MetadataFact[] = [
    {
      kind: "external-link",
      label: retailer.label,
      value: "Voir la fiche",
      url: product.productUrl,
      source: retailer.id,
      confidence: 0.72,
      priority: 40,
    },
  ];

  if (product.priceCents != null && Number.isFinite(product.priceCents)) {
    facts.push({
      kind: "price",
      label: `Prix ${retailer.label}`,
      value: euroFactText(product.priceCents),
      source: retailer.id,
      confidence: 0.66,
      priority: 54,
    });
  }

  return facts;
}

function buildRetailerProductAttachments(
  retailer: RetailerIdentity,
  product: RetailerCatalogueProduct,
): MetadataAttachment[] | undefined {
  const urls = product.images?.length
    ? product.images
    : product.imageUrl
      ? [product.imageUrl]
      : [];
  if (urls.length === 0) return undefined;

  return urls.map((url, index) => ({
    type: "cover",
    url,
    role: CATALOGUE_REGION,
    source: retailer.id,
    ...(index === 0 ? {} : { label: product.title }),
  }));
}

function buildRetailerProductObservations(
  retailer: RetailerIdentity,
  product: RetailerCatalogueProduct,
  metadata: MetadataResult,
): MetadataObservation[] {
  const evidenceSignals: ObservationEvidenceSignal[] = ["structured_data"];
  if (metadata.barcode) evidenceSignals.push("barcode_match");

  const observations = observationsFromMetadataResult(metadata, {
    providerId: retailer.id,
    providerLabel: retailer.label,
    sourceDocumentRole: "catalog_product",
    sourceUrl: product.productUrl,
    evidenceSignals,
    titleRole: "catalog_title",
    aliasRole: "provider_grouped_alias",
    imageRole: "cover_front",
    factRole: "structured_fact",
    language: CATALOGUE_REGION,
  });

  if (product.priceCents != null && Number.isFinite(product.priceCents)) {
    observations.push({
      kind: "offer",
      role: "price_snapshot",
      priceCents: product.priceCents,
      currency: "EUR",
      provenance: {
        providerId: retailer.id,
        providerLabel: retailer.label,
        sourceDocumentRole: "offer",
        sourceUrl: product.productUrl,
        evidenceSignals: ["structured_data"],
      },
      usage: makeObservationUsage({
        evidence: "weak",
        searchAlias: "none",
        displayCandidate: false,
      }),
    });
  }

  return observations;
}

export function mapRetailerCatalogueProduct(
  retailer: RetailerIdentity,
  product: RetailerCatalogueProduct,
): MetadataResult {
  const metadata: MetadataResult = {
    title: product.title,
    description: product.description,
    imageUrl: product.imageUrl,
    barcode: normalizeProductBarcode(product.barcode),
    regionalTitles: product.title
      ? [{ region: CATALOGUE_REGION, text: product.title }]
      : undefined,
    attachments: buildRetailerProductAttachments(retailer, product),
    facts: buildRetailerProductFacts(retailer, product),
  };

  return {
    ...metadata,
    observations: buildRetailerProductObservations(retailer, product, metadata),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

export function createRetailerCatalogueResolver<
  P extends RetailerCatalogueProduct = RetailerCatalogueProduct,
>(retailer: RetailerCatalogueAdapter<P>) {
  return async function fetchRetailerCatalogue(
    ctx: MetadataAdapterContext,
  ): Promise<MetadataResult | null> {
    const requestedName = ctx.name.trim();
    const normalizedBarcode = normalizeProductBarcode(ctx.barcode);
    const baseQueries =
      ctx.lookupQueries && ctx.lookupQueries.length > 0
        ? ctx.lookupQueries
        : [requestedName].filter(Boolean);
    const queries =
      baseQueries.length > 0 ? baseQueries : normalizedBarcode ? [""] : [];
    if (queries.length === 0 && !normalizedBarcode) return null;

    try {
      const seenUrls = new Set<string>();

      for (const query of queries) {
        if (!query && !normalizedBarcode) continue;

        const hitLimit = retailerSearchHitLimit({
          requestedName,
          searchQuery: query,
          shelfName: ctx.shelfName,
        });

        const hits = await retailer.search(query, normalizedBarcode, hitLimit);
        for (const hit of hits) {
          if (seenUrls.has(hit.url)) continue;
          if (
            !normalizedBarcode &&
            retailer.listingLabel &&
            !retailerListingHitWorthOpening({
              requestedName,
              searchQuery: query,
              shelfName: ctx.shelfName,
              listingLabel: retailer.listingLabel(hit.url),
            })
          ) {
            continue;
          }
          seenUrls.add(hit.url);

          let product: P;
          try {
            product = await retailer.fetchProduct(hit.url);
          } catch {
            continue;
          }
          const title = product.title;
          if (!title) continue;

          const resolvedBarcode = normalizeProductBarcode(product.barcode);
          const urlBarcodeConfirmed = retailerProductBarcodeConfirmed(
            hit.url,
            resolvedBarcode,
            normalizedBarcode,
          );
          const matchingProductBarcode =
            !!normalizedBarcode &&
            !!resolvedBarcode &&
            barcodesEquivalent(resolvedBarcode, normalizedBarcode);
          if (normalizedBarcode && resolvedBarcode && !matchingProductBarcode) {
            continue;
          }
          const catalogBarcodeConfirmed =
            matchingProductBarcode ||
            urlBarcodeConfirmed ||
            (!!normalizedBarcode &&
              !resolvedBarcode &&
              !!retailer.barcodeSearchConfirms);

          if (
            normalizedBarcode &&
            retailerProductUrlBarcodeConflicts(hit.url, normalizedBarcode)
          ) {
            continue;
          }

          if (normalizedBarcode && !catalogBarcodeConfirmed) continue;

          const listingTitle = retailer.useSearchResultTitle
            ? hit.title
            : undefined;
          const listingTitles = listingTitle
            ? [...(product.listingTitles ?? []), listingTitle]
            : product.listingTitles;

          if (
            !acceptRetailerCatalogCandidate({
              requestedName,
              searchQuery: query,
              shelfName: ctx.shelfName,
              catalogTitle: title,
              catalogAliases: listingTitles,
              barcodeConfirmed: catalogBarcodeConfirmed,
              trustConfirmedProductBarcode: true,
              itemBarcode: normalizedBarcode,
            })
          ) {
            continue;
          }

          const accepted: P = {
            ...product,
            listingTitles,
            barcode: product.barcode || normalizedBarcode || undefined,
          };
          return retailer.map
            ? retailer.map(accepted)
            : mapRetailerCatalogueProduct(retailer, accepted);
        }
      }

      return null;
    } catch (error) {
      logHttpFailure(`[${retailer.label}] Metadata lookup failed`, error);
      return null;
    }
  };
}
