import { bookFacts } from "@/core/enrich/facts/bookFacts";
import { catalogCoverAttachments } from "@/core/enrich/media/catalogCoverAttachments";
import { createMetadataHealthCheck, pingUrl } from "@/core/catalog/healthUtils";
import { findPricedRetailerProductAtStoredUrls } from "@/core/commerce/retailer/productLookup";
import { providerProductUrlsForKey } from "@/core/commerce/pricing/priceTypes";
import { metadataProbe, probeErrorResult } from "@/lib/dev/mappingProbe";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";

import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type {
  BarcodePriceRefreshContext,
  MetadataProviderAdapter,
} from "@/types/providerModule";
import { defineProvider } from "@/providers/shared/defineProvider";

import {
  collectFuretMappingRawKeys,
  fetchFuretByBarcode,
  fetchFuretProduct,
  resolveFuretMetadata,
  type FuretProduct,
} from "./fetch";
import { isChallengeSolverConfigured } from "@/lib/http/challengeSolver";
import {
  bookshopRefreshBarcode,
  retailerEvidence,
  pageLinkFact,
  retailerNewPriceFacts,
  retailerOffers,
  withRetailerObservations,
} from "@/providers/shared/productPage";

const PRICE_SOURCE = "Furet";
const PROVIDER_KEY = "furet";
const SAMPLE_BARCODE = "9782070360024";

export function mapFuretMetadata(
  product: FuretProduct | null,
): MetadataResult | null {
  if (!product?.title) return null;

  const facts: MetadataFact[] = [
    pageLinkFact(PROVIDER_KEY, "Furet du Nord", product.productUrl, {
      confidence: 0.68,
      priority: 34,
    }),
  ];

  facts.push(
    ...bookFacts(PROVIDER_KEY, [
      ["publisher", product.publisher, { confidence: 0.64, priority: 24 }],
      ["barcode", product.barcode, { confidence: 0.7, priority: 40 }],
      ["releaseDate", product.releaseDate, { confidence: 0.6, priority: 22 }],
    ]),
  );

  facts.push(
    ...retailerNewPriceFacts(PROVIDER_KEY, product.priceCents, {
      confidence: 0.66,
      priority: 52,
    }),
  );

  const metadata: MetadataResult = {
    title: product.title,
    authors: product.authors.length
      ? product.authors.map((name) => ({ name }))
      : undefined,
    publishers: product.publisher ? [{ name: product.publisher }] : undefined,
    pageCount: product.pageCount,
    description: product.description,
    releaseDate: product.releaseDate,
    imageUrl: product.coverUrl,
    barcode: product.barcode,
    regionalTitles: [{ region: "fr", text: product.title }],
    attachments: catalogCoverAttachments(product.coverUrl, {
      title: product.title,
      role: "fr",
      source: PROVIDER_KEY,
      sourceUrl: product.productUrl,
    }),
    facts,
    externalIds: product.barcode ? { furet: product.barcode } : undefined,
  };

  return withRetailerObservations(metadata, {
    providerId: PROVIDER_KEY,
    providerLabel: "Furet du Nord",
    sourceUrl: product.productUrl,
    evidenceSignals: retailerEvidence(Boolean(product.barcode)),
  });
}

async function refreshFuretOffers(ctx: BarcodePriceRefreshContext) {
  const barcode = bookshopRefreshBarcode(ctx);
  if (!barcode) return [];

  const product =
    (await findPricedRetailerProductAtStoredUrls(
      providerProductUrlsForKey(PROVIDER_KEY, ctx.providerProductUrls),
      barcode,
      fetchFuretProduct,
      { signal: ctx.signal },
    )) ??
    (await resolveFuretMetadata({
      barcode,
      name: ctx.primaryName,
      lookupQueries: ctx.fallbackNames,
      signal: ctx.signal,
    }));
  if (!product?.priceCents) return [];
  return retailerOffers(PRICE_SOURCE, product, {
    sourceUrl: product.productUrl,
  });
}

export const furetModule = defineProvider({
  info: {
    id: "furet",
    label: "Furet du Nord",
    types: ["books"],
    capabilities: [
      "identify",
      "cover",
      "description",
      "price",
      "people",
      "releaseDate",
      "pageCount",
    ],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    defaultLanguage: "fr",
    isRealBoxCover: true,
    coverUrlHost: "products-images.di-static.com",
    coverProvenanceRules: {
      catalog: ["products-images.di-static.com"],
    },
    remoteImageReferer: "https://www.furet.com/",
    remoteImageFallback: true,
    bookCoverPriority: "primary",
    requiresTitleAlignment: true,
    bookIsbnBootstrapSource: true,
    mappingProbeConfigHint:
      "Furet est derrière Cloudflare — définir TRAWL_URL pour les probes / scrape serveur.",
    websiteUrl: "https://www.furet.com/",
    notes:
      "Chaîne livres Nord / même stack Decitre (di-static). Recherche `/rechercher/result?q=` + fiche `/livres/…-{ean}.html`. Secondary: Flare trop lent pour le stage-1 preview.",
  },
  evidence: {
    label: "Furet",
    sourceWeight: 0.3,
  },
  createMetadataAdapter() {
    return {
      id: "furet",
      resolve: async ({ name, barcode, lookupQueries, signal }) =>
        mapFuretMetadata(
          await resolveFuretMetadata({
            name,
            barcode,
            lookupQueries,
            signal,
          }),
        ),
    } satisfies MetadataProviderAdapter;
  },
  refreshBarcodePriceOffers: refreshFuretOffers,
  healthCheck: createMetadataHealthCheck("furet", "Furet du Nord", async () => {
    const start = Date.now();
    const isUp = await pingUrl("https://www.furet.com/");
    return {
      ok: isUp,
      latency: Date.now() - start,
      error: isUp ? null : "Host unreachable",
    };
  }),
  testHandlers: {
    "furet-barcode": {
      label: "Furet du Nord - Barcode",
      kind: "metadata",
      run: (query) => fetchFuretByBarcode(query),
    },
  },
  mappingProbe: {
    sampleInput: SAMPLE_BARCODE,
    context: { name: "", barcode: SAMPLE_BARCODE, type: "books" },
  },
  runMappingProbe: async () => {
    const metadata = mapFuretMetadata(
      await resolveFuretMetadata({ barcode: SAMPLE_BARCODE }),
    );
    if (metadata) return metadataProbe(metadata);
    return probeErrorResult(
      isChallengeSolverConfigured()
        ? "No Furet listing for sample ISBN — Cloudflare/Flare may have blocked or HTML changed"
        : "No Furet listing — set TRAWL_URL (Cloudflare)",
      "empty",
    );
  },
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: "",
      barcode: SAMPLE_BARCODE,
    });
    return collectFuretMappingRawKeys(ctx.barcode || SAMPLE_BARCODE);
  },
});
