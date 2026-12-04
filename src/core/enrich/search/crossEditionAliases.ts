/**
 * Alias d'autres éditions d'un titre trouvé (autre langue, autre édition),
 * proposés par les sources qui déclarent `suggestCrossEditionAliases` pour ce
 * type. Facultatif : chaque source a un temps borné, puis on continue sans.
 */
import { aliasesExcludingTitle } from "@/core/enrich/aliases";
import {
  discoverProviderModules,
  isProviderConfigured,
} from "@/core/catalog/catalog";
import { settleWithin } from "@/lib/async";

/** Au-delà, la source ne retarde plus l'enrichissement : sa requête est coupée. */
export const CROSS_EDITION_ALIAS_BUDGET_MS = 5_000;

export async function withCrossEditionAliases<
  T extends {
    title?: string | null;
    aliases?: string[] | null;
    authors?: Array<{ name?: string | null }> | null;
  },
>(metadata: T, mediaType: string): Promise<T> {
  const title = metadata.title?.trim();
  if (!title) return metadata;

  const sources = discoverProviderModules().filter(
    (mdl) =>
      mdl.suggestCrossEditionAliases &&
      (mdl.info.types as readonly string[]).includes(mediaType) &&
      isProviderConfigured(mdl.info),
  );
  if (sources.length === 0) return metadata;

  const controller = new AbortController();
  const results = await Promise.all(
    sources.map((mdl) =>
      settleWithin(
        mdl.suggestCrossEditionAliases!({
          title,
          authors: metadata.authors ?? [],
          mediaType,
          signal: controller.signal,
        }),
        CROSS_EDITION_ALIAS_BUDGET_MS,
      ),
    ),
  );
  controller.abort();

  const extra = results.flatMap((list) => list ?? []);
  if (extra.length === 0) return metadata;
  const aliases = aliasesExcludingTitle(
    metadata.title ?? "",
    ...(metadata.aliases || []),
    ...extra,
  );
  if (!aliases?.length) return metadata;
  return { ...metadata, aliases };
}
