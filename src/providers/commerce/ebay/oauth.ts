import { httpPost } from "@/lib/http/httpClient";

import {
  EBAY_BROWSE_OAUTH_SCOPE,
  EBAY_CATALOG_OAUTH_SCOPE,
  EBAY_OAUTH_SCOPES,
  EBAY_OAUTH_URL,
  EBAY_REQUEST_TIMEOUT_MS,
  type EbayCredentials,
} from "./ebayConfig";

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

/**
 * Identifiants refusés (400/401) : on ne redemande pas un jeton à chaque objet
 * pendant ce délai, et le refus se voit une fois dans les logs.
 */
const REFUSED_TOKEN_RETRY_MS = 10 * 60 * 1000;

/**
 * Autorisation non accordée au jeu de clés (invalid_scope) : elle ne change
 * que si eBay l'ajoute, on ne la redemande donc qu'une fois par jour.
 */
const UNGRANTED_SCOPE_RETRY_MS = 24 * 60 * 60 * 1000;
const refusedUntil = new Map<string, number>();

/** Test helper: forget cached OAuth tokens so each case re-authenticates. */
export function resetEbayTokenCache() {
  tokenCache.clear();
  refusedUntil.clear();
}

async function requestEbayAccessToken(
  credentials: EbayCredentials,
  scope: string,
): Promise<string | null> {
  const cached = tokenCache.get(scope);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }
  if ((refusedUntil.get(scope) ?? 0) > Date.now()) return null;

  const basic = Buffer.from(
    `${credentials.clientId}:${credentials.clientSecret}`,
  ).toString("base64");
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    scope,
  });
  const res = await httpPost<{ access_token?: string; expires_in?: number }>(
    EBAY_OAUTH_URL,
    body.toString(),
    {
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      timeout: EBAY_REQUEST_TIMEOUT_MS,
      validateStatus: () => true,
    },
  );
  const token =
    res.status === 200
      ? (res.data?.access_token as string | undefined)
      : undefined;
  if (!token) {
    if (res.status === 400 || res.status === 401) {
      const data = res.data as { error?: unknown } | undefined;
      const error = String(data?.error ?? "");
      // invalid_scope : identifiants valides, autorisation non accordée au jeu de clés.
      const ungrantedScope = error === "invalid_scope";
      const retryMs = ungrantedScope
        ? UNGRANTED_SCOPE_RETRY_MS
        : REFUSED_TOKEN_RETRY_MS;
      refusedUntil.set(scope, Date.now() + retryMs);
      const cause = ungrantedScope
        ? `autorisation ${scope} non accordée au jeton d'application de ce jeu de clés`
        : "vérifier EBAY_CLIENT_ID / EBAY_CLIENT_SECRET";
      console.warn(
        `[eBay] OAuth refusé (${res.status} ${error}) — ${cause} ; nouvel essai dans ${retryMs / 60_000} min`,
      );
    }
    return null;
  }

  const expiresInSec = Number(res.data?.expires_in) || 7200;
  tokenCache.set(scope, { token, expiresAt: Date.now() + expiresInSec * 1000 });
  return token;
}

/** Browse API token — always requested with the base application scope. */
export async function getEbayBrowseAccessToken(
  credentials: EbayCredentials,
): Promise<string | null> {
  return requestEbayAccessToken(credentials, EBAY_BROWSE_OAUTH_SCOPE);
}

/**
 * Catalog API token. Tries Browse+Catalog scopes first, then Catalog-only, so
 * apps without the Catalog scope enabled keep Browse working unchanged.
 */
export async function getEbayCatalogAccessToken(
  credentials: EbayCredentials,
): Promise<string | null> {
  const combined = await requestEbayAccessToken(credentials, EBAY_OAUTH_SCOPES);
  if (combined) return combined;
  return requestEbayAccessToken(credentials, EBAY_CATALOG_OAUTH_SCOPE);
}

/** Health ping: any working application token is enough. */
export async function getEbayAccessToken(
  credentials: EbayCredentials,
): Promise<string | null> {
  return getEbayBrowseAccessToken(credentials);
}
