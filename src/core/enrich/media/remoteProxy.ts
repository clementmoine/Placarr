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

export function remoteImageRequestHeaders(url: string): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": CHROME_USER_AGENT,
    Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
  };

  const provider = remoteImageProxyProviderFor(url);
  if (provider?.remoteImageReferer) {
    headers.Referer = provider.remoteImageReferer;
  }

  return headers;
}
