import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { defineProvider } from "@/providers/shared/defineProvider";

import type { MetadataResult } from "@/types/metadataProvider";
import type { MetadataProviderAdapter } from "@/types/providerModule";

import { BLURAY_COM_BASE_URL, fetchBluRayComByTitle } from "./fetch";
import type { BluRayComProduct } from "./parse";
import { imageRole } from "@/core/enrich/media/imageRoles";

const PROVIDER_ID = "bluraycom";
const PROVIDER_LABEL = "Blu-ray.com";

export function mapBluRayComMetadata(
  product: BluRayComProduct | null,
): MetadataResult | null {
  if (!product) return null;

  const metadata: MetadataResult = {
    imageUrl: product.frontUrl,
    attachments: [
      {
        type: "cover",
        url: product.frontUrl,
        title: product.title,
        role: "front",
        source: PROVIDER_ID,
        sourceUrl: product.productUrl,
      },
      ...(product.backUrl
        ? [
            {
              type: "cover" as const,
              url: product.backUrl,
              title: product.title,
              role: imageRole("back"),
              source: PROVIDER_ID,
              sourceUrl: product.productUrl,
            },
          ]
        : []),
    ],
  };

  return {
    ...metadata,
    observations: observationsFromMetadataResult(metadata, {
      providerId: PROVIDER_ID,
      providerLabel: PROVIDER_LABEL,
      sourceDocumentRole: "catalog_product",
      sourceUrl: product.productUrl,
      sourceId: product.productId,
      evidenceSignals: ["title_match"],
      titleRole: "catalog_title",
      aliasRole: "provider_grouped_alias",
      imageRole: "cover_front",
      factRole: "structured_fact",
      externalIdRole: "provider_record_id",
      language: "en",
    }).map((observation) =>
      observation.kind === "image" && observation.url === product.backUrl
        ? { ...observation, role: "cover_back" }
        : observation,
    ),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

function createBluRayComAdapter(): MetadataProviderAdapter {
  return {
    id: PROVIDER_ID,
    async resolve(ctx) {
      if (ctx.type && ctx.type !== "movies") return null;
      return mapBluRayComMetadata(
        await fetchBluRayComByTitle(ctx.name, ctx.platform, ctx.signal),
      );
    },
  };
}

const SAMPLE_TITLE = "Any Given Sunday";
const SAMPLE_PLATFORM = "Blu-ray";

export const bluraycomModule = defineProvider({
  info: {
    id: PROVIDER_ID,
    label: PROVIDER_LABEL,
    types: ["movies"],
    capabilities: ["cover"],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: false,
    isSecondary: true,
    isRealBoxCover: true,
    defaultLanguage: "en",
    coverDefaultRegion: "us",
    coverUrlHost: "images.static-bluray.com",
    websiteUrl: BLURAY_COM_BASE_URL,
    notes:
      "Recherche de jaquettes par titre, au format Blu-ray, DVD ou UHD selon la plateforme. Images attestées : face avant et parfois dos ; pas de spine ni de face de disque. Le résultat dépend de l'édition que le site classe en premier et n'est pas confirmé par EAN.",
  },
  createMetadataAdapter: () => createBluRayComAdapter(),
  metadataSearch: async (query) =>
    mapBluRayComMetadata(await fetchBluRayComByTitle(query)),
  mappingProbe: {
    sampleInput: SAMPLE_TITLE,
    context: {
      name: SAMPLE_TITLE,
      platform: SAMPLE_PLATFORM,
      type: "movies",
    },
  },
  runMappingProbe: async () =>
    metadataProbe(
      mapBluRayComMetadata(
        await fetchBluRayComByTitle(SAMPLE_TITLE, SAMPLE_PLATFORM),
      ),
    ),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: SAMPLE_TITLE,
      platform: SAMPLE_PLATFORM,
      type: "movies",
    });
    return mappingRawKeysFromFetch(async () => {
      const product = await fetchBluRayComByTitle(
        ctx.name,
        ctx.platform || SAMPLE_PLATFORM,
      );
      return product ? mapBluRayComMetadata(product) : null;
    });
  },
});

export { fetchBluRayComByTitle };
