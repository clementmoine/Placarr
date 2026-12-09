import type {
  ProviderAccountLink,
  ProviderAccountLinkStatus,
} from "@/types/providerModule";

import { getEbayEnv } from "./ebayConfig";
import {
  ebayUserConsentUrl,
  exchangeEbayAuthorizationCode,
  isEbayUserLinkRefused,
} from "./oauth";
import { readEbayUserLink } from "./userTokenStore";
import { readEnv } from "@/lib/env";

/** Le code se lit dans l'adresse d'arrivée d'eBay ; une valeur nue est le code. */
export function authorizationCodeFrom(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    return new URL(value).searchParams.get("code");
  } catch {
    return null;
  }
}

/** RuName (developer.ebay.com/my/auth) : EBAY_RUNAME, sinon celui de la dernière liaison. */
async function currentRuName(): Promise<string | null> {
  const fromEnv = readEnv("EBAY_RUNAME");
  if (fromEnv) return fromEnv;
  return (await readEbayUserLink())?.ruName ?? null;
}

async function status(): Promise<ProviderAccountLinkStatus> {
  const [link, ruName] = await Promise.all([
    readEbayUserLink(),
    currentRuName(),
  ]);
  const credentials = getEbayEnv();
  const expired =
    link?.expiresAt != null && Date.parse(link.expiresAt) <= Date.now();
  return {
    linked: Boolean(link) && !expired && !isEbayUserLinkRefused(),
    expiresAt: link?.expiresAt ?? null,
    consentUrl:
      credentials && ruName
        ? ebayUserConsentUrl(credentials.clientId, ruName)
        : null,
  };
}

/** Compte eBay lié pour le Catalog API, qu'eBay réserve aux jetons utilisateur. */
export const ebayAccountLink: ProviderAccountLink = {
  status,
  async complete(returnUrl) {
    const credentials = getEbayEnv();
    const ruName = await currentRuName();
    if (!credentials || !ruName) {
      return {
        ok: false,
        reason: "EBAY_CLIENT_ID / EBAY_CLIENT_SECRET ou EBAY_RUNAME manquant",
      };
    }
    const code = authorizationCodeFrom(returnUrl);
    if (!code) return { ok: false, reason: "pas de code dans cette adresse" };
    const linked = await exchangeEbayAuthorizationCode(
      credentials,
      code,
      ruName,
    );
    if (!linked) {
      return {
        ok: false,
        reason: "eBay a refusé le code (expiré après 5 min ?)",
      };
    }
    return {
      ok: true,
      expiresAt: linked.refreshTokenExpiresAt?.toISOString() ?? null,
    };
  },
};
