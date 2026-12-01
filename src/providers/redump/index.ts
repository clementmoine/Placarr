import { createMetadataHealthCheck } from "@/core/catalog/healthUtils";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import { collectObjectMappingSignals } from "@/lib/dev/scrapeMappingSignals";
import { defineProvider } from "@/providers/shared/defineProvider";
import type { BarcodeLookupType } from "@/types/providerModule";

import { ensureRedumpBarcodeIndex } from "./barcodeIndex";
import { fetchRedumpBarcodeHit, fetchRedumpMetadataByBarcode } from "./fetch";
import { REDUMP_BASE_URL } from "./parse";
import { redumpCatalog } from "./pipeline";

const BARCODE_TYPES: BarcodeLookupType[] = ["games", "generic"];
const PROBE_BARCODE = "5030931030260";

export const redumpModule = defineProvider({
  info: {
    id: "redump",
    label: "Redump",
    minRequestIntervalMs: 1_000,
    types: ["games"],
    requiresTitleAlignment: true,
    capabilities: ["identify"],
    auth: { kind: "none" },
    supplyMode: "local_catalog",
    catalogLifecycle: "living",
    canonical: false,
    defaultLanguage: "en",
    websiteUrl: `${REDUMP_BASE_URL}/`,
    notes:
      "Redump — export de tous les codes-barres de disques (≈ 78 000) indexé en SQLite par la Sync catalogue ; au scan, seule la fiche du disque trouvé est lue (cache 7 j) et doit porter le même code. Titre, titre local, système, région, langues, numéro de série → externalIds.productCode. Disques seulement (pas de cartouches).",
  },
  catalog: redumpCatalog,
  evidence: {
    label: "Redump",
    sourceWeight: 0.4,
    canonical: false,
    cleanCachedNames: true,
  },
  buildBarcodeTasks(_deps, type, { barcode }) {
    if (!BARCODE_TYPES.includes(type)) {
      return {} as Record<string, Promise<unknown>>;
    }
    return { redump: fetchRedumpBarcodeHit(barcode) };
  },
  barcodeLookupSlots: { redump: () => null },
  buildBarcodeSources(payload) {
    const hit = payload.redump;
    if (!hit?.title) return [];
    const region = hit.regionalTitles?.[0]?.region ?? null;
    return (["games", "generic"] as const).map((mediaType) => ({
      mediaType,
      label: "Redump",
      products: [
        { name: hit.title!, platformKey: hit.platformKey ?? null, region },
        ...(hit.aliases ?? []).map((alias) => ({
          name: alias,
          platformKey: hit.platformKey ?? null,
          isAlias: true,
        })),
      ],
    }));
  },
  createMetadataAdapter: () => ({
    id: "redump",
    async resolve({ barcode }) {
      return barcode ? fetchRedumpMetadataByBarcode(barcode) : null;
    },
  }),
  healthCheck: createMetadataHealthCheck("redump", "Redump", async () => {
    const start = Date.now();
    const db = await ensureRedumpBarcodeIndex();
    return {
      ok: Boolean(db),
      latency: Date.now() - start,
      error: db ? null : "Index absent — Sync Redump depuis l'admin",
      configured: true,
    };
  }),
  testHandlers: {
    "redump-barcode": {
      label: "Redump - Barcode",
      kind: "metadata-barcode",
      run: (query) => fetchRedumpMetadataByBarcode(query),
    },
  },
  mappingProbe: {
    sampleInput: PROBE_BARCODE,
    context: { name: "", barcode: PROBE_BARCODE },
  },
  runMappingProbe: async () =>
    metadataProbe(await fetchRedumpMetadataByBarcode(PROBE_BARCODE)),
  collectMappingRawKeys: async () =>
    collectObjectMappingSignals(
      await fetchRedumpMetadataByBarcode(PROBE_BARCODE),
    ),
});

export { fetchRedumpMetadataByBarcode };

import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";

// Ce module possède le slot `redump` de la recherche par code-barres.
declare module "@/core/identify/lookup/payload" {
  interface BarcodeLookupSlots {
    redump: BarcodeMetadataHit | null;
  }
}
