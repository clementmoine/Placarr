import { describe, expect, it } from "vitest";

import {
  cleanSearchQuery,
  uniqueSearchQueries,
} from "@/core/enrich/search/query";

describe("cleanSearchQuery", () => {
  it("keeps New in franchise titles like New Super Mario Bros.", () => {
    expect(cleanSearchQuery("New Super Mario Bros. Wii")).toBe(
      "New Super Mario Bros.",
    );
  });

  it("still strips trailing condition markers", () => {
    expect(cleanSearchQuery("Mario Kart Wii neuf")).toBe("Mario Kart");
    expect(cleanSearchQuery("Zelda Breath of the Wild NEW")).toBe(
      "Zelda Breath of the Wild",
    );
  });

  it("keeps French prepositions in titles", () => {
    expect(cleanSearchQuery("Club Football 2005 Olympique de Marseille")).toBe(
      "Club Football 2005 Olympique de Marseille",
    );
  });

  it("strips legal mark symbols from provider search queries", () => {
    expect(cleanSearchQuery("You Suck at Parking® - Complete Edition")).toBe(
      "You Suck at Parking - Complete Edition",
    );
    expect(cleanSearchQuery("Parking™ Deluxe©")).toBe("Parking Deluxe");
  });

  it("strips trailing French video-game suffix without leaving a dangling article", () => {
    expect(cleanSearchQuery("LEGO La Grande Aventure Le Jeu Vidéo")).toBe(
      "LEGO La Grande Aventure",
    );
    expect(cleanSearchQuery("SOS Fantômes, le jeu vidéo")).toBe("SOS Fantômes");
  });

  it("keeps bracketed magazine issue markers used by book marketplaces", () => {
    expect(cleanSearchQuery("SUPER PICSOU GEANT [No 120] Walt Disney.")).toBe(
      "SUPER PICSOU GEANT No 120 Walt Disney.",
    );
    expect(cleanSearchQuery("Halo [Complete Edition]")).toBe("Halo");
  });
});

describe("uniqueSearchQueries", () => {
  it("garde l'ordre, regroupe les espaces, ignore casse, vides et doublons", () => {
    expect(
      uniqueSearchQueries(["  Zelda  DS ", "zelda ds", "", "Mario", "Zelda"]),
    ).toEqual(["Zelda DS", "Mario", "Zelda"]);
    expect(uniqueSearchQueries("Zelda")).toEqual(["Zelda"]);
  });

  it("s'arrête à la limite demandée", () => {
    expect(uniqueSearchQueries(["a", "A", "b", "c"], 2)).toEqual(["a", "b"]);
  });
});
