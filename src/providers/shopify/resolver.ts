import {
  acceptRetailerCatalogCandidate,
  retailerListingHitWorthOpening,
  retailerSearchHitLimit,
} from "@/core/commerce/retailer/metadataLookup";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { retailerCatalogBarcodeGate } from "@/core/commerce/retailer/productUrl";

import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import type { MetadataAdapterContext } from "@/types/providerModule";

import { searchShopifyHits, searchShopifyProduct } from "./fetch";
import type { ShopifyProduct, ShopifyRetailerConfig } from "./types";
import { logHttpFailure } from "@/lib/http/failureLog";
import { euroFactText } from "@/lib/money/formatEuros";

// Shopify storefronts here are French shops; tag their cover/gallery so the
// display scorer ranks region the same way the other FR retailers do.
const SHOPIFY_LANGUAGE = "fr";

function buildShopifyFacts(
  product: ShopifyProduct,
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
  return facts;
}

export function mapShopifyMetadata(
  product: ShopifyProduct,
  label: string,
): MetadataResult {
  const attachments: MetadataAttachment[] = [];
  if (product.imageUrl) {
    attachments.push({
      type: "cover",
      url: product.imageUrl,
      role: SHOPIFY_LANGUAGE,
      source: product.source,
    });
  }
  for (const url of product.galleryImages) {
    attachments.push({
      type: "image",
      url,
      role: SHOPIFY_LANGUAGE,
      source: product.source,
    });
  }

  return {
    title: product.title,
    description: product.description,
    imageUrl: product.imageUrl,
    barcode: normalizeProductBarcode(product.barcode),
    regionalTitles: [{ region: SHOPIFY_LANGUAGE, text: product.title }],
    publishers: product.manufacturer
      ? [{ name: product.manufacturer }]
      : undefined,
    attachments: attachments.length > 0 ? attachments : undefined,
    facts: buildShopifyFacts(product, label),
  };
}

export function createShopifyResolver(config: ShopifyRetailerConfig) {
  return async function fetchFromShopifyRetailer(
    ctx: MetadataAdapterContext,
  ): Promise<MetadataResult | null> {
    const requestedName = ctx.name.trim();
    const normalizedBarcode = normalizeProductBarcode(ctx.barcode);
    const queries =
      ctx.lookupQueries && ctx.lookupQueries.length > 0
        ? ctx.lookupQueries
        : [requestedName].filter(Boolean);
    if (queries.length === 0 && !normalizedBarcode) return null;

    const acceptProduct = (
      product: ShopifyProduct,
      input: {
        searchQuery?: string;
        shelfName?: string | null;
      },
    ): MetadataResult | null => {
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
          catalogTitle: product.title,
          barcodeConfirmed: gate.catalogBarcodeConfirmed,
          trustConfirmedProductBarcode: true,
          itemBarcode: normalizedBarcode,
        })
      ) {
        return null;
      }

      return mapShopifyMetadata(product, config.label);
    };

    // Une fiche déjà chargée pour une requête ne l'est pas une seconde fois.
    const openedHandles = new Set<string>();
    const openOnce = (handle: string) => {
      if (openedHandles.has(handle)) return false;
      openedHandles.add(handle);
      return true;
    };

    try {
      if (normalizedBarcode) {
        const product = await searchShopifyProduct(
          config,
          requestedName,
          normalizedBarcode,
        );
        if (product) {
          const result = acceptProduct(product, { shelfName: ctx.shelfName });
          if (result) return result;
        }

        const barcodeHitLimit = retailerSearchHitLimit({
          requestedName,
          searchQuery: requestedName,
          shelfName: ctx.shelfName,
        });
        const hits = await searchShopifyHits(
          config,
          normalizedBarcode,
          normalizedBarcode,
          barcodeHitLimit,
          openOnce,
        );
        for (const hit of hits) {
          const hitResult = acceptProduct(hit, { shelfName: ctx.shelfName });
          if (hitResult) return hitResult;
        }
      }

      const seenUrls = new Set<string>();

      for (const query of queries) {
        if (!query) continue;

        const hitLimit = retailerSearchHitLimit({
          requestedName,
          searchQuery: query,
          shelfName: ctx.shelfName,
        });
        // Sans code-barres, seul le titre peut faire accepter la fiche : le
        // handle (slug) suffit à écarter une ligne sans rapport.
        const hits = await searchShopifyHits(
          config,
          query,
          normalizedBarcode,
          hitLimit,
          (handle) =>
            openOnce(handle) &&
            (Boolean(normalizedBarcode) ||
              retailerListingHitWorthOpening({
                requestedName,
                searchQuery: query,
                shelfName: ctx.shelfName,
                listingLabel: handle,
              })),
        );

        for (const product of hits) {
          if (seenUrls.has(product.productUrl)) continue;
          seenUrls.add(product.productUrl);

          const result = acceptProduct(product, {
            searchQuery: query,
            shelfName: ctx.shelfName,
          });
          if (result) return result;
        }
      }

      return null;
    } catch (error) {
      logHttpFailure(`[${config.label}] Metadata lookup failed`, error);
      return null;
    }
  };
}
