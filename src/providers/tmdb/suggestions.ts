import { httpGet } from "@/lib/http/httpClient";

import { cleanSearchQuery } from "@/core/enrich/search/query";
import { parseTMDBSeriesIntent } from "./resolver";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const tmdbLog = createLog("TMDB");

type TmdbSuggestionHit = { title?: string; name?: string };
type TmdbSuggestionResults = { results?: TmdbSuggestionHit[] };

export async function getTMDBSuggestions(name: string): Promise<string[]> {
  try {
    const seriesIntent = parseTMDBSeriesIntent(name, cleanSearchQuery);
    const movieSearchUrl = `https://api.themoviedb.org/3/search/movie?query=${encodeURIComponent(name)}&api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`;
    const tvSearchUrl = `https://api.themoviedb.org/3/search/tv?query=${encodeURIComponent(seriesIntent.searchTitle)}&api_key=${readEnv("TMDB_API_KEY")}&language=fr-FR`;

    const [movieRes, tvRes] = await Promise.all([
      seriesIntent.isSeriesLike
        ? Promise.resolve({ data: { results: [] as TmdbSuggestionHit[] } })
        : httpGet<TmdbSuggestionResults>(movieSearchUrl),
      httpGet<TmdbSuggestionResults>(tvSearchUrl),
    ]);

    const movieSuggestions = (movieRes.data?.results || [])
      .slice(0, 5)
      .map((movie: { title?: string }) => movie.title as string)
      .filter(Boolean);
    const tvSuggestions = (tvRes.data?.results || [])
      .slice(0, 5)
      .map((show: { name?: string }) =>
        seriesIntent.seasonNumber
          ? `${show.name} - Saison ${seriesIntent.seasonNumber}`
          : (show.name as string),
      )
      .filter(Boolean);

    return Array.from(
      new Set(
        seriesIntent.isSeriesLike
          ? [...tvSuggestions, ...movieSuggestions]
          : [...movieSuggestions, ...tvSuggestions],
      ),
    ).slice(0, 5);
  } catch (error) {
    tmdbLog.warn("Suggestions failed:", error);
    return [];
  }
}
