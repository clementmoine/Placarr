import {
  makeObservationUsage,
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { catalogAliasesFromNames } from "@/core/enrich/aliases";
import { imageRole, type ImageFace } from "@/core/enrich/media/imageRoles";
import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import { detectPlatformKey } from "@/core/identify/query";
import { metadataTitleSimilarity } from "@/core/enrich/titles/titleSimilarity";
import {
  mapLanguageNameToAttachmentRole,
  resolveLocaleRegion,
} from "@/core/locale/preference";
import { sanitizePublicCitationUrl } from "@/core/enrich/citations/publicCitationUrl";
import { cleanHtmlText } from "@/providers/shared/jsonLdHtml";
import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import type {
  ImageObservationRole,
  MetadataObservation,
  ObservationEvidenceSignal,
} from "@/types/metadataObservation";

import type {
  MobyGamesCoverGroup,
  MobyGamesGame,
  MobyGamesGamePlatform,
  MobyGamesImage,
  MobyGamesPlatformRef,
} from "./fetch";

export const MOBYGAMES_PROVIDER_ID = "mobygames";
export const MOBYGAMES_LABEL = "MobyGames";

/** Rôles de société tels que MobyGames les écrit dans `releases[].companies`. */
const PUBLISHER_ROLE = "published by";
const DEVELOPER_ROLE = "developed by";
/** Catégories de genres qui disent *ce qu'est* le jeu ; le reste devient tags. */
const GENRE_CATEGORIES = new Set(["basic genres", "gameplay"]);
const PLAYER_ATTRIBUTE_PREFIX = "number of players";
const MAX_SCREENSHOTS = 8;

/** Les échantillons de la doc sont en `http://` ; on cite et on charge en https. */
export function mobyHttps(url?: string | null): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(
    /^http:\/\/((?:[\w-]+\.)*mobygames\.com)\b/i,
    "https://$1",
  );
}

/** Plateforme MobyGames dont le nom désigne la même console que la demande. */
export function matchMobyGamesPlatform(
  platforms: readonly MobyGamesPlatformRef[],
  requested?: string | null,
): MobyGamesPlatformRef | null {
  const wanted = detectPlatformKey(requested);
  if (!wanted) return null;
  return (
    platforms.find(
      (platform) => detectPlatformKey(platform.platform_name) === wanted,
    ) ?? null
  );
}

/** Meilleur score de titre, titre principal et titres alternatifs confondus. */
export function scoreMobyGamesTitle(
  requested: string,
  game: MobyGamesGame,
): number {
  const names = [
    game.title,
    ...(game.alternate_titles ?? []).map((entry) => entry.title),
  ].filter((name): name is string => Boolean(name?.trim()));
  return Math.max(
    0,
    ...names.map((name) => metadataTitleSimilarity(requested, name)),
  );
}

export const MIN_MOBYGAMES_TITLE_SCORE = 0.6;

export function pickBestMobyGamesGame(
  games: readonly MobyGamesGame[],
  requested: string,
  platform?: MobyGamesPlatformRef | null,
): MobyGamesGame | null {
  let best: { game: MobyGamesGame; score: number } | null = null;
  for (const game of games) {
    let score = scoreMobyGamesTitle(requested, game);
    if (score < MIN_MOBYGAMES_TITLE_SCORE) continue;
    if (
      platform &&
      game.platforms?.some(
        (entry) => entry.platform_id === platform.platform_id,
      )
    ) {
      score += 0.2;
    }
    if (!best || score > best.score) best = { game, score };
  }
  return best?.game ?? null;
}

/** Région d'un groupe de jaquettes : premier pays que le core sait résoudre. */
export function regionForCountries(
  countries?: readonly string[] | null,
): string | undefined {
  for (const country of countries ?? []) {
    const region = resolveLocaleRegion(country);
    if (region) return region;
  }
  return undefined;
}

