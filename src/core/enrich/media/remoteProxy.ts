import { PROVIDERS } from "@/core/catalog/catalog";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";

/**
 * Resolve the registry provider that owns a protected CDN URL.
 * Looked up live (not module-cached) so HMR / late registry edits pick up
 * new `remoteImageReferer` hosts without a full server restart.
 */
export function remoteImageProxyProviderFor(url: string) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return (
    PROVIDERS.find(
      (provider) =>
        Boolean(provider.remoteImageReferer) &&
        Boolean(provider.coverUrlHost) &&
        url.includes(provider.coverUrlHost as string),
    ) ?? null
  );
}

/** User-Agent qu'une source exige pour l'hôte d'images de cette URL. */
function declaredImageUserAgent(url: string): string | null {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const host = new URL(url).hostname.toLowerCase();
  return (
    PROVIDERS.find((provider) =>
      provider.remoteImageUserAgent?.hosts.includes(host),
    )?.remoteImageUserAgent?.userAgent ?? null
  );
}

export function remoteImageRequestHeaders(url: string): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": declaredImageUserAgent(url) ?? CHROME_USER_AGENT,
    Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
  };

  const provider = remoteImageProxyProviderFor(url);
  if (provider?.remoteImageReferer) {
    headers.Referer = provider.remoteImageReferer;
  }

  return headers;
}
