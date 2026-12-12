import type {
  MetadataAdapterContext,
  ProviderMappingProbeContext,
} from "@/types/providerModule";

import {
  collectObjectMappingSignals,
  mergeMappingSignalSets,
} from "./scrapeMappingSignals";

export async function mappingRawKeysFromFetch(
  fetcher: () => Promise<unknown>,
): Promise<string[]> {
  try {
    const value = await fetcher();
    if (Array.isArray(value)) {
      return mergeMappingSignalSets(
        ...value.slice(0, 3).map((entry) => collectObjectMappingSignals(entry)),
      );
    }
    return collectObjectMappingSignals(value);
  } catch {
    return [];
  }
}

export function probeContextOrDefault(
  context: ProviderMappingProbeContext | undefined,
  fallback: MetadataAdapterContext,
): MetadataAdapterContext {
  return {
    ...fallback,
    ...context,
    name: context?.name?.trim() || fallback.name,
    barcode: context?.barcode ?? fallback.barcode,
    platform: context?.platform ?? fallback.platform,
  };
}
