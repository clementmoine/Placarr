/**
 * Suggestions de logos d'étagère par les sources qui déclarent `suggestShelfArt`.
 *
 * Le cœur ne nomme aucune source ; il demande à toutes celles qui savent, dans
 * un budget de temps, et rend la liste sans doublon d'URL. Une source muette
 * ou lente ne bloque pas les autres.
 */
import { settleWithin } from "@/lib/async";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import type {
  ShelfArtSuggestion,
  ProviderModule,
} from "@/types/providerModule";

import { PROVIDER_MODULES } from "./catalog";

const PROVIDER_BUDGET_MS = 15_000;

export type ShelfArtResult = {
  suggestions: ShelfArtSuggestion[];
  incomplete?: true;
};

export async function suggestShelfArt(
  input: {
    shelfName: string;
    shelfType: string;
    signal?: AbortSignal;
  },
  modules: readonly ProviderModule[] = PROVIDER_MODULES,
): Promise<ShelfArtResult> {
  const platformKey =
    resolveGameMetadataPlatform(null, input.shelfName, input.shelfType) ?? null;

  const answers = await Promise.all(
    modules
      .filter((module) => typeof module.suggestShelfArt === "function")
      .map((module) =>
        settleWithin(
          module.suggestShelfArt!({
            shelfName: input.shelfName,
            shelfType: input.shelfType,
            platformKey,
            signal: input.signal,
          }),
          PROVIDER_BUDGET_MS,
        ),
      ),
  );

  const seen = new Set<string>();
  const suggestions: ShelfArtSuggestion[] = [];
  for (const suggestion of answers.flatMap((answer) => answer ?? [])) {
    if (seen.has(suggestion.url)) continue;
    seen.add(suggestion.url);
    suggestions.push(suggestion);
  }
  return answers.includes(null)
    ? { suggestions, incomplete: true }
    : { suggestions };
}
