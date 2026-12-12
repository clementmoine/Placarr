import {
  PROVIDER_MODULES,
  providersForType,
  type Capability,
  type MediaType,
  type ProviderInfo,
} from "@/core/catalog/catalog";
import {
  detectVideoGamePlatformKey,
  isVideoGamePlatformKey,
} from "@/core/identify/platforms/platforms";

const metadataSelectionCapabilities: Capability[] = [
  "identify",
  "description",
  "cover",
  "releaseDate",
  "rating",
  "ageRating",
  "people",
  "duration",
];

export function isPcLikeGamePlatform(platform?: string | null): boolean {
  if (!platform?.trim()) return false;
  const trimmed = platform.trim();
  if (isVideoGamePlatformKey(trimmed)) return trimmed === "pc";
  return detectVideoGamePlatformKey(trimmed) === "pc";
}

export function isMediaType(value: string): value is MediaType {
  return [
    "games",
    "movies",
    "musics",
    "books",
    "boardgames",
    "hardware",
    "tcg",
    "toys",
  ].includes(value);
}

export function metadataCandidatesForType(type: MediaType): ProviderInfo[] {
  return providersForType(type)
    .filter(
      (provider) =>
        provider.canonical ||
        provider.capabilities.some((capability) =>
          metadataSelectionCapabilities.includes(capability),
        ),
    )
    .sort((a, b) => Number(b.canonical) - Number(a.canonical));
}

const METADATA_QUOTA_BLOCKED_BY_PROVIDER_ID = new Map(
  PROVIDER_MODULES.filter((module) => module.isMetadataQuotaBlocked).map(
    (module) => [module.info.id, module.isMetadataQuotaBlocked!],
  ),
);

export function isMetadataProviderQuotaBlocked(providerId: string): boolean {
  return METADATA_QUOTA_BLOCKED_BY_PROVIDER_ID.get(providerId)?.() ?? false;
}
