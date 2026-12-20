import { httpGet } from "@/lib/http/httpClient";
import { editDistance } from "@/lib/text/editDistance";
import {
  METADATA_TITLE_ALIGN_FLOOR,
  metadataTitleSimilarity,
} from "@/core/enrich/titleMatching";

import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import { buildFranchiseFact } from "@/core/enrich/facts/franchiseFact";
import { catalogAliasesFromNames } from "@/core/enrich/aliases";
import { imageRole } from "@/core/enrich/media/imageRoles";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const tmdbLog = createLog("TMDB");

export type TMDBSeriesIntent = {
  isSeriesLike: boolean;
  searchTitle: string;
  seasonNumber?: number;
};

/** Fields of the TMDB detail endpoints this resolver reads. */
type TMDBDetails = {
  adult?: boolean;
  overview?: string;
  homepage?: string;
  imdb_id?: string;
  runtime?: number;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  name?: string;
  original_name?: string;
  original_title?: string;
  original_language?: string;
  origin_country?: unknown;
  episode_run_time?: unknown;
  genres?: unknown;
  created_by?: Array<{ name: string; profile_path?: string | null }>;
  production_countries?: unknown;
  production_companies?: Array<{ name: string; logo_path: string }>;
  belongs_to_collection?: { name?: string } | null;
};

type TMDBCredits = {
  crew: Array<{ job: string; name: string; profile_path: string }>;
};

type TMDBImages = {
  posters?: TMDBImage[];
  backdrops?: TMDBImage[];
  logos?: TMDBImage[];
};

export type TMDBSearchResult = {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
};

type TMDBImage = {
  file_path: string;
  iso_639_1?: string | null;
  width?: number;
  height?: number;
  vote_average?: number;
};

export async function fetchTMDBImages(
  kind: "movie" | "tv",
  id: number,
  options: {
    signal?: AbortSignal;
    includeLanguages?: string;
    cacheTtlMs?: number;
  } = {},
): Promise<TMDBImages> {
  const { signal, includeLanguages, cacheTtlMs } = options;
  const params = new URLSearchParams({
    api_key: readEnv("TMDB_API_KEY") || "",
  });
  if (includeLanguages) params.set("include_image_language", includeLanguages);
  const { data } = await httpGet<TMDBImages>(
    `https://api.themoviedb.org/3/${kind}/${id}/images?${params}`,
    { signal, cacheTtlMs },
  );
  return data;
}

type TMDBAlternativeTitle = {
  title?: string;
  name?: string;
  iso_3166_1?: string;
  type?: string;
};
type TMDBCertificationCountry = {
  iso_3166_1?: string;
  rating?: string;
  release_dates?: Array<{ certification?: string }>;
};
type TMDBNamedEntry = { name?: string; iso_3166_1?: string };
type TMDBSeasonDetails = {
  poster_path?: string | null;
  air_date?: string | null;
  overview?: string | null;
};

// Map a TMDB image language (iso_639_1) to a display-region role so the cover
// scorer can prefer the French artwork (France > Europe > World > …). A textless
// image (no language) is the neutral international "wor".
/**
 * Titres alternatifs avec le pays où ils ont cours (`iso_3166_1`), tels que
 * TMDB les déclare : le cœur classe les régions, la source ne fait que dire.
 */
export function tmdbRegionalTitles(
  titles: TMDBAlternativeTitle[],
): { region: string; text: string }[] {
  return titles.flatMap((entry) => {
    const text = (entry.title || entry.name || "").trim();
    const region = entry.iso_3166_1?.trim().toLowerCase();
    return text && region ? [{ region, text }] : [];
  });
}

export function tmdbImageRole(iso?: string | null): string | undefined {
  const lang = (iso || "").toLowerCase().trim();
  if (!lang) return "wor";
  if (lang === "fr") return "fr";
  if (lang === "ja") return "jp";
  if (lang === "en") return "us";
  if (
    ["de", "es", "it", "nl", "pt", "sv", "da", "no", "fi", "pl", "cs"].includes(
      lang,
    )
  ) {
    return "eu";
  }
  return undefined;
}

/**
 * Les « posters » de TMDB sont les affiches de l'œuvre (sortie, diffusion),
 * pas la jaquette d'une édition DVD ou Blu-ray : face `poster` du vocabulaire
 * commun, avec la région de leur langue.
 */
