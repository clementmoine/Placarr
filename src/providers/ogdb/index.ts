import { createMetadataHealthCheck, pingUrl } from "@/core/catalog/healthUtils";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { defineProvider } from "@/providers/shared/defineProvider";
import type { BarcodeLookupType } from "@/types/providerModule";

import { fetchOgdbBarcodeHit, fetchOgdbMetadataByBarcode } from "./fetch";
import { OGDB_BASE_URL } from "./parse";

const BARCODE_TYPES: BarcodeLookupType[] = ["games", "generic"];
const PROBE_BARCODE = "0045496462321";

export const ogdbModule = defineProvider({
  info: {
    id: "ogdb",
    label: "OGDB",
    minRequestIntervalMs: 1_000,
    rateLimited: true,
    types: ["games"],
    requiresTitleAlignment: true,
    capabilities: ["identify", "releaseDate", "people"],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    defaultLanguage: "unknown",
    websiteUrl: `${OGDB_BASE_URL}/`,
    notes:
      "Online Games-Datenbank — fiches HTML publiques, recherche par code-barres (UPC à 12 chiffres tel qu'imprimé). Le code doit figurer sur la fiche de la version pour être retenu. Donne le numéro de série boîte / cartouche (NTR-AMCP-EUR) → externalIds.productCode, langues, PEGI. Versions surtout germanophones / européennes.",
  },
  evidence: {
    label: "OGDB",
    sourceWeight: 0.32,
    canonical: false,
    cleanCachedNames: true,
  },
  buildBarcodeTasks(_deps, type, { barcode }) {
    if (!BARCODE_TYPES.includes(type)) {
      return {} as Record<string, Promise<unknown>>;
    }
    return { ogdb: fetchOgdbBarcodeHit(barcode) };
  },
  barcodeLookupSlots: { ogdb: () => null },
  buildBarcodeSources(payload) {
    const hit = payload.ogdb;
    if (!hit?.title) return [];
    return (["games", "generic"] as const).map((mediaType) => ({
      mediaType,
      label: "OGDB",
      products: [
        {
          name: hit.title!,
          platformKey: hit.platformKey ?? null,
          region: hit.regionalTitles?.[0]?.region ?? null,
        },
      ],
    }));
  },
  createMetadataAdapter: () => ({
    id: "ogdb",
    async resolve({ barcode }) {
      return barcode ? fetchOgdbMetadataByBarcode(barcode) : null;
    },
  }),
  healthCheck: createMetadataHealthCheck("ogdb", "OGDB", async () => {
    const start = Date.now();
    const ok = await pingUrl(`${OGDB_BASE_URL}/`);
    return {
      ok,
      latency: Date.now() - start,
      error: ok ? null : "Host unreachable",
    };
  }),
  testHandlers: {
    "ogdb-barcode": {
      label: "OGDB - Barcode",
      kind: "metadata-barcode",
      run: (query) => fetchOgdbMetadataByBarcode(query),
    },
  },
  mappingProbe: {
    sampleInput: PROBE_BARCODE,
    context: { name: "", barcode: PROBE_BARCODE },
  },
  runMappingProbe: async () =>
    metadataProbe(await fetchOgdbMetadataByBarcode(PROBE_BARCODE)),
  collectMappingRawKeys: async () =>
    collectObjectMappingSignals(
      await fetchOgdbMetadataByBarcode(PROBE_BARCODE),
    ),
});

export { fetchOgdbMetadataByBarcode };

import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";

// Ce module possède le slot `ogdb` de la recherche par code-barres.
declare module "@/core/identify/lookup/payload" {
  interface BarcodeLookupSlots {
    ogdb: BarcodeMetadataHit | null;
  }
}