/** Libellé « scan of » de MobyGames → face de l'objet (`null` : non décrite). */
function mobyScanFace(scanOf: string): ImageFace | null {
  const kind = scanOf.toLowerCase();
  if (kind === "front cover") return "front";
  if (kind === "back cover") return "back";
  if (kind === "media") return "support";
  if (kind.startsWith("spine")) return "spine";
  if (kind.startsWith("manual")) return "manual";
  return null;
}

export function buildMobyGamesCoverAttachments(
  groups: readonly MobyGamesCoverGroup[],
  sourceUrl?: string,
): MetadataAttachment[] {
  const attachments: MetadataAttachment[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    const region = regionForCountries(group.countries);
    const countries = (group.countries ?? []).join(", ");
    for (const cover of group.covers ?? []) {
      const url = mobyHttps(cover.image);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const scanOf = cover.scan_of?.trim() || "";
      const face = mobyScanFace(scanOf);
      const type: MetadataAttachment["type"] =
        face === "front" ? "cover" : "image";
      const role = face && face !== "front" ? imageRole(face, region) : region;
      attachments.push({
        type,
        role,
        url,
        title: [scanOf, countries].filter(Boolean).join(" — ") || undefined,
        width: cover.width ?? undefined,
        height: cover.height ?? undefined,
        sourceUrl,
        source: MOBYGAMES_PROVIDER_ID,
      });
    }
  }
  return attachments;
}

export function buildMobyGamesScreenshotAttachments(
  screenshots: readonly MobyGamesImage[],
  sourceUrl?: string,
): MetadataAttachment[] {
  return screenshots.slice(0, MAX_SCREENSHOTS).flatMap((shot) => {
    const url = mobyHttps(shot.image);
    if (!url) return [];
    return [
      {
        type: "screenshot" as const,
        url,
        title: shot.caption?.trim() || undefined,
        width: shot.width ?? undefined,
        height: shot.height ?? undefined,
        sourceUrl,
        source: MOBYGAMES_PROVIDER_ID,
      },
    ];
  });
}

/**
 * Titres alternatifs : tous deviennent alias ; seuls ceux dont la description
 * nomme une langue (« French title ») deviennent titres régionaux. « PSX title »
 * ne dit rien d'une région : il reste un simple alias.
 */
export function buildMobyGamesRegionalTitles(
  game: MobyGamesGame,
): { region?: string; text: string }[] {
  return (game.alternate_titles ?? []).flatMap((entry) => {
    const text = entry.title?.trim();
    const language = entry.description?.match(/^\s*([a-z]+)\s+title\b/i)?.[1];
    if (!text || !language) return [];
    const role = mapLanguageNameToAttachmentRole(language);
    // `wor` est le repli de la fonction : on ne le garde que pour l'anglais.
    if (role === "wor" && language.toLowerCase() !== "english") return [];
    return [{ region: role, text }];
  });
}

function companiesWithRole(
  platform: MobyGamesGamePlatform | null,
  role: string,
): string[] {
  const names = new Set<string>();
  for (const release of platform?.releases ?? []) {
    for (const company of release.companies ?? []) {
      if (company.role?.trim().toLowerCase() !== role) continue;
      const name = company.company_name?.trim();
      if (name) names.add(name);
    }
  }
  return [...names];
}

function formatScore(score: number): string {
  return `${score.toFixed(1).replace(/\.0$/, "")}/10`;
}

