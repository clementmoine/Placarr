import { describe, expect, it, vi } from "vitest";
import { httpGet } from "@/lib/http/httpClient";

import {
  createTMDBResolver,
  parseTMDBSeriesIntent,
  pickBestTMDBMatch,
  tmdbImageRole,
  tmdbPosterRole,
  tmdbRegionalTitles,
} from "./resolver";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

describe("TMDB movie and series resolution", () => {
  const resolve = createTMDBResolver({
    cleanSearchQuery: (value) => value,
    formatScore: (value, scale) => `${value}/${scale}`,
  });
  const commonDetails = {
    original_language: "en",
    genres: [{ name: "Drame" }],
    vote_average: 8,
  };
  const images = {
    posters: [{ file_path: "/poster.jpg", iso_639_1: "fr" }],
    backdrops: [{ file_path: "/backdrop.jpg" }],
  };

  it("uses the film classification and only lists the original artwork once", async () => {
    const fixtures: Record<string, unknown> = {
      "/3/search/movie": {
        results: [
          {
            id: 1,
            title: "Galaxie",
            poster_path: "/poster.jpg",
            backdrop_path: "/backdrop.jpg",
          },
        ],
      },
      "/3/movie/1": {
        ...commonDetails,
        overview: "Film",
        production_countries: [{ name: "Canada" }],
      },
      "/3/movie/1/credits": { crew: [] },
      "/3/movie/1/images": images,
      "/3/movie/1/alternative_titles": { titles: [] },
      "/3/movie/1/release_dates": {
        results: [
          { iso_3166_1: "US", release_dates: [{ certification: "R" }] },
          {
            iso_3166_1: "FR",
            release_dates: [{ certification: "" }, { certification: "12" }],
          },
        ],
      },
    };
    vi.mocked(httpGet).mockImplementation(
      async (url) => ({ data: fixtures[new URL(url).pathname] }) as never,
    );

    const result = await resolve("Galaxie");
    expect(result?.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "age-rating",
          value: "12",
          priority: 75,
        }),
        expect.objectContaining({ kind: "rating", value: "8/10" }),
        expect.objectContaining({
          kind: "release-region",
          label: "Pays de production",
          value: "Canada",
        }),
      ]),
    );
    expect(result?.attachments?.map((row) => row.type)).toEqual([
      "cover",
      "background",
    ]);
  });

  it("prefers season artwork and keeps the TV country and certification", async () => {
    const fixtures: Record<string, unknown> = {
      "/3/search/tv": {
        results: [{ id: 2, name: "Galaxie", poster_path: "/poster.jpg" }],
      },
      "/3/tv/2": {
        ...commonDetails,
        name: "Galaxie",
        origin_country: ["CA", "CA"],
        overview: "Série",
      },
      "/3/tv/2/season/2": { poster_path: "/season.jpg", overview: "Saison 2" },
      "/3/tv/2/images": images,
      "/3/tv/2/season/2/images": {
        posters: [{ file_path: "/season.jpg", iso_639_1: "fr" }],
      },
      "/3/tv/2/alternative_titles": { results: [] },
      "/3/tv/2/content_ratings": {
        results: [
          { iso_3166_1: "US", rating: "TV-14" },
          { iso_3166_1: "CA", rating: "13+" },
        ],
      },
    };
    vi.mocked(httpGet).mockImplementation(
      async (url) => ({ data: fixtures[new URL(url).pathname] }) as never,
    );

    const result = await resolve("Galaxie - Saison 2");
    expect(result?.title).toBe("Galaxie - Saison 2");
    expect(result?.imageUrl).toContain("/season.jpg");
    expect(
      result?.attachments
        ?.filter((row) => row.type === "cover")
        .map((row) => row.url),
    ).toEqual([
      "https://image.tmdb.org/t/p/w780/season.jpg",
      "https://image.tmdb.org/t/p/w780/poster.jpg",
    ]);
    expect(result?.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "age-rating", value: "CA 13+" }),
        expect.objectContaining({
          kind: "release-region",
          label: "Pays de diffusion",
          value: "CA",
        }),
      ]),
    );
  });
});

describe("tmdbImageRole — langue de l'affiche → région", () => {
  it("mappe la langue de l'affiche vers une région d'affichage", () => {
    expect(tmdbImageRole("fr")).toBe("fr");
    expect(tmdbImageRole("ja")).toBe("jp");
    expect(tmdbImageRole("en")).toBe("us");
    expect(tmdbImageRole("de")).toBe("eu");
    expect(tmdbImageRole("es")).toBe("eu");
  });

  it("traite une affiche sans texte (sans langue) comme internationale", () => {
    expect(tmdbImageRole(null)).toBe("wor");
    expect(tmdbImageRole("")).toBe("wor");
    expect(tmdbImageRole(undefined)).toBe("wor");
  });

  it("n'invente pas de région pour une langue inconnue", () => {
    expect(tmdbImageRole("zh")).toBeUndefined();
  });
});

