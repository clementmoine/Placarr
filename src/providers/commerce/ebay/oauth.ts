import { httpPost } from "@/lib/http/httpClient";

import {
  EBAY_BROWSE_OAUTH_SCOPE,
  EBAY_CATALOG_OAUTH_SCOPE,
  EBAY_OAUTH_SCOPES,
  EBAY_OAUTH_URL,
  EBAY_REQUEST_TIMEOUT_MS,
  EBAY_USER_CONSENT_URL,
  type EbayCredentials,
} from "./ebayConfig";
import { readEbayUserRefreshToken, writeEbayUserLink } from "./userTokenStore";
import { createLog } from "@/lib/log";

const eBayLog = createLog("eBay");

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

/**
 * Identifiants refusés (400/401) : on ne redemande pas un jeton à chaque objet
 * pendant ce délai, et le refus se voit une fois dans les logs.
 */
const REFUSED_TOKEN_RETRY_MS = 10 * 60 * 1000;

/**
 * Autorisation non accordée (invalid_scope) ou jeton de renouvellement mort
 * (invalid_grant) : rien ne change sans action, on ne redemande qu'une fois
 * par jour.
 */
const UNGRANTED_SCOPE_RETRY_MS = 24 * 60 * 60 * 1000;
const refusedUntil = new Map<string, number>();

/** Test helper: forget cached OAuth tokens so each case re-authenticates. */
export function resetEbayTokenCache() {
  tokenCache.clear();
  refusedUntil.clear();
}

type EbayTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  error?: string;
};

/** Refus qui ne se corrige pas tout seul : on ne redemande qu'une fois par jour. */
const LASTING_REFUSALS: Partial<Record<string, (scope: string) => string>> = {
  invalid_scope: (scope) =>
    `autorisation ${scope} non accordée à ce type de jeton`,
  invalid_grant: () =>
    "jeton de renouvellement du compte eBay expiré ou révoqué ; relier le compte dans l'admin (Sources)",
};

async function postEbayTokenRequest(
  credentials: EbayCredentials,
  grant: Record<string, string>,
): Promise<{ status: number; data: EbayTokenResponse | undefined }> {
  const basic = Buffer.from(
    `${credentials.clientId}:${credentials.clientSecret}`,
  ).toString("base64");
  const res = await httpPost<EbayTokenResponse>(
    EBAY_OAUTH_URL,
    new URLSearchParams(grant).toString(),
    {
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      timeout: EBAY_REQUEST_TIMEOUT_MS,
      validateStatus: () => true,
    },
  );
  return { status: res.status, data: res.data };
}

function cacheAccessToken(cacheKey: string, data: EbayTokenResponse): string {
  const token = String(data.access_token);
  const expiresInSec = Number(data.expires_in) || 7200;
  tokenCache.set(cacheKey, {
    token,
    expiresAt: Date.now() + expiresInSec * 1000,
  });
  return token;
}

/**
 * Jeton d'accès mis en cache sous `cacheKey`. `grant` est appelé seulement
 * quand il faut en demander un ; null = pas de demande possible.
 */
async function requestEbayAccessToken(
  credentials: EbayCredentials,
  scope: string,
  cacheKey: string = scope,
  grant: () => Promise<Record<string, string> | null> = async () => ({
    grant_type: "client_credentials",
  }),
): Promise<string | null> {
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }
  if ((refusedUntil.get(cacheKey) ?? 0) > Date.now()) return null;

  const params = await grant();
  if (!params) return null;
  const res = await postEbayTokenRequest(credentials, { ...params, scope });
  if (res.status === 200 && res.data?.access_token) {
    return cacheAccessToken(cacheKey, res.data);
  }
  if (res.status === 400 || res.status === 401) {
    const error = String(res.data?.error ?? "");
    const lasting = LASTING_REFUSALS[error];
    const retryMs = lasting ? UNGRANTED_SCOPE_RETRY_MS : REFUSED_TOKEN_RETRY_MS;
    refusedUntil.set(cacheKey, Date.now() + retryMs);
    const cause = lasting
      ? lasting(scope)
      : "vérifier EBAY_CLIENT_ID / EBAY_CLIENT_SECRET";
    eBayLog.warn(
      `OAuth refusé (${res.status} ${error}) — ${cause} ; nouvel essai dans ${retryMs / 60_000} min`,
    );
  }
  return null;
}

const USER_TOKEN_CACHE_KEY = `user:${EBAY_OAUTH_SCOPES}`;

/** Jeton d'accès du compte eBay lié depuis l'admin, ou null sans compte lié. */
async function getEbayUserAccessToken(
  credentials: EbayCredentials,
): Promise<string | null> {
  return requestEbayAccessToken(
    credentials,
    EBAY_OAUTH_SCOPES,
    USER_TOKEN_CACHE_KEY,
    async () => {
      const refreshToken = await readEbayUserRefreshToken();
      return refreshToken
        ? { grant_type: "refresh_token", refresh_token: refreshToken }
        : null;
    },
  );
}

/** Page de consentement eBay pour lier le compte depuis l'admin. */
export function ebayUserConsentUrl(clientId: string, ruName: string): string {
  const url = new URL(EBAY_USER_CONSENT_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", ruName);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", EBAY_OAUTH_SCOPES);
  return url.toString();
}

/** Le jeton de renouvellement du compte lié a été refusé (révoqué, expiré). */
export function isEbayUserLinkRefused(): boolean {
  return (refusedUntil.get(USER_TOKEN_CACHE_KEY) ?? 0) > Date.now();
}

/**
 * Échange le code rendu par la page de consentement contre un jeton de
 * renouvellement, enregistré pour le worker.
 */
export async function exchangeEbayAuthorizationCode(
  credentials: EbayCredentials,
  code: string,
  ruName: string,
): Promise<{ refreshTokenExpiresAt: Date | null } | null> {
  const res = await postEbayTokenRequest(credentials, {
    grant_type: "authorization_code",
    code,
    redirect_uri: ruName,
  });
  const data = res.data;
  if (res.status !== 200 || !data?.access_token || !data.refresh_token) {
    eBayLog.warn(`Échange du code refusé (${res.status} ${data?.error ?? ""})`);
    return null;
  }
  const lifetimeSec = Number(data.refresh_token_expires_in) || 0;
  const refreshTokenExpiresAt = lifetimeSec
    ? new Date(Date.now() + lifetimeSec * 1000)
    : null;
  await writeEbayUserLink({
    refreshToken: data.refresh_token,
    expiresAt: refreshTokenExpiresAt?.toISOString() ?? null,
    ruName,
  });
  refusedUntil.delete(USER_TOKEN_CACHE_KEY);
  cacheAccessToken(USER_TOKEN_CACHE_KEY, data);
  return { refreshTokenExpiresAt };
}

/** Browse API token — always requested with the base application scope. */
export async function getEbayBrowseAccessToken(
  credentials: EbayCredentials,
): Promise<string | null> {
  return requestEbayAccessToken(credentials, EBAY_BROWSE_OAUTH_SCOPE);
}

/**
 * Catalog API token. eBay n'accorde commerce.catalog.readonly qu'aux jetons
 * utilisateur : le compte lié passe d'abord, puis les jetons d'application
 * (refusés une fois par jour si le scope n'est pas accordé).
 */
export async function getEbayCatalogAccessToken(
  credentials: EbayCredentials,
): Promise<string | null> {
  const user = await getEbayUserAccessToken(credentials);
  if (user) return user;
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
