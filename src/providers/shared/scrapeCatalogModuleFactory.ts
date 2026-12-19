import { metadataProbe, probeErrorResult } from "@/lib/dev/mappingProbe";
import {
  collectObjectMappingSignals,
  mergeMappingSignalSets,
} from "@/lib/dev/scrapeMappingSignals";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";
import { createMetadataHealthCheck, pingUrl } from "@/core/catalog/healthUtils";
import { pricedOffers } from "@/core/catalog/priceOffers";
import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { providerProductUrlsForKey } from "@/core/commerce/pricing/priceTypes";
import {
  retailerCatalogBarcodeGate,
  retailerProductUrlBarcodeConflicts,
} from "@/core/commerce/retailer/productUrl";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { logHttpFailure } from "@/lib/http/failureLog";
import {
  promoteRetailPriceEvidence,
  readRetailPriceEvidence,
} from "@/core/enrich/retailPriceEvidence";

import type { MetadataResult } from "@/types/metadataProvider";
import type {
  BarcodeLookupType,
  BarcodePriceRefreshContext,
  MetadataAdapterContext,
  MetadataProviderAdapter,
  ProviderModule,
} from "@/types/providerModule";
import type {
  Capability,
  MediaType,
  ProviderInfo,
} from "@/types/providerRegistry";

/** Optional metadata traits merged into `ProviderModule.info` at factory build time. */
export type ScrapeCatalogMetadataInfo = Partial<
  Pick<
    ProviderInfo,
    | "defaultLanguage"
    | "isRealBoxCover"
    | "imageScoreAdjustment"
    | "remoteImageFallback"
    | "isSecondary"
    | "retailCatalogImageTitles"
    | "strictShelfPlatformCover"
    | "coverDefaultRegion"
  >
>;

export type ScrapeCatalogRetailerConfig = {
  id: string;
  label: string;
  baseUrl: string;
  types: MediaType[];
  barcodeTypes?: BarcodeLookupType[];
  capabilities?: Capability[];
  sample?: { name: string; barcode: string };
  metadataInfo?: ScrapeCatalogMetadataInfo;
  mappingProbeConfigHint?: string;
};

export type ScrapeCatalogProduct = {
  title: string;
  description?: string;
  imageUrl?: string;
  barcode?: string;
  priceCents?: number;
  productUrl?: string;
};

/** Slim barcode hit — keep URL + price so scan offers can pin external links. */
export type ScrapeCatalogBarcodeHit = {
  title: string;
  imageUrl?: string | null;
  productUrl?: string | null;
  priceCents?: number | null;
};

type CatalogResolver = (
  ctx: MetadataAdapterContext,
) => Promise<MetadataResult | null>;

export type ScrapeCatalogModuleFactoryDeps<
  T extends ScrapeCatalogRetailerConfig,
> = {
  platformLabel: string;
  defaultCapabilities: Capability[];
  defaultSample: { name: string; barcode: string };
  createResolver: (config: T) => CatalogResolver;
  /**
   * Dit si une erreur est un **refus d'accès** de la plateforme.
   *
   * La fabrique attrapait l'erreur puis allait chercher chez PrestaShop, par un
   * `await import()` dynamique, la classe qui répond à cette question — du code
   * partagé important un provider, et invisible à tout balayage d'imports
   * statiques. La plateforme sait reconnaître son propre refus ; elle le dit.
   *
   * Absent = aucune erreur n'est traitée comme un blocage.
   */
  isAccessDenied?: (error: unknown) => boolean;
  searchProduct: (
    config: T,
    name: string,
    barcode: string,
  ) => Promise<ScrapeCatalogProduct | null>;
  /**
   * Recherche par code-barres propre à la plateforme. Absente : la recherche
   * `searchProduct(config, "", ean)`, gardée par le code-barres de la fiche
   * ({@link barcodeHitFromSearch}).
   */
  fetchBarcodeProduct?: (
    config: T,
    barcode: string,
  ) => Promise<ScrapeCatalogBarcodeHit | null>;
  /** Optional URL-first price refresh (e.g. Shopify `/products/{handle}`). */
  fetchProductByUrl?: (
    config: T,
    productUrl: string,
    barcode?: string | null,
  ) => Promise<ScrapeCatalogProduct | null>;
};

/**
 * Fiche trouvée par la recherche de la plateforme sur le seul code-barres,
 * rendue seulement si son code-barres (ou son URL) le confirme.
 */
export async function barcodeHitFromSearch<
  T extends ScrapeCatalogRetailerConfig,
