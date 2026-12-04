import { prisma } from "@/lib/db/prisma";

/**
 * Compte eBay lié depuis l'admin (consentement utilisateur, ~18 mois). Le
 * Catalog API n'accepte que des jetons utilisateur ; le worker tire ses jetons
 * d'accès de ce jeton de renouvellement sans intervention.
 */
const EBAY_USER_LINK_KEY = "ebay_user_refresh_token";

export type EbayUserLink = {
  refreshToken: string;
  /** ISO ; null pour une liaison enregistrée avant qu'on garde la date. */
  expiresAt: string | null;
  /** RuName utilisé au consentement, réutilisé pour relier. */
  ruName: string | null;
};

/** Valeur stockée : JSON, ou le jeton nu des premières liaisons. */
export function parseEbayUserLink(value: string): EbayUserLink | null {
  const raw = value.trim();
  if (!raw) return null;
  if (!raw.startsWith("{")) {
    return { refreshToken: raw, expiresAt: null, ruName: null };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<EbayUserLink>;
    if (typeof parsed.refreshToken !== "string" || !parsed.refreshToken) {
      return null;
    }
    return {
      refreshToken: parsed.refreshToken,
      expiresAt: typeof parsed.expiresAt === "string" ? parsed.expiresAt : null,
      ruName: typeof parsed.ruName === "string" ? parsed.ruName : null,
    };
  } catch {
    return null;
  }
}

export async function readEbayUserLink(): Promise<EbayUserLink | null> {
  try {
    const row = await prisma.setting.findUnique({
      where: { key: EBAY_USER_LINK_KEY },
    });
    return row ? parseEbayUserLink(row.value) : null;
  } catch {
    return null;
  }
}

export async function readEbayUserRefreshToken(): Promise<string | null> {
  return (await readEbayUserLink())?.refreshToken ?? null;
}

export async function writeEbayUserLink(link: EbayUserLink): Promise<void> {
  const value = JSON.stringify(link);
  await prisma.setting.upsert({
    where: { key: EBAY_USER_LINK_KEY },
    create: { key: EBAY_USER_LINK_KEY, value },
    update: { value },
  });
}
