import { createMetadataHealthCheck, pingUrl } from "@/core/catalog/healthUtils";
import { pricedOffers } from "@/core/catalog/priceOffers";
import { providerProductUrlsForKey } from "@/core/commerce/pricing/priceTypes";
import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { bookIdentifierLabel } from "@/core/identify/shelfLabels";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";
import { pinnedProviderRecordUrl } from "@/providers/shared/pinnedRecord";

import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import type { ObservationEvidenceSignal } from "@/types/metadataObservation";
import type {
  BarcodePriceRefreshContext,
  BarcodeLookupType,
  MetadataProviderAdapter,
} from "@/types/providerModule";
import type { BarcodeLookupPayload } from "@/core/identify/lookup/payload";

import {
  BUBBLE_BASE_URL,
  fetchBubbleAlbum,
  fetchBubbleAlbumByBarcode,
  resolveBubbleAlbum,
  type BubbleAlbum,
} from "./fetch";

export {
  bubbleSearchHitTitle,
  parseBubbleAlbumPage,
  resolveBubbleAlbum,
  searchBubbleAlbums,
} from "./fetch";

const PROVIDER_KEY = "bubble";
const LABEL = "Bubble";
const SAMPLE_BARCODE = "9782822249546";
const SAMPLE_TITLE = "Complot à Versailles tome 14";
const BARCODE_TYPES: BarcodeLookupType[] = ["books", "generic"];

function formatEuroPrice(cents: number): string {
  return `${(cents / 100).toFixed(2).replace(".", ",")} €`;
}

function buildAttachments(
  album: BubbleAlbum,
): MetadataAttachment[] | undefined {
  if (!album.coverUrl) return undefined;
  return [
    {
      type: "cover",
      url: album.coverUrl,
      title: album.title,
      role: "fr",
      source: PROVIDER_KEY,
    },
  ];
}