>(
  searchProduct: ScrapeCatalogModuleFactoryDeps<T>["searchProduct"],
  config: T,
  barcode: string,
): Promise<ScrapeCatalogBarcodeHit | null> {
  const normalizedBarcode = normalizeProductBarcode(barcode);
  if (!normalizedBarcode) return null;

  try {
    const product = await searchProduct(config, "", normalizedBarcode);
    if (!product?.title) return null;
    const gate = retailerCatalogBarcodeGate({
      productUrl: product.productUrl,
      productBarcode: product.barcode,
      itemBarcode: normalizedBarcode,
    });
    if (!gate.catalogBarcodeConfirmed || gate.barcodeContradicted) {
      return null;
    }
    return {
      title: product.title,
      imageUrl: product.imageUrl || null,
      productUrl: product.productUrl,
      priceCents: product.priceCents ?? null,
    };
  } catch (error) {
    logHttpFailure(`[${config.label}] Barcode lookup failed`, error);
    return null;
  }
}

function moduleSupportsShelfType(
  types: readonly string[],
  shelfType: string,
): boolean {
  return types.includes(shelfType as MediaType);
}

function offersFromPricedProduct(
  label: string,
  product: {
    title?: string | null;
    priceCents?: number | null;
    productUrl?: string | null;
  },
  rawValue: unknown,
) {
  if (product.priceCents == null || product.priceCents <= 0) return [];
  return pricedOffers(label, [
    {
      condition: "new",
      priceCents: product.priceCents,
      rawValue,
      extra: {
        productName: product.title ?? undefined,
        sourceUrl: product.productUrl ?? undefined,
        totalCents: product.priceCents,
      },
    },
  ]);
}

async function offersFromPricedProductAndPromote(
  providerId: string,
  label: string,
  product: {
    title?: string | null;
    priceCents?: number | null;
    productUrl?: string | null;
  },
  rawValue: unknown,
) {
  const offers = offersFromPricedProduct(label, product, rawValue);
  const sourceUrl = product.productUrl?.trim();
  if (offers.length > 0 && sourceUrl && product.priceCents) {
    await promoteRetailPriceEvidence(providerId, {
      priceCents: product.priceCents,
      condition: "new",
      productName: product.title ?? undefined,
      sourceUrl,
    });
  }
  return offers;
}

export function createScrapeCatalogModule<
  T extends ScrapeCatalogRetailerConfig,