export function tmdbPosterRole(iso?: string | null): string {
  return imageRole("poster", tmdbImageRole(iso));
}

export function parseTMDBSeriesIntent(
  name: string,
  cleanSearchQuery: (value: string) => string,
): TMDBSeriesIntent {
  const seasonMatch =
    name.match(/\b(?:saison|season)\s*(\d{1,2})\b/i) ||
    name.match(/\bs(?:eason)?\s*(\d{1,2})\b/i);
  const isSeriesLike =
    /\b(saison|season|series|s[eé]rie|episode|[ée]pisode|vol(?:ume)?\.?)\b/i.test(
      name,
    ) || Boolean(seasonMatch);

  let searchTitle = name
    .replace(/\b(?:saison|season)\s*\d{1,2}\b/gi, "")
    .replace(/\bs(?:eason)?\s*\d{1,2}\b/gi, "")
    .replace(/\b(?:episode|[ée]pisode)\s*\d{1,3}\b/gi, "")
    .replace(/\bvol(?:ume)?\.?\s*\d{1,3}\b/gi, "")
    .replace(/\b(dvd|blu[\s-]?ray|bluray|coffret|box)\b/gi, "")
    .replace(/\s*[-–—:|]+\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!searchTitle) searchTitle = cleanSearchQuery(name) || name;

  return {
    isSeriesLike,
    searchTitle,
    seasonNumber: seasonMatch ? Number(seasonMatch[1]) : undefined,
  };
}

type TMDBTitled = {
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
};

/**
 * Le résultat dont un titre (localisé ou original) s'aligne le mieux avec la
 * requête ; aucun si rien n'atteint le plancher d'alignement. La recherche
 * est faite en fr-FR : comparer le seul titre localisé faisait gagner un film
 * sans titre français (« The Corpse Vanishes ») sur le bon (« Les Noces
 * funèbres », titre original « Corpse Bride »). À score égal, l'ordre de
 * TMDB (pertinence) départage.
 */
export function pickBestTMDBMatch<T extends TMDBTitled>(
  query: string,
  results: readonly T[],
): T | null {
  const lowered = query.toLowerCase();
  let best: { result: T; score: number; distance: number } | null = null;
  for (const result of results) {
    const titles = [
      result.title,
      result.name,
      result.original_title,
      result.original_name,
    ].filter((title): title is string => Boolean(title?.trim()));
    const score = Math.max(
      0,
      ...titles.map((title) => metadataTitleSimilarity(query, title)),
    );
    if (score < METADATA_TITLE_ALIGN_FLOOR) continue;
    // Départage à score égal : la distance à la lettre près (ponctuation
    // comprise), puis l'ordre de TMDB.
    const distance = Math.min(
      ...titles.map((title) => editDistance(lowered, title.toLowerCase())),
    );
    if (
      !best ||
      score > best.score ||
      (score === best.score && distance < best.distance)
    ) {
      best = { result, score, distance };
    }
  }
  return best?.result ?? null;
}

type TmdbResolverDeps = {
  formatScore: (value: number, scale: number) => string | null;
  cleanSearchQuery: (value: string) => string;
};

function positiveRuntime(value: unknown): number | undefined {
  return typeof value === "number" && value > 0 ? value : undefined;
}

async function fetchTMDBOverviewFallback(
  kind: TMDBMediaKind,
  id: number,
  localizedOverview?: string | null,
): Promise<string | undefined> {
  const localized = localizedOverview?.trim();
  if (localized) return localized;
  try {
    const enRes = await httpGet<{ overview?: string }>(
      `https://api.themoviedb.org/3/${kind}/${id}?api_key=${readEnv("TMDB_API_KEY")}&language=en-US`,
    );
    const enOverview = enRes.data?.overview?.trim();
    return enOverview || undefined;
  } catch (err) {
    tmdbLog.error(`Failed to fetch en-US overview for ${kind} ID ${id}:`, err);
    return undefined;
  }
}

type TMDBMediaKind = "movie" | "tv";