function buildFacts(
  game: MobyGamesGame,
  platform: MobyGamesGamePlatform | null,
  gameUrl?: string,
): MetadataFact[] {
  const facts: MetadataFact[] = [];
  const base = { source: MOBYGAMES_PROVIDER_ID, url: gameUrl };

  if (gameUrl) {
    facts.push({
      ...base,
      kind: "external-link",
      label: MOBYGAMES_LABEL,
      value: "Voir la fiche",
      confidence: 0.75,
      priority: 40,
    });
  }

  const genres = game.genres ?? [];
  const genreNames = genres
    .filter((genre) =>
      GENRE_CATEGORIES.has(genre.genre_category?.trim().toLowerCase() ?? ""),
    )
    .map((genre) => genre.genre_name.trim())
    .filter(Boolean);
  if (genreNames.length > 0) {
    facts.push({
      ...base,
      kind: "genre",
      label: "Genres",
      value: [...new Set(genreNames)].slice(0, 5).join(" • "),
      confidence: 0.66,
      priority: 42,
    });
  }
  const tagNames = genres
    .filter(
      (genre) =>
        !GENRE_CATEGORIES.has(genre.genre_category?.trim().toLowerCase() ?? ""),
    )
    .map((genre) => genre.genre_name.trim())
    .filter(Boolean);
  if (tagNames.length > 0) {
    facts.push({
      ...base,
      kind: "tag",
      label: "Thèmes",
      value: [...new Set(tagNames)].slice(0, 8).join(" • "),
      confidence: 0.55,
      priority: 20,
    });
  }

  const developers = companiesWithRole(platform, DEVELOPER_ROLE);
  if (developers.length > 0) {
    facts.push({
      ...base,
      kind: "developer",
      label: "Développeur",
      value: developers.slice(0, 3).join(" • "),
      confidence: 0.7,
      priority: 46,
    });
  }

  if (typeof game.moby_score === "number" && game.moby_score > 0) {
    facts.push({
      ...base,
      kind: "rating",
      label: MOBYGAMES_LABEL,
      value: formatScore(game.moby_score),
      confidence: 0.62,
      priority: 70,
    });
  }

  const players = (platform?.attributes ?? [])
    .filter((attribute) =>
      attribute.attribute_category_name
        ?.trim()
        .toLowerCase()
        .startsWith(PLAYER_ATTRIBUTE_PREFIX),
    )
    .map((attribute) => attribute.attribute_name?.trim())
    .filter((name): name is string => Boolean(name));
  if (players.length > 0) {
    facts.push({
      ...base,
      kind: "players",
      label: "Joueurs",
      value: [...new Set(players)].join(" • "),
      confidence: 0.6,
      priority: 38,
    });
  }

  return facts;
}

function imageObservationRole(
  attachment: MetadataAttachment,
): ImageObservationRole {
  if (attachment.type === "screenshot") return "screenshot";
  if (attachment.type === "cover") return "cover_front";
  if (attachment.role === "back" || attachment.role?.startsWith("back-")) {
    return "cover_back";
  }
  if (attachment.role === "spine" || attachment.role?.startsWith("spine-")) {
    return "cover_spine";
  }
  return "gallery_image";
}

function imageRegion(role?: string): string | null {
  if (!role) return null;
  if (role === "support") return null;
  if (role.endsWith("-support")) return role.slice(0, -"-support".length);
  const match = role.match(/^(?:back|spine)(?:-(.+))?$/);
  if (match) return match[1] ?? null;
  return role;
}

export type MobyGamesMappingInput = {
  game: MobyGamesGame;
  /** Fiche plateforme (`/games/{id}/platforms/{pid}`) quand une plateforme est connue. */
  platform?: MobyGamesGamePlatform | null;
  coverGroups?: readonly MobyGamesCoverGroup[];
  screenshots?: readonly MobyGamesImage[];
  /** La plateforme demandée figure parmi celles du jeu. */
  platformMatched?: boolean;
  /** Date de lecture de l'API (provenance). */
  observedAt: string;
};