>(deps: ScrapeCatalogModuleFactoryDeps<T>) {
  const fetchBarcodeProduct =
    deps.fetchBarcodeProduct ??
    ((config: T, barcode: string) =>
      barcodeHitFromSearch(deps.searchProduct, config, barcode));
  return function buildModule(config: T): ProviderModule {
    const resolver = deps.createResolver(config);
    const barcodeTypes: BarcodeLookupType[] = config.barcodeTypes ?? [
      ...config.types,
      "generic",
    ];
    const sample = config.sample ?? deps.defaultSample;
    const capabilities = config.capabilities ?? deps.defaultCapabilities;
    const boardGameShopDefaults: ScrapeCatalogMetadataInfo | undefined =
      config.types.length === 1 && config.types[0] === "boardgames"
        ? {
            defaultLanguage: "fr",
            isRealBoxCover: true,
            isSecondary: true,
          }
        : undefined;

    async function refreshCatalogOffers(
      ctx: BarcodePriceRefreshContext,
    ): Promise<ReturnType<typeof pricedOffers>> {
      if (!moduleSupportsShelfType(config.types, ctx.shelfType)) return [];

      const pinnedUrls = providerProductUrlsForKey(
        config.id,
        ctx.providerProductUrls,
      ).filter(
        (url) =>
          !ctx.cleanedBarcode ||
          !retailerProductUrlBarcodeConflicts(url, ctx.cleanedBarcode),
      );

      for (const productUrl of pinnedUrls) {
        const cached = await readRetailPriceEvidence(config.id, productUrl);
        if (cached) {
          return offersFromPricedProduct(
            config.label,
            {
              title: cached.productName,
              priceCents: cached.priceCents,
              productUrl: cached.sourceUrl || productUrl,
            },
            cached,
          );
        }
      }

      if (deps.fetchProductByUrl) {
        for (const productUrl of pinnedUrls) {
          const product = await deps.fetchProductByUrl(
            config,
            productUrl,
            ctx.cleanedBarcode,
          );
          const offers = await offersFromPricedProductAndPromote(
            config.id,
            config.label,
            {
              title: product?.title,
              priceCents: product?.priceCents,
              productUrl: product?.productUrl || productUrl,
            },
            product,
          );
          if (offers.length > 0) return offers;
        }
      }

      if (ctx.cleanedBarcode) {
        const hit = await fetchBarcodeProduct(config, ctx.cleanedBarcode);
        return offersFromPricedProductAndPromote(
          config.id,
          config.label,
          hit ?? {},
          hit,
        );
      }

      return [];
    }

    return {
      info: {
        id: config.id,
        label: config.label,
        types: config.types,
        capabilities,
        auth: { kind: "scrape" },
        supplyMode: "scrape_cache",
        canonical: false,
        websiteUrl: config.baseUrl,
        notes: `Recherche ${deps.platformLabel} par EAN (${config.label}).`,
        ...(config.mappingProbeConfigHint
          ? { mappingProbeConfigHint: config.mappingProbeConfigHint }
          : {}),
        ...boardGameShopDefaults,
        ...config.metadataInfo,
      },
      evidence: {
        label: config.label,
        sourceWeight: 0.24,
        trustedRetailer: true,
      },
      createMetadataAdapter() {
        return {
          id: config.id,
          async resolve(ctx: MetadataAdapterContext) {
            return resolver(ctx);
          },
        } satisfies MetadataProviderAdapter;
      },
      healthCheck: createMetadataHealthCheck(
        config.id,
        config.label,
        async () => {
          const start = Date.now();
          const isUp = await pingUrl(config.baseUrl);
          return {
            ok: isUp,
            latency: Date.now() - start,
            error: isUp ? null : "Host unreachable",
          };
        },
      ),
      testHandlers: {
        [`${config.id}-metadata`]: {
          label: `${config.label} - Metadata`,
          kind: "metadata",
          run: (query) => resolver({ name: query }),
        },
        [`${config.id}-barcode`]: {
          label: `${config.label} - Barcode`,
          kind: "metadata-barcode",
          run: (query) => resolver({ name: "", barcode: query }),
        },
      },
      buildBarcodeTasks(_deps, type, { barcode }) {
        if (!barcodeTypes.includes(type)) {
          return {} as Record<string, Promise<unknown>>;
        }
        return {
          [config.id]: fetchBarcodeProduct(config, barcode),
        };
      },
      buildTeardownMetadataTasks(ctx) {
        return config.types.flatMap((mediaType) =>
          teardownMetadataWhen(
            ctx,
            config.label,
            () => resolver(ctx),
            mediaType,
          ),
        );
      },
      mappingProbe: {
        sampleInput: sample.barcode,
        context: { name: sample.name, barcode: sample.barcode },
      },
      runMappingProbe: async () => {
        try {
          const metadata = await resolver({
            name: sample.name,
            barcode: sample.barcode,
          });
          if (metadata) return metadataProbe(metadata);

          const product = await deps.searchProduct(
            config,
            sample.name,
            sample.barcode,
          );
          if (!product) {
            return {
              rawKeys: [],
              mappedKeys: [],
              unusedKeys: [],
              attachmentsCount: 0,
              factsCount: 0,
              example: null,
              statusHint: "empty",
              reason: `Aucun produit ${config.label} trouvé`,
            };
          }
          return metadataProbe({
            title: product.title,
            description: product.description,
            imageUrl: product.imageUrl,
            barcode: product.barcode,
            facts: product.priceCents
              ? [
                  {
                    kind: "price",
                    label: "Prix",
                    value: String(product.priceCents),
                  },
                ]
              : undefined,
          });
        } catch (error) {
          if (deps.isAccessDenied?.(error)) {
            return probeErrorResult(
              error instanceof Error ? error.message : String(error),
              "blocked",
            );
          }
          throw error;
        }
      },
      collectMappingRawKeys: async (context) => {
        const ctx = probeContextOrDefault(context, {
          name: sample.name,
          barcode: sample.barcode,
        });
        const product = await deps.searchProduct(
          config,
          ctx.name,
          ctx.barcode || sample.barcode,
        );
        let rawSearch: unknown = product;
        try {
          const barcodeHit = await fetchBarcodeProduct(
            config,
            ctx.barcode || sample.barcode,
          );
          if (barcodeHit && typeof barcodeHit === "object") {
            rawSearch = barcodeHit;
          }
        } catch {
          // Search payload alone is enough for the audit.
        }
        return mergeMappingSignalSets(
          collectObjectMappingSignals(product),
          collectObjectMappingSignals(rawSearch),
        );
      },
      extractScanPriceOffers(payload, shelfType) {
        if (!moduleSupportsShelfType(config.types, shelfType)) return [];
        const hit = payload.retailers.find(
          (retailer) => retailer.providerId === config.id,
        );
        const offers = offersFromPricedProduct(config.label, hit ?? {}, hit);
        if (offers.length > 0 && hit?.productUrl && hit.priceCents) {
          void promoteRetailPriceEvidence(config.id, {
            priceCents: hit.priceCents,
            condition: "new",
            productName: hit.title,
            sourceUrl: hit.productUrl,
          });
        }
        return offers;
      },
      refreshBarcodePriceOffers: refreshCatalogOffers,
    };
  };
}
