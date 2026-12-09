import {
  buildMatchContext,
  matchInputsFromMetadataResults,
  withMatchOnAdapterContext,
} from "@/core/catalog/matchContext";
import { cleanCode } from "@/core/identify/query";
import { runWithConcurrency } from "@/lib/async";
import { throwIfAborted } from "@/lib/http/abort";
import type { MetadataResult } from "@/types/metadataProvider";
import type { MetadataAdapterContext } from "@/types/providerModule";
import type { MediaType, ProviderInfo } from "@/types/providerRegistry";

import { learnedLookupTitles } from "./learnedLookupTitles";
import {
  isMetadataPlatformCompatible,
  isOtherLanguageEdition,
  metadataFallbackQueryLimit,
  resolveWithFallbackNames,
} from "./metadataFetchGating";
import type { createProviderLookupMemory } from "./providerLookupMemory";
import { resolveProviderWithTimeout } from "./providerQueue";
import { providerRecordUrlsFromStoredSources } from "./scrapePassGate";
import { isMetadataProviderQuotaBlocked } from "./selection";
import { sharesExternalIdentity } from "./sharedExternalIdentity";
import {
  isGenericTitleFragment,
  isMetadataTitleAligned,
} from "./titleMatching";
import { METADATA_TITLE_ALIGN_FLOOR } from "./titles/identityThresholds";

const MAX_DISCOVERY_PASSES_PER_PROVIDER = 3;