export function mapMobyGamesGame(
  input: MobyGamesMappingInput,
): MetadataResult | null {
  const { game } = input;
  const platform = input.platform ?? null;
  const title = game.title?.trim();
  if (!title) return null;

  // Citation = la fiche du jeu, jamais la racine du site.
  const gameUrl =
    sanitizePublicCitationUrl(mobyHttps(game.moby_url)) ?? undefined;
  const coverAttachments = buildMobyGamesCoverAttachments(
    input.coverGroups ?? [],
    gameUrl,
  );
  const screenshotAttachments = buildMobyGamesScreenshotAttachments(
    input.screenshots?.length
      ? input.screenshots
      : (game.sample_screenshots ?? []),
    gameUrl,
  );
  const sampleCoverUrl = mobyHttps(game.sample_cover?.image);
  const frontCover = coverAttachments.find((entry) => entry.type === "cover");
  const imageUrl = frontCover?.url ?? sampleCoverUrl;
  const attachments = [...coverAttachments, ...screenshotAttachments];
  if (!frontCover && sampleCoverUrl) {
    // Couverture « échantillon » : plateformes connues, région inconnue.
    attachments.unshift({
      type: "cover",
      url: sampleCoverUrl,
      width: game.sample_cover?.width ?? undefined,
      height: game.sample_cover?.height ?? undefined,
      sourceUrl: gameUrl,
      source: MOBYGAMES_PROVIDER_ID,
    });
  }

  const regionalTitles = buildMobyGamesRegionalTitles(game);
  const aliases = catalogAliasesFromNames(
    title,
    (game.alternate_titles ?? []).map((entry) => entry.title),
  );
  const publishers = companiesWithRole(platform, PUBLISHER_ROLE).map(
    (name) => ({
      name,
    }),
  );
  const facts = buildFacts(game, platform, gameUrl);
  const platformName =
    platform?.platform_name ??
    (game.platforms?.length === 1
      ? game.platforms[0].platform_name
      : undefined);
  const releaseDate =
    platform?.first_release_date ??
    (game.platforms?.length === 1
      ? game.platforms[0].first_release_date
      : undefined);

  const result = withMetadataPlatformKeys({
    title,
    platformKey: detectPlatformKey(platformName) ?? undefined,
    description: cleanHtmlText(game.description),
    releaseDate: releaseDate || undefined,
    imageUrl,
    attachments: attachments.length > 0 ? attachments : undefined,
    publishers: publishers.length > 0 ? publishers : undefined,
    aliases,
    regionalTitles: regionalTitles.length > 0 ? regionalTitles : undefined,
    facts: facts.length > 0 ? facts : undefined,
    externalIds: { [MOBYGAMES_PROVIDER_ID]: String(game.game_id) },
  });

  return {
    ...result,
    observations: buildObservations(result, {
      gameId: game.game_id,
      gameUrl,
      observedAt: input.observedAt,
      platformMatched: input.platformMatched === true,
    }),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

function buildObservations(
  metadata: MetadataResult,
  options: {
    gameId: number;
    gameUrl?: string;
    observedAt: string;
    platformMatched: boolean;
  },
): MetadataObservation[] {
  const evidenceSignals: ObservationEvidenceSignal[] = ["title_match"];
  if (options.platformMatched) evidenceSignals.push("platform_match");
  const provenance = {
    providerId: MOBYGAMES_PROVIDER_ID,
    providerLabel: MOBYGAMES_LABEL,
    sourceDocumentRole: "reference_record" as const,
    sourceUrl: options.gameUrl,
    sourceId: String(options.gameId),
    observedAt: options.observedAt,
    evidenceSignals,
  };

  const observations = observationsFromMetadataResult(
    { ...metadata, imageUrl: undefined, attachments: undefined },
    {
      ...provenance,
      titleRole: "object_title",
      aliasRole: "provider_grouped_alias",
      imageRole: "cover_front",
      factRole: "structured_fact",
      externalIdRole: "provider_record_id",
      language: "en",
    },
  );

  for (const attachment of metadata.attachments ?? []) {
    const role = imageObservationRole(attachment);
    observations.push({
      kind: "image",
      role,
      type: attachment.type,
      url: attachment.url,
      title: attachment.title ?? null,
      region:
        attachment.type === "screenshot" ? null : imageRegion(attachment.role),
      width: attachment.width ?? null,
      height: attachment.height ?? null,
      provenance,
      usage: makeObservationUsage({
        displayCandidate: true,
        evidence:
          role === "cover_front" || role === "cover_back" ? "strong" : "normal",
      }),
    });
  }

  return observations;
}