function tmdbCountryFact(
  details: TMDBDetails,
  kind: TMDBMediaKind,
): MetadataFact | undefined {
  const values =
    kind === "movie"
      ? Array.isArray(details.production_countries)
        ? details.production_countries.map(
            (country: TMDBNamedEntry | null) =>
              country?.name || country?.iso_3166_1,
          )
        : []
      : Array.isArray(details.origin_country)
        ? details.origin_country
        : [];
  const names = values.filter(
    (value: unknown): value is string => typeof value === "string",
  );
  if (names.length === 0) return undefined;
  return {
    kind: "release-region",
    label: kind === "movie" ? "Pays de production" : "Pays de diffusion",
    value: Array.from(new Set(names)).slice(0, 4).join(" • "),
    source: "tmdb",
    confidence: 0.58,
    priority: 29,
  };
}

function tmdbDetailFacts(
  details: TMDBDetails,
  kind: TMDBMediaKind,
  certification: string | null,
  formatScore: TmdbResolverDeps["formatScore"],
): MetadataFact[] {
  const facts =
    kind === "movie"
      ? buildFranchiseFact(details.belongs_to_collection?.name, "tmdb")
      : [];
  if (certification) {
    facts.push({
      kind: "age-rating",
      label: "Classification",
      value: certification,
      source: "tmdb",
      confidence: 0.78,
      priority: 75,
    });
  }
  if (typeof details.vote_average === "number" && details.vote_average > 0) {
    const rating = formatScore(details.vote_average, 10);
    if (rating) {
      facts.push({
        kind: "rating",
        label: "TMDB",
        value: rating,
        source: "tmdb",
        confidence: 0.72,
        priority: 80,
      });
    }
  }
  const genreNames = Array.isArray(details.genres)
    ? details.genres
        .map((entry: TMDBNamedEntry | null) => entry?.name)
        .filter((entry: unknown): entry is string => typeof entry === "string")
    : [];
  if (genreNames.length > 0) {
    facts.push({
      kind: "genre",
      label: "Genres",
      value: Array.from(new Set(genreNames)).slice(0, 5).join(" • "),
      source: "tmdb",
      confidence: 0.66,
      priority: 46,
    });
  }
  if (
    typeof details.original_language === "string" &&
    details.original_language.trim()
  ) {
    facts.push({
      kind: "language",
      label: "Langue originale",
      value: details.original_language.trim().toUpperCase(),
      source: "tmdb",
      confidence: 0.6,
      priority: 34,
    });
  }
  const country = tmdbCountryFact(details, kind);
  if (country) facts.push(country);
  if (typeof details.homepage === "string" && details.homepage.trim()) {
    facts.push({
      kind: "source-url",
      label: "Site officiel",
      value: details.homepage.trim(),
      url: details.homepage.trim(),
      source: "tmdb",
      confidence: 0.58,
      priority: 22,
    });
  }
  if (details.adult === true) {
    facts.push({
      kind: "content-warning",
      label: "Contenu adulte",
      value: "Oui",
      source: "tmdb",
      confidence: 0.74,
      priority: 55,
    });
  }
  return facts;
}

async function fetchTMDBCertification(
  kind: TMDBMediaKind,
  id: number,
): Promise<string | null> {
  const endpoint = kind === "movie" ? "release_dates" : "content_ratings";
  try {
    const response = await httpGet<{ results?: TMDBCertificationCountry[] }>(
      `https://api.themoviedb.org/3/${kind}/${id}/${endpoint}?api_key=${readEnv("TMDB_API_KEY")}`,
    );
    const countries = response.data?.results || [];
    for (const iso of ["FR", "BE", "CA", "US", "GB"]) {
      const row = countries.find((entry) => entry.iso_3166_1 === iso);
      const rating =
        kind === "movie"
          ? row?.release_dates?.find(
              (date) =>
                typeof date.certification === "string" &&
                date.certification.trim(),
            )?.certification
          : row?.rating;
      if (typeof rating === "string" && rating.trim()) {
        return iso === "FR" ? rating : `${iso} ${rating}`;
      }
    }
  } catch (error) {
    tmdbLog.error(`Failed to fetch ${endpoint} for ${kind} ID ${id}:`, error);
  }
  return null;
}

