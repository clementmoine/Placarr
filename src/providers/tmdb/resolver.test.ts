import { describe, expect, it } from "vitest";

import {
  parseTMDBSeriesIntent,
  pickBestTMDBMatch,
  tmdbImageRole,
} from "./resolver";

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
