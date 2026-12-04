/**
 * Logos d'étagère : la plateforme qu'une étagère range (« PlayStation 4 »),
 * puis les images que chaque source déclarant `suggestPlatformArt` en sert.
 *
 * Le cœur ne nomme aucune source ; il demande à toutes celles qui savent, dans
 * un budget de temps, et rend la liste sans doublon d'URL. Une source muette
 * ou lente ne bloque pas les autres.
 */
import { settleWithin } from "@/lib/async";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import type {
  PlatformArtSuggestion,
  ProviderModule,
} from "@/types/providerModule";

import { PROVIDER_MODULES } from "./catalog";

const PROVIDER_BUDGET_MS = 15_000;

export type ShelfPlatformArt = {
  platformKey: string | null;
  suggestions: PlatformArtSuggestion[];
};

export async function suggestShelfPlatformArt(
  input: {
    shelfName: string;
    shelfType: string;
    signal?: AbortSignal;
  },
  modules: readonly ProviderModule[] = PROVIDER_MODULES,
): Promise<ShelfPlatformArt> {
  const platformKey =
    resolveGameMetadataPlatform(null, input.shelfName, input.shelfType) ?? null;
  if (!platformKey) return { platformKey: null, suggestions: [] };

  const answers = await Promise.all(
    modules
      .filter((module) => typeof module.suggestPlatformArt === "function")
      .map((module) =>
        settleWithin(
          module.suggestPlatformArt!({ platformKey, signal: input.signal }),
          PROVIDER_BUDGET_MS,
        ),
      ),
  );

  const seen = new Set<string>();
  const suggestions: PlatformArtSuggestion[] = [];
  for (const suggestion of answers.flatMap((answer) => answer ?? [])) {
    if (seen.has(suggestion.url)) continue;
    seen.add(suggestion.url);
    suggestions.push(suggestion);
  }
  return { platformKey, suggestions };
}
