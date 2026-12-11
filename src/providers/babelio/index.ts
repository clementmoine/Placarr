import { bookFacts } from "@/core/enrich/facts/bookFacts";
import { catalogCoverAttachments } from "@/core/enrich/media/catalogCoverAttachments";
import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import { probeContextOrDefault } from "@/lib/dev/mappingRawKeys";
import { throwIfAborted } from "@/lib/http/abort";
import { defineProvider } from "@/providers/shared/defineProvider";
import { pinnedProviderRecordUrl } from "@/providers/shared/pinnedRecord";

import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type { MetadataProviderAdapter } from "@/types/providerModule";

import {
  collectBabelioMappingRawKeys,
  fetchBabelioBook,
  getBabelioSuggestions,
  resolveBabelioMetadata,
  type BabelioBook,
} from "./fetch";
import { countFactText } from "@/providers/shared/factText";

export {
  fetchBabelioBook,
  getBabelioSuggestions,
  normalizeBabelioCoverUrl,
  parseBabelioAjaxHits,
  parseBabelioBookPage,
  parseBabelioHtmlSearchHits,
  resolveBabelioMetadata,
  searchBabelioHits,
} from "./fetch";

const PROVIDER_KEY = "babelio";
const SAMPLE_QUERY = "Dragon Ball Z - Cycle 1, tome 2";

function formatBabelioRating(value: number, count?: number): string {
  const formatted = value.toLocaleString("fr-FR", {
    maximumFractionDigits: 2,
  });
  return count && count > 0
    ? `${formatted}/5 (${countFactText(count)} notes)`
    : `${formatted}/5`;
}

