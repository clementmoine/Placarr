import { httpGet, type JsonObject } from "@/lib/http/httpClient";

import { createMetadataHealthCheck, pingUrl } from "@/core/catalog/healthUtils";
import { createGoogleBooksResolver } from "./resolver";
import {
  createTeardownBarcodeTask,
  shouldRunBookBarcodeTeardown,
} from "@/lib/dev/teardownUtils";
import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { defineProvider } from "@/providers/shared/defineProvider";

import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";
import type { BarcodeLookupType } from "@/types/providerModule";
import type { MetadataProviderAdapter } from "@/types/providerModule";
import { readEnv } from "@/lib/env";

const fetchFromGoogleBooks = createGoogleBooksResolver();

const BARCODE_TYPES: BarcodeLookupType[] = ["books", "generic"];

export const googlebooksModule = defineProvider({
  info: {
    id: "googlebooks",
    label: "Google Books",
    types: ["books"],
    capabilities: [
      "identify",
      "cover",
      "description",
      "releaseDate",
      "people",
      "pageCount",
      "rating",
    ],
    auth: { kind: "key", env: ["GOOGLE_BOOKS_API_KEY"], free: true },
    supplyMode: "api_live",
    canonical: true,
    defaultLanguage: "en",
    mappingProbeRetry: true,
    mappingProbeConfigHint:
      "GOOGLE_BOOKS_API_KEY missing — free key via Google Cloud Console (Books API)",
    bookCoverPriority: "secondary",
    requiresTitleAlignment: true,
    websiteUrl: "https://books.google.com/",
    notes: "Clé gratuite Google Cloud (Books API). Sans clé, quota très bas.",
  },
  evidence: {
    label: "Google Books",
    sourceWeight: 0.42,
    canonical: true,
    cleanCachedNames: true,
  },
  buildBarcodeTasks(deps, type, { barcode }) {
    if (!BARCODE_TYPES.includes(type)) {
      return {} as Record<string, Promise<unknown>>;
    }
    // Sans nom, le résolveur ne rend que la fiche portant l'ISBN demandé.
    return { googlebooks: deps.fetchFromGoogleBooks("", barcode) };
  },
  barcodeLookupSlots: { googlebooks: () => null },
  buildBarcodeSources(payload) {
    const hit = payload.googlebooks;
    if (!hit?.title) return [];
    return [
      {
        mediaType: "books",
        label: "Google Books",
        products: [{ name: hit.title, coverUrl: hit.imageUrl }],
      },
    ];
  },
  buildTeardownBarcodeTasks(ctx, deps) {
    if (!shouldRunBookBarcodeTeardown(ctx)) return [];
    return [
      createTeardownBarcodeTask("Google Books", () =>
        deps.fetchFromGoogleBooks("", ctx.barcode!),
      ),
    ];
  },
  contributeBarcodeLookupDeps: () => ({
    fetchFromGoogleBooks,
  }),
  buildTeardownMetadataTasks(ctx) {
    return teardownMetadataWhen(
      ctx,
      "Google Books",
      () => fetchFromGoogleBooks(ctx.name, ctx.barcode),
      "books",
    );
  },
  healthCheck: createMetadataHealthCheck(
    "googlebooks",
    "Google Books",
    async () => {
      const start = Date.now();
      const isUp = await pingUrl(
        "https://www.googleapis.com/books/v1/volumes?q=isbn:9780140328721",
      );
      return {
        ok: isUp,
        latency: Date.now() - start,
        error: isUp ? null : "Host unreachable",
      };
    },
  ),
  createMetadataAdapter() {
    return {
      id: "googlebooks",
      async resolve({ name, barcode }) {
        return fetchFromGoogleBooks(name, barcode);
      },
    } satisfies MetadataProviderAdapter;
  },
  testHandlers: {
    "googlebooks-barcode": {
      label: "Google Books - Barcode",
      kind: "metadata-barcode",
      run: (query) => fetchFromGoogleBooks("", query),
    },
    "googlebooks-metadata": {
      label: "Google Books - Metadata",
      kind: "metadata",
      run: (query) => fetchFromGoogleBooks(query),
    },
  },
  mappingProbe: {
    sampleInput: "Fantastic Mr. Fox (9780140328721)",
    context: { name: "Fantastic Mr. Fox", barcode: "9780140328721" },
  },
  collectMappingRawKeys: async () => {
    const apiKey = readEnv("GOOGLE_BOOKS_API_KEY");
    try {
      const res = await httpGet<{ items?: Array<{ volumeInfo?: JsonObject }> }>(
        "https://www.googleapis.com/books/v1/volumes",
        {
          params: {
            q: "isbn:9780140328721",
            maxResults: 1,
            ...(apiKey ? { key: apiKey } : {}),
          },
          timeout: 8000,
        },
      );
      return Object.keys(res.data?.items?.[0]?.volumeInfo ?? {});
    } catch {
      return [];
    }
  },
});

export { createGoogleBooksResolver };

// Ce module possède le slot code-barres `googlebooks` : type déclaré ici,
// valeur vide dans `barcodeLookupSlots` ; le core n'en nomme aucun.
declare module "@/core/identify/lookup/payload" {
  interface BarcodeLookupSlots {
    googlebooks: BarcodeMetadataHit | null;
  }
}
