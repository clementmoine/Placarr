import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";

import type { MetadataResult } from "@/types/metadataProvider";
import type { ObservationEvidenceSignal } from "@/types/metadataObservation";
import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import {
  fetchCoverFromCoverProjectCdn,
  resolveCoverProjectPlatformKey,
} from "./cdnLookup";
import { coverRegionRoleFromReleaseSignals } from "@/core/locale/preference";
import {
  coverProjectSearchUrl,
  fetchCoverFromCoverProjectSite,
} from "./search";

/** Rôle historique des adresses CDN devinées (pas de pays connu). */
const COVERPROJECT_CDN_REGION = "eu";

type CoverProjectCover = {
  url: string;
  /** Page qui atteste la jaquette : page du jeu, sinon recherche du titre. */
  sourceUrl: string;
  role?: string;
};

/**
 * Jaquette Cover Project : adresses CDN devinées d'abord (quelques HEAD), puis
 * la recherche du site et la page du jeu aligné (deux rendus anti-bot).
 */
async function resolveCoverProjectCover(
  name: string,
  platformName: string,
): Promise<CoverProjectCover | null> {
  const cdnCover = await fetchCoverFromCoverProjectCdn(name, platformName);
  if (cdnCover) {
    return {
      url: cdnCover,
      sourceUrl: coverProjectSearchUrl(name),
      role: COVERPROJECT_CDN_REGION,
    };
  }
  const siteCover = await fetchCoverFromCoverProjectSite(name, platformName);
  if (!siteCover) return null;
  return {
    url: siteCover.url,
    sourceUrl: siteCover.sourceUrl,
    role: coverRegionRoleFromReleaseSignals(siteCover.country),
  };
}

export async function fetchCoverFromCoverProject(
  name: string,
  platformName: string,
): Promise<string | null> {
  return (await resolveCoverProjectCover(name, platformName))?.url ?? null;
}

export async function fetchFromCoverProject(
  name: string,
  platform?: string | null,
): Promise<MetadataResult | null> {
  const cover = await resolveCoverProjectCover(name, platform || "");
  if (!cover) return null;
  const coverUrl = cover.url;

  const platformKey = resolveCoverProjectPlatformKey(name, platform || "");
  const metadata: MetadataResult = withMetadataPlatformKeys(
    {
      imageUrl: coverUrl,
      platformKey: platformKey || undefined,
      attachments: [
        {
          type: "cover",
          url: coverUrl,
          source: "coverproject",
          ...(cover.role ? { role: cover.role } : {}),
        },
      ],
    },
    platformKey,
  );
  const evidenceSignals: ObservationEvidenceSignal[] = [
    "structured_data",
    "title_match",
  ];
  if (platform?.trim()) {
    evidenceSignals.push("platform_match");
  }

  return {
    ...metadata,
    observations: observationsFromMetadataResult(
      {
        ...metadata,
        imageUrl: undefined,
      },
      {
        providerId: "coverproject",
        providerLabel: "Cover Project",
        sourceDocumentRole: "reference_record",
        sourceUrl: cover.sourceUrl,
        evidenceSignals,
        titleRole: "object_title",
        aliasRole: "provider_grouped_alias",
        imageRole: "cover_front",
        factRole: "structured_fact",
        language: "neutral",
      },
    ),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}
