import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";
import type {
  BarcodeLookupType,
  MetadataProviderAdapter,
} from "@/types/providerModule";
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";

import {
  dvdfrBarcodeLookupTasks,
  fetchDvdfrByBarcode,
  fetchDvdfrByTitle,
  fetchDvdfrProduct,
} from "./fetch";
import type { DvdfrProduct } from "./parse";

const PROVIDER_ID = "dvdfr";
const PROVIDER_LABEL = "DVDfr";
const SAMPLE_BARCODE = "3760133691557";

/**
 * Comment la fiche a été trouvée. Par EAN, c'est l'édition de l'utilisateur.
 * Par titre, c'est une édition du même film sur le même support : on n'en
 * garde que ce qui vaut pour le film (titres, réalisateurs, résumé,
 * classification, jaquette du support), jamais l'EAN, l'éditeur vidéo, la
 * date de parution ni le format de cette édition-là.
 */
export type DvdfrMatch = "barcode" | "title";

function mapDvdfrMetadata(
  product: DvdfrProduct | null,
  match: DvdfrMatch = "barcode",
): MetadataResult | null {
  if (!product?.title) return null;
  const edition = match === "barcode";

  const facts: MetadataFact[] = [
    {
      kind: "external-link",
      label: PROVIDER_LABEL,
      value: "Voir la fiche",
      url: product.productUrl,
      source: PROVIDER_ID,
      confidence: 0.76,
      priority: 40,
    },
  ];
  if (edition) {
    facts.push({
      kind: "identifier",
      label: "EAN",
      value: product.barcode,
      source: PROVIDER_ID,
      confidence: 0.8,
      priority: 42,
    });
  }
  if (edition && product.editionLabel) {
    facts.push({
      kind: "edition",
      label: "Édition",
      value: product.editionLabel,
      url: product.productUrl,
      source: PROVIDER_ID,
      confidence: 0.72,
      priority: 33,
    });
  }
  if (edition && product.publisher) {
    facts.push({
      kind: "publisher",
      label: "Éditeur vidéo",
      value: product.publisher,
      source: PROVIDER_ID,
      confidence: 0.62,
      priority: 24,
    });
  }
  if (edition && product.releaseDate) {
    facts.push({
      kind: "release-date",
      label: "Parution vidéo",
      value: product.releaseDate,
      source: PROVIDER_ID,
      confidence: 0.64,
      priority: 26,
    });
  }
  if (edition && product.mediaFormat) {
    facts.push({
      kind: "media-format",
      label: "Support",
      value: product.mediaFormat,
      source: PROVIDER_ID,
      confidence: 0.7,
      priority: 34,
    });
  }
  if (product.ageRating) {
    facts.push({
      kind: "age-rating",
      label: "Classification",
      value: product.ageRating,
      source: PROVIDER_ID,
      confidence: 0.7,
      priority: 34,
    });
  }
  for (const director of product.directors) {
    facts.push({
      kind: "artist",
      label: "Réalisateur",
      value: director,
      source: PROVIDER_ID,
      confidence: 0.62,
      priority: 25,
    });
  }

  const metadata: MetadataResult = {
    title: product.title,
    barcode: edition ? product.barcode : undefined,
    description: product.description,
    releaseDate: edition ? product.releaseDate : undefined,
    imageUrl: product.imageUrl ?? undefined,
    attachments: product.imageUrl
      ? [
          {
            type: "cover",
            url: product.imageUrl,
            title: product.title,
            role: "front",
            source: PROVIDER_ID,
            sourceUrl: product.productUrl,
          },
        ]
      : undefined,
    aliases: product.originalTitle ? [product.originalTitle] : undefined,
    regionalTitles: [{ region: "fr", text: product.title }],
    publishers:
      edition && product.publisher ? [{ name: product.publisher }] : undefined,
    facts,
    externalIds: edition ? { dvdfr: product.barcode } : undefined,
  };

  return {
    ...metadata,
    observations: observationsFromMetadataResult(metadata, {
      providerId: PROVIDER_ID,
      providerLabel: PROVIDER_LABEL,
      sourceDocumentRole: "catalog_product",
      sourceUrl: product.productUrl,
      evidenceSignals: [
        edition ? "barcode_match" : "title_match",
        "structured_data",
      ],
      titleRole: "catalog_title",
      aliasRole: "provider_grouped_alias",
      imageRole: "cover_front",
      factRole: "structured_fact",
      externalIdRole: "provider_record_id",
      language: "fr",
    }).map((observation) =>
      observation.kind === "alias" &&
      observation.value === product.originalTitle
        ? { ...observation, language: "unknown" }
        : observation,
    ),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

function createDvdfrAdapter(): MetadataProviderAdapter {
  return {
    id: PROVIDER_ID,
    async resolve(ctx) {
      if (ctx.type && ctx.type !== "movies") return null;
      const barcode = normalizeProductBarcode(ctx.barcode);
      if (barcode) {
        const productUrl = ctx.providerRecordUrls?.[PROVIDER_ID];
        const product = productUrl
          ? await fetchDvdfrProduct(productUrl, barcode, ctx.signal)
          : await fetchDvdfrByBarcode(barcode, ctx.signal);
        return mapDvdfrMetadata(product);
      }
      // Sans EAN : recherche par titre, au support de l'étagère (« DVD »,
      // « Blu-ray »), à chaque passage plutôt que via une fiche mémorisée
      // (l'étagère ou le titre ont pu changer).
      const year = Number(ctx.releaseDate?.match(/^\d{4}/)?.[0]);
      return mapDvdfrMetadata(
        await fetchDvdfrByTitle(
          ctx.name,
          { format: ctx.shelfName, year: year || null },
          ctx.signal,
        ),
        "title",
      );
    },
  };
}

export const dvdfrModule = defineProvider({
  info: {
    id: PROVIDER_ID,
    label: PROVIDER_LABEL,
    types: ["movies"],
    capabilities: [
      "identify",
      "cover",
      "description",
      "releaseDate",
      "people",
      "ageRating",
    ],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    isRealBoxCover: true,
    defaultLanguage: "fr",
    coverUrlHost: "images.epagine.fr",
    websiteUrl: "https://www.dvdfr.com/",
    notes:
      "Fiches de DVD, Blu-ray et UHD par EAN, ou par titre exact quand l'objet n'a pas d'EAN (édition du support de l'étagère ; seules les infos du film sont reprises, pas l'EAN, l'éditeur ni la date de cette édition). Byparr est utilisé automatiquement en cas de blocage. Image attestée : face avant uniquement ; aucun dos, aucune tranche ni face de disque typés.",
    mappingProbeConfigHint:
      "L'accès aux fiches est protégé ; configurer BYPARR_URL pour le probe live.",
  },
  evidence: {
    label: PROVIDER_LABEL,
    sourceWeight: 0.3,
    canonical: false,
    cleanCachedNames: true,
  },
  buildBarcodeTasks(_deps, type: BarcodeLookupType, { barcode }) {
    return dvdfrBarcodeLookupTasks(type, barcode);
  },
  barcodeLookupSlots: { dvdfr: () => null },
  buildBarcodeSources(payload) {
    const hit = payload.dvdfr;
    if (!hit?.title) return [];
    return [
      {
        mediaType: "movies",
        label: PROVIDER_LABEL,
        products: [
          { name: hit.title, coverUrl: hit.imageUrl },
          ...(hit.aliases ?? []).map((alias) => ({
            name: alias,
            coverUrl: hit.imageUrl,
            isAlias: true,
          })),
        ],
      },
    ];
  },
  createMetadataAdapter: () => createDvdfrAdapter(),
  metadataSearch: async (query) =>
    mapDvdfrMetadata(await fetchDvdfrByTitle(query), "title"),
  testHandlers: {
    "dvdfr-barcode": {
      label: "DVDfr - Barcode",
      kind: "metadata-barcode",
      run: async (query) => mapDvdfrMetadata(await fetchDvdfrByBarcode(query)),
    },
  },
  mappingProbe: {
    sampleInput: SAMPLE_BARCODE,
    context: {
      name: "Shin Godzilla",
      barcode: SAMPLE_BARCODE,
      type: "movies",
    },
  },
  runMappingProbe: async () =>
    metadataProbe(mapDvdfrMetadata(await fetchDvdfrByBarcode(SAMPLE_BARCODE))),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: "Shin Godzilla",
      barcode: SAMPLE_BARCODE,
      type: "movies",
    });
    return mappingRawKeysFromFetch(() =>
      fetchDvdfrByBarcode(ctx.barcode || SAMPLE_BARCODE),
    );
  },
});

export { mapDvdfrMetadata, fetchDvdfrByBarcode };

declare module "@/core/identify/lookup/payload" {
  interface BarcodeLookupSlots {
    dvdfr: BarcodeMetadataHit | null;
  }
}