/** @internal exported for unit tests */
export function mapBabelioMetadata(
  book: BabelioBook | null,
): MetadataResult | null {
  if (!book?.title) return null;

  const facts: MetadataFact[] = [
    {
      kind: "external-link",
      label: "Babelio",
      value: "Voir la fiche",
      url: book.sourceUrl,
      source: PROVIDER_KEY,
      confidence: 0.66,
      priority: 34,
    },
  ];

  if (book.ratingValue != null) {
    facts.push({
      kind: "rating",
      label: "Babelio",
      value: formatBabelioRating(book.ratingValue, book.ratingCount),
      source: PROVIDER_KEY,
      confidence: 0.64,
      priority: 52,
    });
  } else if (book.ratingCount || book.reviewCount || book.copies) {
    const parts: string[] = [];
    if (book.ratingCount) {
      parts.push(`${countFactText(book.ratingCount)} notes`);
    }
    if (book.reviewCount) {
      parts.push(`${countFactText(book.reviewCount)} critiques`);
    }
    if (book.copies) {
      parts.push(`${countFactText(book.copies)} lecteurs`);
    }
    facts.push({
      kind: "popularity",
      label: "Babelio",
      value: parts.join(" • "),
      source: PROVIDER_KEY,
      confidence: 0.52,
      priority: 18,
    });
  }

  for (const tag of book.tags.slice(0, 16)) {
    facts.push({
      kind: "tag",
      label: "Thème",
      value: tag,
      source: PROVIDER_KEY,
      confidence: 0.56,
      priority: 26,
    });
  }

  facts.push(
    ...bookFacts(PROVIDER_KEY, [
      ["publisher", book.publisher, { confidence: 0.58, priority: 24 }],
      [
        "series",
        book.seriesName,
        { confidence: 0.62, priority: 30, url: book.seriesUrl },
      ],
      [
        "volume",
        book.seriesPosition != null ? String(book.seriesPosition) : undefined,
        { confidence: 0.58, priority: 28 },
      ],
      ["barcode", book.barcode, { confidence: 0.5, priority: 36 }],
      ["releaseDate", book.releaseDate, { confidence: 0.58, priority: 23 }],
    ]),
  );

  if (book.readingAge) {
    facts.push({
      kind: "tag",
      label: "Âge",
      value: book.readingAge,
      source: PROVIDER_KEY,
      confidence: 0.54,
      priority: 20,
    });
  }

  const metadata: MetadataResult = {
    title: book.title,
    authors: book.authors.length
      ? book.authors.map((name) => ({ name }))
      : undefined,
    publishers: book.publisher ? [{ name: book.publisher }] : undefined,
    pageCount: book.pageCount,
    description: book.description,
    releaseDate: book.releaseDate,
    imageUrl: book.imageUrl,
    // Community ISBN is evidence only — do not promote to result.barcode.
    regionalTitles: [{ region: "fr", text: book.title }],
    attachments: catalogCoverAttachments(book.imageUrl, {
      title: book.title,
      role: "fr",
      source: PROVIDER_KEY,
    }),
    facts,
    externalIds: { babelio: book.id },
  };

  return {
    ...metadata,
    observations: observationsFromMetadataResult(metadata, {
      providerId: PROVIDER_KEY,
      providerLabel: "Babelio",
      sourceDocumentRole: "reference_record",
      sourceUrl: book.sourceUrl,
      evidenceSignals: ["title_match"],
      titleRole: "catalog_title",
      aliasRole: "provider_grouped_alias",
      imageRole: "cover_front",
      factRole: "structured_fact",
      language: "fr",
    }),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

export const babelioModule = defineProvider({
  info: {
    id: "babelio",
    label: "Babelio",
    types: ["books"],
    nameDatabase: true,
    capabilities: [
      "identify",
      "cover",
      "description",
      "rating",
      "people",
      "releaseDate",
      "pageCount",
    ],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    defaultLanguage: "fr",
    isRealBoxCover: true,
    coverUrlHost: "www.babelio.com",
    coverProvenanceRules: {
      catalog: ["www.babelio.com/couv/", "babelio.com/couv/"],
    },
    remoteImageReferer: "https://www.babelio.com/",
    remoteImageFallback: true,
    bookCoverPriority: "primary",
    requiresTitleAlignment: true,
    websiteUrl: "https://www.babelio.com/",
    notes:
      "Catalogue social FR (AJAX recherche + fiche microdata) : note /5, tags, résumé, série. ISBN communautaire = evidence only (pas de bootstrap barcode).",
  },
  evidence: {
    label: "Babelio",
    sourceWeight: 0.32,
    cleanCachedNames: true,
  },
  parseMetadataRecordIdFromUrl(url) {
    try {
      const parsed = new URL(url);
      if (!/babelio\.com$/i.test(parsed.hostname.replace(/^www\./i, ""))) {
        return null;
      }
      return parsed.pathname.match(/\/livres\/[^/]+\/(\d+)/i)?.[1] ?? null;
    } catch {
      return null;
    }
  },
  createMetadataAdapter() {
    return {
      id: "babelio",
      async resolve(ctx) {
        throwIfAborted(ctx.signal);
        const pinnedUrl = pinnedProviderRecordUrl(ctx, "babelio");
        if (pinnedUrl) {
          const pinned = mapBabelioMetadata(
            await fetchBabelioBook(pinnedUrl, ctx.signal),
          );
          if (pinned) return pinned;
        }
        return mapBabelioMetadata(
          await resolveBabelioMetadata({
            name: String(ctx.name || "").trim() || undefined,
            barcode: ctx.barcode ?? undefined,
            lookupQueries: ctx.lookupQueries,
            signal: ctx.signal,
          }),
        );
      },
    } satisfies MetadataProviderAdapter;
  },
  suggestDatabaseTitles: ({ cleanedName }) =>
    getBabelioSuggestions(cleanedName),
  metadataSearch: (query) => resolveBabelioMetadata({ name: query }),
  mappingProbe: {
    sampleInput: SAMPLE_QUERY,
    context: { name: SAMPLE_QUERY },
  },
  runMappingProbe: async () =>
    metadataProbe(
      mapBabelioMetadata(await resolveBabelioMetadata({ name: SAMPLE_QUERY })),
    ),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, { name: SAMPLE_QUERY });
    return collectBabelioMappingRawKeys(ctx.name);
  },
});
