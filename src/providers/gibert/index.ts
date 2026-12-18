import { bookFacts } from "@/core/enrich/facts/bookFacts";
import { catalogCoverAttachments } from "@/core/enrich/media/catalogCoverAttachments";
import { createMetadataHealthCheck, pingUrl } from "@/core/catalog/healthUtils";
import { providerProductUrlsForKey } from "@/core/commerce/pricing/priceTypes";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";
import { throwIfAborted } from "@/lib/http/abort";

import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type {
  BarcodePriceRefreshContext,
  MetadataProviderAdapter,
} from "@/types/providerModule";
import { defineProvider } from "@/providers/shared/defineProvider";

import {
  collectGibertMappingRawKeys,
  fetchGibertProduct,
  resolveGibertMetadata,
  type GibertProduct,
} from "./fetch";
import { euroFactText } from "@/lib/money/formatEuros";
import {
  bookshopRefreshBarcode,
  retailerEvidence,
  pageLinkFact,
  retailerOffers,
  withRetailerObservations,
} from "@/providers/shared/productPage";

const PROVIDER_KEY = "gibert";
const PRICE_SOURCE = "Gibert";
const SAMPLE_BARCODE = "9782070360024";

export function mapGibertMetadata(
  product: GibertProduct | null,
): MetadataResult | null {
  if (!product?.title) return null;

  const facts: MetadataFact[] = [
    pageLinkFact(PROVIDER_KEY, "Gibert", product.productUrl, {
      confidence: 0.68,
      priority: 34,
    }),
  ];

  facts.push(
    ...bookFacts(PROVIDER_KEY, [
      ["publisher", product.publisher, { confidence: 0.62, priority: 24 }],
      ["barcode", product.barcode, { confidence: 0.7, priority: 40 }],
      ["releaseDate", product.releaseDate, { confidence: 0.58, priority: 22 }],
    ]),
  );

  if (product.priceCents) {
    facts.push({
      kind: "price",
      label: product.condition === "used" ? "Occasion" : "Neuf",
      value: euroFactText(product.priceCents),
      source: PROVIDER_KEY,
      confidence: 0.66,
      priority: 52,
    });
  }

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
    externalIds: product.barcode ? { gibert: product.barcode } : undefined,
  };

  return withRetailerObservations(metadata, {
    providerId: PROVIDER_KEY,
    providerLabel: "Gibert",
    sourceUrl: product.productUrl,
    evidenceSignals: retailerEvidence(Boolean(product.barcode)),
  });
}

async function refreshGibertOffers(ctx: BarcodePriceRefreshContext) {
  const barcode = bookshopRefreshBarcode(ctx);
  if (!barcode) return [];

  const existingUrls = providerProductUrlsForKey(
    PROVIDER_KEY,
    ctx.providerProductUrls,
  );
  for (const url of existingUrls) {
    const product = await fetchGibertProduct(url);
    if (product?.priceCents && product.barcode === barcode) {
      return retailerOffers(PRICE_SOURCE, product, {
        sourceUrl: product.productUrl,
        condition: product.condition === "used" ? "used" : "new",
      });
    }
  }

  const product = await resolveGibertMetadata({
    barcode,
    name: ctx.primaryName,
    lookupQueries: ctx.fallbackNames,
  });
  if (!product?.priceCents) return [];
  return retailerOffers(PRICE_SOURCE, product, {
    sourceUrl: product.productUrl,
    condition: product.condition === "used" ? "used" : "new",
  });
}

export const gibertModule = defineProvider({
  info: {
    id: "gibert",
    label: "Gibert",
    types: ["books"],
    capabilities: [
      "identify",
      "cover",
      "description",
      "people",
      "price",
      "pageCount",
      "releaseDate",
    ],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    defaultLanguage: "fr",
    isRealBoxCover: true,
    coverUrlHost: "media.gibert.com",
    remoteImageReferer: "https://www.gibert.com/",
    remoteImageFallback: true,
    bookCoverPriority: "primary",
    requiresTitleAlignment: true,
    bookIsbnBootstrapSource: true,
    barcodeScopedPriceSource: true,
    mappingProbeConfigHint: "TRAWL_URL",
    websiteUrl: "https://www.gibert.com/",
    notes:
      "Chaîne livres nationale neuf/occasion (Magento + Cloudflare → FlareSolverr).",
  },
  evidence: {
    label: "Gibert",
    sourceWeight: 0.36,
    trustedRetailer: true,
  },
  createMetadataAdapter() {
    return {
      id: "gibert",
      async resolve({ name, barcode, lookupQueries, signal }) {
        throwIfAborted(signal);
        return mapGibertMetadata(
          await resolveGibertMetadata({
            name: String(name || "").trim() || undefined,
            barcode: barcode ?? undefined,
            lookupQueries,
            signal,
          }),
        );
      },
    } satisfies MetadataProviderAdapter;
  },
  healthCheck: createMetadataHealthCheck("gibert", "Gibert", async () => {
    const start = Date.now();
    const isUp = await pingUrl("https://www.gibert.com/");
    return {
      ok: isUp,
      latency: Date.now() - start,
      error: isUp ? null : "Host unreachable",
    };
  }),
  testHandlers: {
    "gibert-metadata": {
      label: "Gibert - Metadata",
      kind: "metadata",
      run: (query) => resolveGibertMetadata({ name: query }),
    },
    "gibert-barcode": {
      label: "Gibert - Barcode",
      kind: "metadata",
      run: (query) => resolveGibertMetadata({ barcode: query }),
    },
  },
  mappingProbe: {
    sampleInput: SAMPLE_BARCODE,
    context: { barcode: SAMPLE_BARCODE },
  },
  runMappingProbe: async () =>
    metadataProbe(
      mapGibertMetadata(
        await resolveGibertMetadata({ barcode: SAMPLE_BARCODE }),
      ),
    ),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: "",
      barcode: SAMPLE_BARCODE,
    });
    return collectGibertMappingRawKeys(ctx.barcode || ctx.name);
  },
  refreshBarcodePriceOffers: refreshGibertOffers,
});