export async function resolveProviderDiscoveries(input: {
  base: MetadataAdapterContext;
  type: MediaType;
  providers: ProviderInfo[];
  eligibleProviderIds: ReadonlySet<string>;
  byProvider: Map<string, MetadataResult | null>;
  memory: ReturnType<typeof createProviderLookupMemory>;
  names: string[];
  newlyConfirmedBarcode: boolean;
  suggestedAliases?: readonly string[];
  lookupQueriesForName: (name: string) => string[];
  concurrency: number;
  onRound: () => Promise<void>;
}): Promise<void> {
  const { base, type, byProvider, names, memory } = input;
  const barcode = cleanCode(base.barcode);
  const titleAligned = (result: MetadataResult) =>
    isMetadataTitleAligned(result, names, METADATA_TITLE_ALIGN_FLOOR, {
      shelfType: type,
    }) && !isGenericTitleFragment(result.title, names);
  const editionCompatible = (result: MetadataResult) => {
    const sourceBarcode = cleanCode(result.barcode);
    return (
      (!barcode || !sourceBarcode || sourceBarcode === barcode) &&
      isMetadataPlatformCompatible(type, result, base.platform, {
        allowMissingPlatformKey: true,
      }) &&
      !isOtherLanguageEdition(result, base.name)
    );
  };
  const supportedProviders = new Set(
    input.providers.map((provider) => provider.id),
  );

  // Providers take another turn only when offered something new. The cap
  // is per provider so a chain can reach additional sources within the job.
  const passes = new Map<string, number>();
  for (;;) {
    throwIfAborted(base.signal);
    const entries = Array.from(byProvider.entries()).filter(
      (entry): entry is [string, MetadataResult] =>
        supportedProviders.has(entry[0]) &&
        Boolean(entry[1] && editionCompatible(entry[1])),
    );
    const aligned = entries.filter(([, result]) => titleAligned(result));
    const anchors = aligned.map(([, result]) => result);
    const trusted = entries.filter(
      ([, result]) =>
        anchors.includes(result) || sharesExternalIdentity(result, anchors),
    );
    const results = trusted.map(([, result]) => result);
    const trustedNames = [...names, ...learnedLookupTitles(results, names)];
    const learned = matchInputsFromMetadataResults(results);
    const sharedIds: Record<string, string | null> = {};
    for (const [providerId, result] of trusted) {
      for (const [key, value] of Object.entries(result.externalIds ?? {})) {
        if (key !== providerId && value && !sharedIds[key])
          sharedIds[key] = value;
      }
    }
    const externalIds = { ...sharedIds, ...base.externalIds };
    const providerRecordUrls = {
      ...providerRecordUrlsFromStoredSources({
        shelfType: type,
        facts: results.flatMap((result) => result.facts ?? []),
        fieldEvidence: results.flatMap((result) => result.fieldEvidence ?? []),
      }),
      ...base.providerRecordUrls,
    };
    const discoveredBarcodes = [barcode, ...(learned.barcodes ?? [])]
      .map(cleanCode)
      .filter(Boolean);

    const scheduled = input.providers.flatMap((provider) => {
      if (
        !input.eligibleProviderIds.has(provider.id) ||
        (passes.get(provider.id) ?? 0) >= MAX_DISCOVERY_PASSES_PER_PROVIDER
      )
        return [];
      const current = byProvider.get(provider.id);
      if (
        current &&
        editionCompatible(current) &&
        (titleAligned(current) || sharesExternalIdentity(current, anchors))
      )
        return [];
      const adapter = memory.adapters.get(provider.id);
      if (!adapter || isMetadataProviderQuotaBlocked(provider.id)) return [];

      const history = memory.history.get(provider.id);
      const titles = learnedLookupTitles(
        [...results, { aliases: input.suggestedAliases }],
        [...(base.lookupQueries ?? []), ...(history?.titles ?? [])],
      );
      const newBarcode =
        !barcode || input.newlyConfirmedBarcode
          ? discoveredBarcodes.find(
              (value) =>
                (!barcode || value === barcode) &&
                !history?.barcodes.has(value),
            )
          : undefined;
      const newId = Object.entries(externalIds).some(([key, value]) => {
        if (!value || key.startsWith("__") || value === base.externalIds?.[key])
          return false;
        // A provider's own pinned id and genuinely shared namespaces matter.
        if (key !== provider.id && supportedProviders.has(key)) return false;
        return !history?.externalIds.get(key)?.has(value.trim().toLowerCase());
      });
      const url = providerRecordUrls[provider.id];
      const newUrl = Boolean(
        url &&
        url !== base.providerRecordUrls?.[provider.id] &&
        !history?.recordUrls.has(url),
      );
      if (!titles.length && !newBarcode && !newId && !newUrl) return [];
      passes.set(provider.id, (passes.get(provider.id) ?? 0) + 1);
      return [{ provider, adapter, titles, newBarcode }];
    });
    if (!scheduled.length) return;

    const found = await runWithConcurrency(
      scheduled,
      input.concurrency,
      async ({ provider, adapter, titles, newBarcode }) => {
        const resolved = await resolveProviderWithTimeout(
          {
            id: provider.id,
            resolve: (guarded) =>
              resolveWithFallbackNames(
                titles.length ? titles : [base.name],
                (title) => {
                  const lookupQueries = input.lookupQueriesForName(title);
                  return adapter.resolve(
                    withMatchOnAdapterContext(
                      {
                        ...base,
                        signal: guarded.signal,
                        lookupQueries,
                        imdbId: externalIds.imdb ?? base.imdbId,
                        providerRecordUrls,
                      },
                      buildMatchContext({
                        shelfType: type,
                        shelfName: base.shelfName,
                        primaryTitle: title,
                        acceptanceTitles: trustedNames,
                        titles: [
                          ...lookupQueries,
                          ...trustedNames,
                          ...(learned.titles ?? []),
                        ],
                        barcodes: [
                          barcode || newBarcode,
                          ...discoveredBarcodes,
                        ],
                        printKey: base.printKey,
                        platformKey: base.platform ?? learned.platformKey,
                        releaseDate: learned.releaseDate,
                        externalIds,
                      }),
                    ),
                  );
                },
                {
                  limit: metadataFallbackQueryLimit(provider, barcode),
                  validate: (candidate) =>
                    editionCompatible(candidate) &&
                    (isMetadataTitleAligned(
                      candidate,
                      trustedNames,
                      METADATA_TITLE_ALIGN_FLOOR,
                      {
                        shelfType: type,
                      },
                    ) ||
                      sharesExternalIdentity(candidate, anchors)),
                },
              ),
          },
          base,
          type,
        );
        return { providerId: provider.id, resolved };
      },
    );

    let changed = false;
    for (const { providerId, resolved } of found) {
      if (!resolved) continue;
      byProvider.set(providerId, resolved);
      // A linked provider may have found the same edition under a new title.
      for (const name of learnedLookupTitles([resolved], names))
        names.push(name);
      changed = true;
    }
    if (changed) await input.onRound();
  }
}
