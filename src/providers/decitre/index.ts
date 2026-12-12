import { bookFacts } from "@/core/enrich/facts/bookFacts";
import { catalogCoverAttachments } from "@/core/enrich/media/catalogCoverAttachments";
import { createMetadataHealthCheck, pingUrl } from "@/core/catalog/healthUtils";
import { findPricedRetailerProductAtStoredUrls } from "@/core/commerce/retailer/productLookup";
import { providerProductUrlsForKey } from "@/core/commerce/pricing/priceTypes";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";

import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type {
  BarcodePriceRefreshContext,
  MetadataProviderAdapter,
} from "@/types/providerModule";
import { defineProvider } from "@/providers/shared/defineProvider";

import {
  fetchDecitreByBarcode,
  fetchDecitreProduct,
  resolveDecitreMetadata,
  type DecitreProduct,
} from "./fetch";
import {
  bookshopRefreshBarcode,
  pageLinkFact,
  retailerEvidence,
  retailerNewPriceFacts,
  retailerOffers,
  withRetailerObservations,
} from "@/providers/shared/productPage";

const PRICE_SOURCE = "Decitre";
const PROVIDER_KEY = "decitre";
const SAMPLE_BARCODE = "9782017321675";

function mapDecitreMetadata(
  product: DecitreProduct | null,
): MetadataResult | null {
  if (!product?.title) return null;

  const facts: MetadataFact[] = [
    pageLinkFact(PROVIDER_KEY, "Decitre", product.productUrl, {
      confidence: 0.7,
      priority: 34,
    }),
  ];

  facts.push(
    ...bookFacts(PROVIDER_KEY, [
      ["publisher", product.publisher, { confidence: 0.66, priority: 24 }],
      ["barcode", product.barcode, { confidence: 0.7, priority: 40 }],
      ["releaseDate", product.releaseDate, { confidence: 0.64, priority: 23 }],
    ]),
  );

  if (product.bookFormat) {
    facts.push({
      kind: "tag",
      label: "Format",
      value: product.bookFormat,
      source: PROVIDER_KEY,
      confidence: 0.55,
      priority: 18,
    });
  }

  for (const translator of product.translators) {
    facts.push({
      kind: "artist",
      label: "Traducteur",
      value: translator,
      source: PROVIDER_KEY,
      confidence: 0.58,
      priority: 26,
    });
  }

  facts.push(
    ...retailerNewPriceFacts(PROVIDER_KEY, product.priceCents, {
      confidence: 0.68,
      priority: 52,
    }),
  );

  const authors = product.authors.map((name) => ({ name }));

  const metadata: MetadataResult = {
    title: product.title,
    authors: authors.length > 0 ? authors : undefined,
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
    externalIds: product.barcode ? { decitre: product.barcode } : undefined,
  };

  return withRetailerObservations(metadata, {
    providerId: PROVIDER_KEY,
    providerLabel: "Decitre",
    sourceUrl: product.productUrl,
    evidenceSignals: retailerEvidence(Boolean(product.barcode)),
  });
}

async function refreshDecitreOffers(ctx: BarcodePriceRefreshContext) {
  const barcode = bookshopRefreshBarcode(ctx);
  if (!barcode) return [];

  const product =
    (await findPricedRetailerProductAtStoredUrls(
      providerProductUrlsForKey(PROVIDER_KEY, ctx.providerProductUrls),
      barcode,
      fetchDecitreProduct,
      { signal: ctx.signal },
    )) ?? (await fetchDecitreByBarcode(barcode, { signal: ctx.signal }));
  if (!product?.priceCents) return [];

  return retailerOffers(PRICE_SOURCE, product, {
    sourceUrl: product.productUrl,
    merchantName: "Decitre",
  });
}

export const decitreModule = defineProvider({
  info: {
    id: "decitre",
    label: "Decitre",
    types: ["books"],
    capabilities: [
      "identify",
      "cover",
      "description",
      "people",
      "pageCount",
      "price",
      "releaseDate",
    ],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    defaultLanguage: "fr",
    isRealBoxCover: true,
    bookCoverPriority: "primary",
    remoteImageFallback: true,
    remoteImageReferer: "https://www.decitre.fr/",
    requiresTitleAlignment: true,
    bookIsbnBootstrapSource: true,
    barcodeScopedPriceSource: true,
    coverUrlHost: "products-images.di-static.com",
    websiteUrl: "https://www.decitre.fr/",
    mappingProbeConfigHint:
      "Cloudflare challenge — TRAWL_URL requis pour probe / fetch live.",
    notes:
      "Retailer national FR (Front-Commerce). Fiche produit via JSON-LD Book + attributs HTML (EAN, pages). Recherche /search?search= ; Cloudflare → FlareSolverr. Secondary: Flare trop lent pour le stage-1 preview.",
  },
  evidence: {
    label: "Decitre",
    sourceWeight: 0.28,
    trustedRetailer: true,
  },
  createMetadataAdapter() {
    return {
      id: PROVIDER_KEY,
      async resolve(ctx) {
        return mapDecitreMetadata(await resolveDecitreMetadata(ctx));
      },
    } satisfies MetadataProviderAdapter;
  },
  healthCheck: createMetadataHealthCheck("decitre", "Decitre", async () => {
    const start = Date.now();
    const isUp = await pingUrl("https://www.decitre.fr/");
    return {
      ok: isUp,
      latency: Date.now() - start,
      error: isUp ? null : "Host unreachable",
    };
  }),
  testHandlers: {
    "decitre-metadata": {
      label: "Decitre - Metadata",
      kind: "metadata",
      run: async (query) =>
        mapDecitreMetadata(await resolveDecitreMetadata({ name: query })),
    },
    "decitre-barcode": {
      label: "Decitre - Barcode",
      kind: "metadata-barcode",
      run: async (query) =>
        mapDecitreMetadata(
          await resolveDecitreMetadata({ name: "", barcode: query }),
        ),
    },
  },
  mappingProbe: {
    sampleInput: SAMPLE_BARCODE,
    context: { name: "Ecris notre histoire", barcode: SAMPLE_BARCODE },
  },
  runMappingProbe: async () =>
    metadataProbe(
      mapDecitreMetadata(await fetchDecitreByBarcode(SAMPLE_BARCODE)),
    ),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: "Ecris notre histoire",
      barcode: SAMPLE_BARCODE,
    });
    return mappingRawKeysFromFetch(() =>
      fetchDecitreByBarcode(ctx.barcode || SAMPLE_BARCODE),
    );
  },
  refreshBarcodePriceOffers: refreshDecitreOffers,
});

export { mapDecitreMetadata };
