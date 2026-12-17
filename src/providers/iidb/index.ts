import { listProbe } from "@/lib/dev/mappingProbe";
import { defineProvider } from "@/providers/shared/defineProvider";
import type { ShelfArtSuggestion } from "@/types/providerModule";

import { iidbShelfArtCatalogue, readIidbShelfArtCatalogue } from "./catalogue";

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
import { createLog } from "@/lib/log";

const iiDBLog = createLog("iiDB");

const PROVIDER_ID = "iidb";
const PROVIDER_LABEL = "iiDB";
/** Deux plateformes au plus (« Mega Drive » et « Genesis ») : le reste est rare. */
const MAX_PLATFORMS = 2;
const SAMPLE_PLATFORM = "switch";

function suggestionFromAsset(asset: IidbPlatformAsset): ShelfArtSuggestion {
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
): ShelfArtSuggestion[] {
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

async function suggestIidbShelfArt(input: {
  platformKey?: string | null;
  signal?: AbortSignal;
}): Promise<ShelfArtSuggestion[]> {
  if (!input.platformKey) return [];
  const platforms = iidbPlatformsForKey(
    await fetchIidbPlatforms(input.signal),
    input.platformKey,
  ).slice(0, MAX_PLATFORMS);
  const pages = await Promise.all(
    platforms.flatMap((platform) =>
      (["platform_logo", "platform_icon"] as const).map((kind) =>
        fetchIidbPlatformAssets(platform.id, kind, input.signal).catch(
          (error: unknown) => {
            iiDBLog.warn(
              `${kind} de la plateforme ${platform.id} injoignables`,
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
    capabilities: ["shelfArt"],
    auth: { kind: "none" },
    supplyMode: "api_live",
    canonical: false,
    isSecondary: true,
    defaultLanguage: "unknown",
    shelfArtOrigins: [{ prefix: "https://assets.iisu.network/" }],
    coverUrlHost: "assets.iisu.network",
    remoteImageReferer: `${IIDB_BASE_URL}/`,
    websiteUrl: IIDB_BASE_URL,
    notes:
      "Base d'images communautaire du lanceur iiSU. Sert les logos et icônes de plateformes pour les étagères correspondantes (rattachement par le nom exact de la plateforme). Images déposées par la communauté, avec auteur et origine déclarée ; les jaquettes « iiSU » sont redessinées et ne servent pas de couverture.",
  },
  healthCheckUrl: `${IIDB_BASE_URL}/api/v1/platforms/199`,
  suggestShelfArt: suggestIidbShelfArt,
  catalog: iidbShelfArtCatalogue,
  listShelfArtCatalogue: () =>
    readIidbShelfArtCatalogue().flatMap(({ platform, assets }) =>
      iidbPlatformArtSuggestions(assets).map((art) => ({
        name: platform.name,
        art,
      })),
    ),
  mappingProbe: {
    sampleInput: "Nintendo Switch",
    context: { name: "Nintendo Switch", type: "games", platform: "switch" },
  },
  runMappingProbe: async () =>
    listProbe(
      (await suggestIidbShelfArt({ platformKey: SAMPLE_PLATFORM })).map(
        (suggestion) => ({
          ...suggestion,
          name: `${suggestion.kind} — ${suggestion.author ?? suggestion.providerLabel}`,
        }),
      ),
    ),
});
