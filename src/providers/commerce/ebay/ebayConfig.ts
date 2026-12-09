import { structuralCoverDownloadCandidates } from "@/core/enrich/media/coverUrlUpgrades";
import { readEnv } from "@/lib/env";

export interface EbayProduct {
  name: string;
  coverUrl?: string | null;
  /** eBay catalog product id when the hit comes from the Catalog API. */
  epid?: string;
  brand?: string | null;
  /** Canonical catalog product vs noisy marketplace listing title. */
  catalog?: boolean;
}

export interface EbayPrices {
  priceNew?: number;
  priceUsed?: number;
  sourceUrl?: string;
  productName?: string;
  offerCount?: number;
}

/**
 * eBay Browse API credentials and endpoints. The official, TOS-compliant way to
 * read eBay listing data (PicClick is just a visual reskin of eBay and forbids
 * scraping). Browse uses an OAuth client-credentials (application) token.
 */
export const EBAY_ENV_NAMES = ["EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET"] as const;

export const EBAY_OAUTH_URL = "https://api.ebay.com/identity/v1/oauth2/token";

/** Page de consentement OAuth (jeton utilisateur, Production). */
export const EBAY_USER_CONSENT_URL = "https://auth.ebay.com/oauth2/authorize";

/** Browse (listings) application scope. */
export const EBAY_BROWSE_OAUTH_SCOPE = "https://api.ebay.com/oauth/api_scope";

/** Catalog API read scope — accordé aux seuls jetons utilisateur (compte lié dans l'admin). */
export const EBAY_CATALOG_OAUTH_SCOPE =
  "https://api.ebay.com/oauth/api_scope/commerce.catalog.readonly";

/** Preferred token request when both APIs are enabled on the app. */
export const EBAY_OAUTH_SCOPES = [
  EBAY_BROWSE_OAUTH_SCOPE,
  EBAY_CATALOG_OAUTH_SCOPE,
].join(" ");

export const EBAY_BROWSE_SEARCH_URL =
  "https://api.ebay.com/buy/browse/v1/item_summary/search";

export const EBAY_CATALOG_SEARCH_URL =
  "https://api.ebay.com/commerce/catalog/v1_beta/product_summary/search";

export const EBAY_REQUEST_TIMEOUT_MS = 6000;

/** eBay marketplace the Browse search runs against (prices/currency follow it). */
export function getEbayMarketplaceId(): string {
  return readEnv("EBAY_MARKETPLACE_ID") || "EBAY_FR";
}

export type EbayCredentials = {
  clientId: string;
  clientSecret: string;
};

export function getEbayEnv(): EbayCredentials | null {
  const clientId = readEnv("EBAY_CLIENT_ID");
  const clientSecret = readEnv("EBAY_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/** eBay Browse / Catalog image URLs — prefer largest i.ebayimg.com rendition. */
export function ebayCoverDownloadCandidates(url: string): string[] {
  if (!/i\.ebayimg\.com/i.test(url)) return [url];
  return structuralCoverDownloadCandidates(url);
}

export function bestEbayCoverUrl(url?: string | null): string | undefined {
  if (!url?.trim()) return undefined;
  return ebayCoverDownloadCandidates(url.trim())[0];
}
