/**
 * Adresses d'où l'app accepte de télécharger un visuel d'étagère : celles que
 * les sources déclarent (`info.shelfArtOrigins`). Aucune n'est écrite ici.
 */
import type { ProviderInfo } from "@/types/providerRegistry";

import { PROVIDERS } from "./catalog";

export type ShelfArtOrigin = NonNullable<
  ProviderInfo["shelfArtOrigins"]
>[number];

export function shelfArtOriginFor(
  rawUrl: string,
  providers: readonly Pick<ProviderInfo, "shelfArtOrigins">[] = PROVIDERS,
): { url: URL; origin: ShelfArtOrigin } | null {
  const url = URL.parse(rawUrl);
  if (!url || url.protocol !== "https:" || url.username || url.password) {
    return null;
  }
  // `href` : chemin déjà normalisé, un `..` ne sort pas du préfixe.
  const origin = providers
    .flatMap((provider) => provider.shelfArtOrigins ?? [])
    .find(({ prefix }) => url.href.startsWith(prefix));
  return origin ? { url, origin } : null;
}