export function mapBubbleMetadata(
  album: BubbleAlbum | null,
): MetadataResult | null {
  if (!album?.title) return null;

  const facts: MetadataFact[] = [
    {
      kind: "external-link",
      label: LABEL,
      value: "Voir la fiche",
      url: album.productUrl,
      source: PROVIDER_KEY,
      confidence: 0.7,
      priority: 34,
    },
  ];
  const push = (fact: Omit<MetadataFact, "source">) =>
    facts.push({ ...fact, source: PROVIDER_KEY });

  if (album.barcode) {
    push({
      kind: "identifier",
      label: bookIdentifierLabel(album.barcode),
      value: album.barcode,
      confidence: 0.7,
      priority: 40,
    });
  }
  if (album.seriesName) {
    push({
      kind: "series",
      label: "Série",
      value: album.seriesName,
      confidence: 0.66,
      priority: 30,
    });
  }
  if (album.issueNumber) {
    push({
      kind: "tag",
      label: "Tome",
      value: album.issueNumber,
      confidence: 0.64,
      priority: 28,
    });
  }
  if (album.publisher) {
    push({
      kind: "publisher",
      label: "Éditeur",
      value: album.publisher,
      confidence: 0.66,
      priority: 24,
    });
  }
  if (album.releaseDate) {
    push({
      kind: "release-date",
      label: "Parution",
      value: album.releaseDate,
      confidence: 0.64,
      priority: 23,
    });
  }
  if (album.ratingValue) {
    push({
      kind: "rating",
      label: LABEL,
      value:
        album.ratingCount && album.ratingCount > 0
          ? `${album.ratingValue}/5 (${album.ratingCount} avis)`
          : `${album.ratingValue}/5`,
      confidence: 0.55,
      priority: 20,
    });
  }
  if (album.priceCents) {
    push({
      kind: "price",
      label: "Neuf",
      value: formatEuroPrice(album.priceCents),
      confidence: 0.68,
      priority: 52,
    });
  }

  const metadata: MetadataResult = {
    title: album.title,
    authors:
      album.authors.length > 0
        ? album.authors.map((name) => ({ name }))
        : undefined,
    publishers: album.publisher ? [{ name: album.publisher }] : undefined,
    pageCount: album.pageCount,
    releaseDate: album.releaseDate,
    imageUrl: album.coverUrl,
    barcode: album.barcode,
    regionalTitles: [{ region: "fr", text: album.title }],
    attachments: buildAttachments(album),
    facts,
    externalIds: { [PROVIDER_KEY]: album.id },
  };

  const evidenceSignals: ObservationEvidenceSignal[] = ["structured_data"];
  if (album.barcode) evidenceSignals.push("barcode_match");

  return {
    ...metadata,
    observations: observationsFromMetadataResult(metadata, {
      providerId: PROVIDER_KEY,
      providerLabel: LABEL,
      sourceDocumentRole: "catalog_product",
      sourceUrl: album.productUrl,
      sourceId: album.id,
      evidenceSignals,
      titleRole: "catalog_title",
      aliasRole: "provider_grouped_alias",
      imageRole: "cover_front",
      factRole: "structured_fact",
      language: "fr",
    }),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

function albumOffers(album: BubbleAlbum | null) {
  if (!album?.priceCents) return [];
  return pricedOffers(LABEL, [
    {
      condition: "new",
      priceCents: album.priceCents,
      rawValue: album,
      extra: {
        productName: album.title,
        merchantName: LABEL,
        sourceUrl: album.productUrl,
      },
    },
  ]);
}

async function refreshBubbleOffers(ctx: BarcodePriceRefreshContext) {
  if (ctx.shelfType !== "books" || ctx.evidenceOnly) return [];
  const barcode = normalizeProductBarcode(ctx.cleanedBarcode);
  if (!barcode) return [];

  // La fiche déjà connue d'abord ; son EAN confirme toujours.
  for (const url of providerProductUrlsForKey(
    PROVIDER_KEY,
    ctx.providerProductUrls,
  )) {
    const album = await resolveBubbleAlbum({
      barcode,
      pinnedUrl: url,
      signal: ctx.signal,
    });
    if (album) return albumOffers(album);
  }

  const album = await resolveBubbleAlbum({
    barcode,
    lookupQueries: [ctx.primaryName, ...ctx.fallbackNames],
    signal: ctx.signal,
  });
  return album ? albumOffers(album) : [];
}

export const bubbleModule = defineProvider({
  info: {
    id: PROVIDER_KEY,
    label: LABEL,
    types: ["books"],
    capabilities: [
      "identify",
      "cover",
      "people",
      "pageCount",
      "price",
      "rating",
      "releaseDate",
    ],
    auth: { kind: "none" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    defaultLanguage: "fr",
    isRealBoxCover: true,
    bookCoverPriority: "primary",
    requiresTitleAlignment: true,
    barcodeScopedPriceSource: true,
    coverUrlHost: "assets.bubblebd.com",
    websiteUrl: `${BUBBLE_BASE_URL}/`,
    notes:
      "Communauté et librairie BD / manga / comics FR (Heappi). EAN puis titres cherchés dans l'index Algolia `Albums` du site, avec la clé que publie sa config client (relue, jamais figée) ; la fiche confirme l'EAN par son JSON-LD Book+Product et donne couverture, date, tome, auteurs, éditeur, pages, prix neuf. La note des lecteurs vient du hit.",
  },
  evidence: {
    label: LABEL,
    sourceWeight: 0.3,
    trustedRetailer: true,
  },
  buildBarcodeTasks(deps, type, { barcode }) {
    if (!BARCODE_TYPES.includes(type)) {
      return {} as Record<string, Promise<unknown>>;
    }
    return { bubble: deps.fetchBubbleAlbumByBarcode(barcode) };
  },
  barcodeLookupSlots: { bubble: () => null },
  contributeBarcodeLookupDeps: () => ({
    fetchBubbleAlbumByBarcode,
  }),
  buildBarcodeSources(payload) {
    const album = payload.bubble;
    if (!album?.title) return [];
    return [
      {
        mediaType: "books",
        label: LABEL,
        products: [{ name: album.title, coverUrl: album.coverUrl }],
      },
    ];
  },
  extractScanPriceOffers(payload: BarcodeLookupPayload, shelfType) {
    if (shelfType !== "books") return [];
    return albumOffers(payload.bubble);
  },
  parseMetadataRecordIdFromUrl(url) {
    try {
      const parsed = new URL(url);
      if (parsed.origin !== BUBBLE_BASE_URL) return null;
      return (
        parsed.pathname.match(
          /\/album\/[A-Za-z0-9]+\/([A-Za-z0-9]+)\/?$/,
        )?.[1] ?? null
      );
    } catch {
      return null;
    }
  },
  createMetadataAdapter() {
    return {
      id: PROVIDER_KEY,
      async resolve(ctx) {
        return mapBubbleMetadata(
          await resolveBubbleAlbum({
            name: ctx.name,
            barcode: ctx.barcode,
            lookupQueries: ctx.lookupQueries,
            pinnedUrl: pinnedProviderRecordUrl(ctx, PROVIDER_KEY),
          }),
        );
      },
    } satisfies MetadataProviderAdapter;
  },
  healthCheck: createMetadataHealthCheck(PROVIDER_KEY, LABEL, async () => {
    const start = Date.now();
    const isUp = await pingUrl(`${BUBBLE_BASE_URL}/`);
    return {
      ok: isUp,
      latency: Date.now() - start,
      error: isUp ? null : "Host unreachable",
    };
  }),
  testHandlers: {
    "bubble-metadata": {
      label: "Bubble - Metadata",
      kind: "metadata",
      run: async (query) =>
        mapBubbleMetadata(await resolveBubbleAlbum({ name: query })),
    },
    "bubble-album": {
      label: "Bubble - Fiche (URL)",
      kind: "metadata",
      run: async (query) => mapBubbleMetadata(await fetchBubbleAlbum(query)),
    },
  },
  mappingProbe: {
    sampleInput: SAMPLE_TITLE,
    context: { name: SAMPLE_TITLE, barcode: SAMPLE_BARCODE },
  },
  runMappingProbe: async () =>
    metadataProbe(
      mapBubbleMetadata(
        await resolveBubbleAlbum({
          name: SAMPLE_TITLE,
          barcode: SAMPLE_BARCODE,
        }),
      ),
    ),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: SAMPLE_TITLE,
      barcode: SAMPLE_BARCODE,
    });
    return mappingRawKeysFromFetch(() =>
      resolveBubbleAlbum({ name: ctx.name, barcode: ctx.barcode }),
    );
  },
  refreshBarcodePriceOffers: refreshBubbleOffers,
});

declare module "@/core/identify/lookup/payload" {
  interface BarcodeLookupSlots {
    bubble: BubbleAlbum | null;
  }
}
