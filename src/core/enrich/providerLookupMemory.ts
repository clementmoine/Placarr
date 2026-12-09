import { cleanCode } from "@/core/identify/query";
import { throwIfAborted } from "@/lib/http/abort";
import type { MetadataResult } from "@/types/metadataProvider";
import type { MetadataProviderAdapter } from "@/types/providerModule";

type ProviderLookupHistory = {
  titles: string[];
  barcodes: Set<string>;
  externalIds: Map<string, Set<string>>;
  recordUrls: Set<string>;
};

/** Scoped to one job. Misses are reusable only for the exact adapter input. */
export function createProviderLookupMemory(
  providerIds: readonly string[],
  registry: ReadonlyMap<string, MetadataProviderAdapter>,
) {
  const history = new Map<string, ProviderLookupHistory>();
  const adapters = new Map<string, MetadataProviderAdapter>();

  for (const id of providerIds) {
    const adapter = registry.get(id);
    if (!adapter) continue;
    const attempts = new Map<string, Promise<MetadataResult | null>>();
    const offered: ProviderLookupHistory = {
      titles: [],
      barcodes: new Set(),
      externalIds: new Map(),
      recordUrls: new Set(),
    };
    adapters.set(id, {
      id,
      resolve(context) {
        const { signal, ...lookup } = context;
        throwIfAborted(signal);
        // Keep query order and identity context. They are significant for
        // adapters that stop at their first result or rank candidates by match.
        const key = JSON.stringify(lookup, (_, value) =>
          value && typeof value === "object" && !Array.isArray(value)
            ? Object.fromEntries(
                Object.keys(value)
                  .sort()
                  .map((key) => [key, value[key]]),
              )
            : value,
        );
        const previous = attempts.get(key);
        if (previous) return previous;

        history.set(id, offered);
        offered.titles.push(context.name, ...(context.lookupQueries ?? []));
        // Older adapters only consume the scalar barcode.
        const barcode = cleanCode(context.barcode);
        if (barcode) offered.barcodes.add(barcode);
        for (const [namespace, value] of Object.entries(
          context.externalIds ?? {},
        )) {
          const normalized = value?.trim().toLowerCase();
          if (!normalized) continue;
          let values = offered.externalIds.get(namespace);
          if (!values) offered.externalIds.set(namespace, (values = new Set()));
          values.add(normalized);
        }
        const url = context.providerRecordUrls?.[id];
        if (url) offered.recordUrls.add(url);

        // A cancelled or failed attempt must not poison even this job's cache.
        const forget = () => {
          if (attempts.get(key) === result) attempts.delete(key);
        };
        const result = Promise.resolve()
          .then(() => adapter.resolve(context))
          .catch((error) => {
            forget();
            throw error;
          })
          .finally(() => signal?.removeEventListener("abort", forget));
        attempts.set(key, result);
        signal?.addEventListener("abort", forget, { once: true });
        return result;
      },
    });
  }

  return { adapters, history };
}
