import { prisma } from "@/lib/db/prisma";

/**
 * Jeton de renouvellement du compte eBay lié une fois par `pnpm ebay:link`
 * (consentement utilisateur, ~18 mois). Le Catalog API n'accepte que des
 * jetons utilisateur ; le worker en tire ses jetons d'accès sans intervention.
 */
const EBAY_USER_REFRESH_TOKEN_KEY = "ebay_user_refresh_token";

export async function readEbayUserRefreshToken(): Promise<string | null> {
  try {
    const row = await prisma.setting.findUnique({
      where: { key: EBAY_USER_REFRESH_TOKEN_KEY },
    });
    return row?.value.trim() || null;
  } catch {
    return null;
  }
}

export async function writeEbayUserRefreshToken(token: string): Promise<void> {
  await prisma.setting.upsert({
    where: { key: EBAY_USER_REFRESH_TOKEN_KEY },
    create: { key: EBAY_USER_REFRESH_TOKEN_KEY, value: token },
    update: { value: token },
  });
}