function tmdbVisualAttachments(
  imagesData: TMDBImages,
  coverUrl: string | null,
  backdropPath: string | null | undefined,
  seasonPosters: MetadataAttachment[] = [],
): MetadataAttachment[] {
  const tmdbPosters = (imagesData.posters || []).slice(0, 30).map((img) => ({
    type: "cover" as const,
    url: `https://image.tmdb.org/t/p/w780${img.file_path}`,
    role: tmdbPosterRole(img.iso_639_1),
    source: "tmdb",
  }));

  const tmdbBackdrops = (imagesData.backdrops || [])
    .slice(0, 30)
    .map((img) => ({
      type: "background" as const,
      url: `https://image.tmdb.org/t/p/w1280${img.file_path}`,
      role: tmdbImageRole(img.iso_639_1),
      source: "tmdb",
    }));

  const tmdbLogos = (imagesData.logos || []).slice(0, 10).map((img) => ({
    type: "logo" as const,
    url: `https://image.tmdb.org/t/p/w500${img.file_path}`,
    role: tmdbImageRole(img.iso_639_1),
    source: "tmdb",
  }));

  return [
    ...(coverUrl &&
    !seasonPosters.some((p) => p.url === coverUrl) &&
    !tmdbPosters.some((p) => p.url === coverUrl)
      ? [
          {
            type: "cover" as const,
            url: coverUrl,
            role: imageRole("poster"),
            source: "tmdb",
          },
        ]
      : []),
    ...seasonPosters,
    ...tmdbPosters,
    ...(backdropPath &&
    !tmdbBackdrops.some(
      (b) => b.url === `https://image.tmdb.org/t/p/w1280${backdropPath}`,
    )
      ? [
          {
            type: "background" as const,
            url: `https://image.tmdb.org/t/p/w1280${backdropPath}`,
            source: "tmdb",
          },
        ]
      : []),
    ...tmdbBackdrops,
    ...tmdbLogos,
  ];
}