describe("tmdbRegionalTitles — titres alternatifs et leur pays", () => {
  // Extrait de /movie/3933/alternative_titles (2026-12-05) : chaque titre
  // porte le pays où il a cours ; sans lui, un titre roumain passait pour
  // du français.
  it("garde le pays déclaré de chaque titre alternatif", () => {
    expect(
      tmdbRegionalTitles([
        { iso_3166_1: "FR", title: "Les Noces funèbres", type: "" },
        { iso_3166_1: "CA", title: "La Mariée cadavérique", type: "" },
        { iso_3166_1: "RO", title: "Cosmar inainte de Craciun", type: "" },
        { title: "Sans pays" },
        { iso_3166_1: "US", title: "  " },
      ]),
    ).toEqual([
      { region: "fr", text: "Les Noces funèbres" },
      { region: "ca", text: "La Mariée cadavérique" },
      { region: "ro", text: "Cosmar inainte de Craciun" },
    ]);
  });

  it("lit aussi le nom des titres alternatifs de série", () => {
    expect(
      tmdbRegionalTitles([
        { iso_3166_1: "FR", name: "Le Bureau des légendes" },
      ]),
    ).toEqual([{ region: "fr", text: "Le Bureau des légendes" }]);
  });
});

describe("parseTMDBSeriesIntent", () => {
  it("detects a series with explicit season number", () => {
    const result = parseTMDBSeriesIntent(
      "The Last of Us Saison 2",
      (value) => value,
    );

    expect(result.isSeriesLike).toBe(true);
    expect(result.searchTitle).toBe("The Last of Us");
    expect(result.seasonNumber).toBe(2);
  });

  it("keeps movie-like titles as non-series", () => {
    const result = parseTMDBSeriesIntent("Inception", (value) => value);

    expect(result.isSeriesLike).toBe(false);
    expect(result.searchTitle).toBe("Inception");
    expect(result.seasonNumber).toBeUndefined();
  });

  it("falls back to cleanSearchQuery when stripped title is empty", () => {
    const result = parseTMDBSeriesIntent(
      "Season 1 Blu-ray",
      () => "Fallback Title",
    );

    expect(result.searchTitle).toBe("Fallback Title");
    expect(result.isSeriesLike).toBe(true);
    expect(result.seasonNumber).toBe(1);
  });
});

describe("pickBestTMDBMatch", () => {
  // Résultats de /search/movie?query=Corpse+Bride&language=fr-FR : le titre
  // localisé du bon film (« Les Noces funèbres ») est loin de la requête.
  const corpseBride = [
    {
      id: 3933,
      title: "Les Noces funèbres",
      original_title: "Corpse Bride",
    },
    {
      id: 26632,
      title: "The Corpse Vanishes",
      original_title: "The Corpse Vanishes",
    },
  ];

  it("compare aussi le titre original, pas seulement le titre localisé", () => {
    expect(pickBestTMDBMatch("Corpse Bride", corpseBride)?.id).toBe(3933);
  });

  it("trouve le film par son titre français", () => {
    expect(pickBestTMDBMatch("Les Noces funèbres", corpseBride)?.id).toBe(3933);
  });

  it("ne prend aucun résultat quand aucun titre ne correspond", () => {
    expect(
      pickBestTMDBMatch("Akira", [
        {
          id: 1,
          title: "The Corpse Vanishes",
          original_title: "The Corpse Vanishes",
        },
      ]),
    ).toBeNull();
  });

  it("à score égal, préfère le titre le plus proche à la lettre près", () => {
    expect(
      pickBestTMDBMatch("Un coeur gros comme ça !", [
        {
          id: 1,
          title: "Un cœur gros comme ça",
          original_title: "Un cœur gros comme ça",
        },
        {
          id: 2,
          title: "Un Cœur gros comme ça !",
          original_title: "Mickey & Minnie's Sweetheart Stories",
        },
      ])?.id,
    ).toBe(2);
  });

  it("garde l'ordre de TMDB à score égal", () => {
    expect(
      pickBestTMDBMatch("Akira", [
        { id: 149, title: "Akira", original_title: "AKIRA" },
        { id: 900, title: "Akira", original_title: "Akira" },
      ])?.id,
    ).toBe(149);
  });

  it("lit aussi les noms des séries", () => {
    expect(
      pickBestTMDBMatch("Kaamelott", [
        { id: 7, name: "Kaamelott", original_name: "Kaamelott" },
      ])?.id,
    ).toBe(7);
  });
});

describe("tmdbPosterRole — une affiche n'est pas une jaquette d'édition", () => {
  it("écrit la face poster avec la région de la langue", () => {
    expect(tmdbPosterRole("fr")).toBe("poster-fr");
    expect(tmdbPosterRole(null)).toBe("poster-wor");
    expect(tmdbPosterRole("zh")).toBe("poster");
  });
});
