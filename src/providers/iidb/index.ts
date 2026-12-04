import { listProbe } from "@/lib/dev/mappingProbe";
import { defineProvider } from "@/providers/shared/defineProvider";
import type { PlatformArtSuggestion } from "@/types/providerModule";

import {
  fetchIidbPlatformAssets,
  fetchIidbPlatforms,
  iidbPlatformsForKey,
} from "./fetch";
import {
  IIDB_BASE_URL,
  iidbPlatformAssetPageUrl,
  type IidbPlatformAsset,
} from "./parse";

const PROVIDER_ID = "iidb";
const PROVIDER_LABEL = "iiDB";
/** Deux plateformes au plus (« Mega Drive » et « Genesis ») : le reste est rare. */
const MAX_PLATFORMS = 2;
const SAMPLE_PLATFORM = "switch";

function suggestionFromAsset(asset: IidbPlatformAsset): PlatformArtSuggestion {
  return {
    url: asset.rawUrl,
    previewUrl: asset.previewUrl,
    kind: asset.kind === "platform_logo" ? "logo" : "icon",
    width: asset.width,
    height: asset.height,
    tags: asset.tags,
    provider: PROVIDER_ID,
    providerLabel: PROVIDER_LABEL,
    sourceUrl: iidbPlatformAssetPageUrl(asset.platformId, asset.kind),
    author: asset.author,
    credits: asset.credits,
    originUrl: asset.sourceUrl,
    observedAt: asset.createdAt,
  };
}

/**
 * Ordre de la source : logos avant icônes (un mot-symbole se lit mieux sur
 * une tuile large), puis les plus appréciés de la communauté.
 */
export function iidbPlatformArtSuggestions(
  assets: readonly IidbPlatformAsset[],
): PlatformArtSuggestion[] {
  return [...assets]
    .sort(
      (a, b) =>
        Number(a.kind !== "platform_logo") -
          Number(b.kind !== "platform_logo") ||
        b.likeCount - a.likeCount ||
        b.id - a.id,
    )
    .map(suggestionFromAsset);
}

async function suggestIidbPlatformArt(input: {
  platformKey: string;
  signal?: AbortSignal;
}): Promise<PlatformArtSuggestion[]> {
  const platforms = iidbPlatformsForKey(
    await fetchIidbPlatforms(input.signal),
    input.platformKey,
  ).slice(0, MAX_PLATFORMS);
  const pages = await Promise.all(
    platforms.flatMap((platform) =>
      (["platform_logo", "platform_icon"] as const).map((kind) =>
        fetchIidbPlatformAssets(platform.id, kind, input.signal).catch(
          (error: unknown) => {
            console.warn(
              `[iiDB] ${kind} de la plateforme ${platform.id} injoignables`,
              error,
            );
            return [];
          },
        ),
      ),
    ),
  );
  return iidbPlatformArtSuggestions(pages.flat());
}

export const iidbModule = defineProvider({
  info: {
    id: PROVIDER_ID,
    label: PROVIDER_LABEL,
    types: ["games"],
    capabilities: ["platformArt"],
    auth: { kind: "none" },
    supplyMode: "api_live",
    canonical: false,
    isSecondary: true,
    defaultLanguage: "unknown",
    coverUrlHost: "assets.iisu.network",
    remoteImageReferer: `${IIDB_BASE_URL}/`,
    websiteUrl: IIDB_BASE_URL,
    notes:
      "Base d'images communautaire du lanceur iiSU. Sert les logos et icônes de plateformes proposés pour habiller une étagère de jeux (rattachement par le nom exact de la plateforme). Images déposées par la communauté, avec auteur et origine déclarée ; les jaquettes « iiSU » sont redessinées et ne servent pas de couverture.",
  },
  healthCheckUrl: `${IIDB_BASE_URL}/api/v1/platforms/199`,
  suggestPlatformArt: suggestIidbPlatformArt,
  mappingProbe: {
    sampleInput: "Nintendo Switch",
    context: { name: "Nintendo Switch", type: "games", platform: "switch" },
  },
  runMappingProbe: async () =>
    listProbe(
      (await suggestIidbPlatformArt({ platformKey: SAMPLE_PLATFORM })).map(
        (suggestion) => ({
          ...suggestion,
          name: `${suggestion.kind} — ${suggestion.author ?? suggestion.providerLabel}`,
        }),
      ),
    ),
});