export function createTMDBResolver(deps: TmdbResolverDeps) {
  async function fetchFromTMDBMovie(
    name: string,
  ): Promise<MetadataResult | null> {
    const searchUrl = `https://api.themoviedb.org/3/search/movie?query=${encodeURIComponent(name)}&api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`;
    const res = await httpGet<{ results?: TMDBSearchResult[] }>(searchUrl);
    const data = res.data;

    if (!data.results || data.results.length === 0) return null;

    const bestMatch = pickBestTMDBMatch(name, data.results);
    if (!bestMatch) return null;

    const detailsRes = await httpGet<TMDBDetails>(
      `https://api.themoviedb.org/3/movie/${bestMatch.id}?api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`,
    );
    const details = detailsRes.data;

    const overview = await fetchTMDBOverviewFallback(
      "movie",
      bestMatch.id,
      details.overview,
    );

    const creditsRes = await httpGet<TMDBCredits>(
      `https://api.themoviedb.org/3/movie/${bestMatch.id}/credits?api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`,
    );
    const credits = creditsRes.data;

    let imagesData: {
      posters?: TMDBImage[];
      backdrops?: TMDBImage[];
      logos?: TMDBImage[];
    } = {};
    try {
      // include_image_language ensures French + textless artwork is returned
      // (the default endpoint already returns every language, but be explicit).
      imagesData = await fetchTMDBImages("movie", bestMatch.id, {
        includeLanguages: "fr,en,null",
      });
    } catch (err) {
      tmdbLog.error(
        `Failed to fetch images for movie ID ${bestMatch.id}:`,
        err,
      );
    }

    const coverUrl = bestMatch.poster_path
      ? `https://image.tmdb.org/t/p/w780${bestMatch.poster_path}`
      : null;

    let aliases: string[] = [];
    let regionalTitles: { region: string; text: string }[] = [];
    try {
      const titlesRes = await httpGet<{ titles?: TMDBAlternativeTitle[] }>(
        `https://api.themoviedb.org/3/movie/${bestMatch.id}/alternative_titles?api_key=${readEnv("TMDB_API_KEY")}`,
      );
      const alternatives = (titlesRes.data?.titles ||
        []) as TMDBAlternativeTitle[];
      aliases = alternatives.map((t) => t.title || "").filter(Boolean);
      regionalTitles = tmdbRegionalTitles(alternatives);
    } catch (err) {
      tmdbLog.error(
        `Failed to fetch alternative titles for movie ID ${bestMatch.id}:`,
        err,
      );
    }
    if (
      typeof details.original_title === "string" &&
      details.original_title.trim()
    ) {
      aliases.push(details.original_title.trim());
    }
    const catalogAliases = catalogAliasesFromNames(bestMatch.title, aliases);

    const certification = await fetchTMDBCertification("movie", bestMatch.id);
    const facts = tmdbDetailFacts(
      details,
      "movie",
      certification,
      deps.formatScore,
    );

    return {
      title: bestMatch.title,
      authors: credits.crew
        .filter((person: { job: string }) => person.job === "Director")
        .map((person: { name: string; profile_path: string }) => ({
          name: person.name,
          imageUrl: person.profile_path
            ? `https://image.tmdb.org/t/p/w780${person.profile_path}`
            : null,
        })),
      publishers: (details.production_companies ?? []).map(
        (company: { name: string; logo_path: string }) => ({
          name: company.name,
          imageUrl: company.logo_path
            ? `https://image.tmdb.org/t/p/w780${company.logo_path}`
            : null,
        }),
      ),
      duration: positiveRuntime(details.runtime),
      description: overview,
      releaseDate: details.release_date,
      imageUrl: coverUrl || undefined,
      attachments: tmdbVisualAttachments(
        imagesData,
        coverUrl,
        bestMatch.backdrop_path,
      ),
      aliases: catalogAliases,
      regionalTitles: regionalTitles.length > 0 ? regionalTitles : undefined,
      externalIds: {
        imdb:
          typeof details.imdb_id === "string" && details.imdb_id.trim()
            ? details.imdb_id
            : null,
      },
      facts: facts.length > 0 ? facts : undefined,
    };
  }

  async function fetchFromTMDBSeries(
    name: string,
  ): Promise<MetadataResult | null> {
    const intent = parseTMDBSeriesIntent(name, deps.cleanSearchQuery);
    const searchUrl = `https://api.themoviedb.org/3/search/tv?query=${encodeURIComponent(intent.searchTitle)}&api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`;
    const res = await httpGet<{ results?: TMDBSearchResult[] }>(searchUrl);
    const data = res.data;

    if (!data.results || data.results.length === 0) return null;

    const bestMatch = pickBestTMDBMatch(
      intent.searchTitle,
      data.results as TMDBSearchResult[],
    );
    if (!bestMatch) return null;

    const detailsRes = await httpGet<TMDBDetails>(
      `https://api.themoviedb.org/3/tv/${bestMatch.id}?api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`,
    );
    const details = detailsRes.data;

    let seasonDetails: TMDBSeasonDetails | null = null;
    if (intent.seasonNumber) {
      try {
        const seasonRes = await httpGet<TMDBSeasonDetails>(
          `https://api.themoviedb.org/3/tv/${bestMatch.id}/season/${intent.seasonNumber}?api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`,
        );
        seasonDetails = seasonRes.data;
      } catch (err) {
        tmdbLog.error(
          `Failed to fetch season ${intent.seasonNumber} for TV ID ${bestMatch.id}:`,
          err,
        );
      }
    }

    let imagesData: {
      posters?: TMDBImage[];
      backdrops?: TMDBImage[];
      logos?: TMDBImage[];
    } = {};
    try {
      imagesData = await fetchTMDBImages("tv", bestMatch.id, {
        includeLanguages: "fr,en,null",
      });
    } catch (err) {
      tmdbLog.error(`Failed to fetch images for TV ID ${bestMatch.id}:`, err);
    }

    let seasonImagesData: { posters?: TMDBImage[] } = {};
    if (intent.seasonNumber) {
      try {
        const seasonImagesRes = await httpGet<{ posters?: TMDBImage[] }>(
          `https://api.themoviedb.org/3/tv/${bestMatch.id}/season/${intent.seasonNumber}/images?api_key=${readEnv("TMDB_API_KEY")}&include_image_language=fr,en,null`,
        );
        seasonImagesData = seasonImagesRes.data;
      } catch (err) {
        tmdbLog.error(
          `Failed to fetch season images for TV ID ${bestMatch.id}:`,
          err,
        );
      }
    }

    const seasonPosters = (seasonImagesData.posters || [])
      .slice(0, 20)
      .map((img) => ({
        type: "cover" as const,
        url: `https://image.tmdb.org/t/p/w780${img.file_path}`,
        role: tmdbPosterRole(img.iso_639_1),
        source: "tmdb",
      }));

    const seasonCoverUrl = seasonDetails?.poster_path
      ? `https://image.tmdb.org/t/p/w780${seasonDetails.poster_path}`
      : null;
    const coverUrl =
      seasonCoverUrl ||
      (bestMatch.poster_path
        ? `https://image.tmdb.org/t/p/w780${bestMatch.poster_path}`
        : null);

    let aliases: string[] = [];
    let regionalTitles: { region: string; text: string }[] = [];
    try {
      const titlesRes = await httpGet<{ results?: TMDBAlternativeTitle[] }>(
        `https://api.themoviedb.org/3/tv/${bestMatch.id}/alternative_titles?api_key=${readEnv("TMDB_API_KEY")}`,
      );
      const alternatives = (titlesRes.data?.results ||
        []) as TMDBAlternativeTitle[];
      aliases = alternatives
        .map((t) => t.title || t.name || "")
        .filter(Boolean);
      regionalTitles = tmdbRegionalTitles(alternatives);
    } catch (err) {
      tmdbLog.error(
        `Failed to fetch alternative titles for TV ID ${bestMatch.id}:`,
        err,
      );
    }
    if (
      typeof details.original_name === "string" &&
      details.original_name.trim()
    ) {
      aliases.push(details.original_name.trim());
    }
    if (typeof details.name === "string" && details.name.trim()) {
      aliases.push(details.name.trim());
    }
    if (typeof bestMatch.name === "string" && bestMatch.name.trim()) {
      aliases.push(bestMatch.name.trim());
    }

    const certification = await fetchTMDBCertification("tv", bestMatch.id);
    const facts = tmdbDetailFacts(
      details,
      "tv",
      certification,
      deps.formatScore,
    );

    const seriesTitle = details.name || bestMatch.name;
    const displayTitle = intent.seasonNumber
      ? `${seriesTitle} - Saison ${intent.seasonNumber}`
      : seriesTitle;
    const releaseDate = seasonDetails?.air_date || details.first_air_date;
    const runtime = Array.isArray(details.episode_run_time)
      ? details.episode_run_time.find(
          (value: unknown) => typeof value === "number" && value > 0,
        )
      : undefined;
    const overview = await fetchTMDBOverviewFallback(
      "tv",
      bestMatch.id,
      seasonDetails?.overview || details.overview,
    );

    return {
      title: displayTitle,
      authors:
        details.created_by?.map(
          (person: { name: string; profile_path?: string | null }) => ({
            name: person.name,
            imageUrl: person.profile_path
              ? `https://image.tmdb.org/t/p/w780${person.profile_path}`
              : null,
          }),
        ) || [],
      publishers:
        details.production_companies?.map(
          (company: { name: string; logo_path?: string | null }) => ({
            name: company.name,
            imageUrl: company.logo_path
              ? `https://image.tmdb.org/t/p/w780${company.logo_path}`
              : null,
          }),
        ) || [],
      duration: positiveRuntime(runtime),
      description: overview,
      releaseDate,
      imageUrl: coverUrl || undefined,
      attachments: tmdbVisualAttachments(
        imagesData,
        coverUrl,
        bestMatch.backdrop_path,
        seasonPosters,
      ),
      aliases: catalogAliasesFromNames(displayTitle, aliases),
      regionalTitles: regionalTitles.length > 0 ? regionalTitles : undefined,
      facts: facts.length > 0 ? facts : undefined,
    };
  }

  return async function fetchFromTMDB(
    name: string,
  ): Promise<MetadataResult | null> {
    const seriesIntent = parseTMDBSeriesIntent(name, deps.cleanSearchQuery);

    if (seriesIntent.isSeriesLike) {
      const tvResult = await fetchFromTMDBSeries(name);
      if (tvResult) return tvResult;
      return fetchFromTMDBMovie(name);
    }

    const movieResult = await fetchFromTMDBMovie(name);
    if (movieResult) return movieResult;
    return fetchFromTMDBSeries(name);
  };
}
