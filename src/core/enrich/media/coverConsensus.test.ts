import { describe, expect, it } from "vitest";

import {
  coverConsensusOutlierUrls,
  hammingDistance,
  isSameImage,
} from "@/core/enrich/media/coverConsensus";
import { rankCoversForDisplay } from "@/core/enrich/media/coverDisplayRank";

// dHash réels des images stockées pour « Super Picsou Géant 10 » (06/12/2026).
const SPG10 = {
  bdphile: "0111100010010001011010011100110001101110011001100111010011110000",
  bedetheque:
    "0101000010010001011010011100110001101110011001101111010011100000",
  booknodeCover:
    "0111100010010000010010011100110001101110011001111111011011110000",
  // Planche intérieure envoyée comme « couverture » sur booknode.
  booknodePage:
    "0100110101000001010011010101010101000001010000010100011111010101",
  // Couverture de « Noces de sang » rangée sous ce numéro par booknode.
  booknodeOtherBook:
    "1101011110010110111000111110010110000101000011110110111101110111",
};

// Naruto 02 : Kana (izneo) et l'édition indonésienne (Google Books) — même
// dessin, distance 20, et aucune troisième source pour trancher.
const NARUTO02 = {
  izneo: "0111000100010001011010110110011100001001011010010011011110110011",
  googlebooks:
    "0011000101010001000100010110000010001010001010100000011100110111",
};

const cover = (url: string, source: string, perceptualHash: string | null) => ({
  type: "cover" as const,
  url,
  source,
  role: "fr",
  perceptualHash,
});

describe("hammingDistance", () => {
  it("compte les bits qui diffèrent", () => {
    expect(hammingDistance(SPG10.bdphile, SPG10.bedetheque)).toBe(4);
    expect(hammingDistance(SPG10.bdphile, SPG10.booknodePage)).toBeGreaterThan(
      20,
    );
  });
});

describe("isSameImage", () => {
  it("même fichier, ou empreintes proches", () => {
    expect(
      isSameImage(
        { url: "https://cdn.example/a.jpg", hash: null },
        { url: "https://cdn.example/a.jpg", hash: null },
      ),
    ).toBe(true);
    expect(
      isSameImage(
        { url: "/uploads/a.webp", hash: SPG10.bdphile },
        { url: "/uploads/b.webp", hash: SPG10.bedetheque },
      ),
    ).toBe(true);
    expect(
      isSameImage(
        { url: "/uploads/a.webp", hash: SPG10.bdphile },
        { url: "/uploads/b.webp", hash: SPG10.booknodePage },
      ),
    ).toBe(false);
    expect(
      isSameImage(
        { url: "/uploads/a.webp", hash: SPG10.bdphile },
        { url: "/uploads/b.webp", hash: null },
      ),
    ).toBe(false);
  });
});

describe("coverConsensusOutlierUrls", () => {
  const spg10 = [
    cover("/page.jpg", "booknode", SPG10.booknodePage),
    cover("/lorca.jpg", "booknode", SPG10.booknodeOtherBook),
    cover("/bdphile.webp", "bdphile", SPG10.bdphile),
    cover("/bedetheque.webp", "bedetheque", SPG10.bedetheque),
    cover("/booknode.jpg", "booknode", SPG10.booknodeCover),
  ];

  it("écarte ce qui ne ressemble pas à l'accord de plusieurs sources", () => {
    expect(coverConsensusOutlierUrls(spg10)).toEqual(
      new Set(["/page.jpg", "/lorca.jpg"]),
    );
  });

  it("sans accord entre deux sources, ne juge personne", () => {
    expect(
      coverConsensusOutlierUrls([
        cover("/kana.webp", "izneo", NARUTO02.izneo),
        cover("/elex.webp", "googlebooks", NARUTO02.googlebooks),
      ]).size,
    ).toBe(0);
  });

  it("les images d'une même source ne font pas un accord à elles seules", () => {
    expect(
      coverConsensusOutlierUrls([
        cover("/a.jpg", "booknode", SPG10.booknodeCover),
        cover("/b.jpg", "booknode", SPG10.bdphile),
        cover("/page.jpg", "booknode", SPG10.booknodePage),
      ]).size,
    ).toBe(0);
  });

  it("ne déclasse jamais le choix de l'utilisateur ni une image sans empreinte", () => {
    const outliers = coverConsensusOutlierUrls([
      ...spg10.slice(2),
      cover("/mine.jpg", "user", SPG10.booknodePage),
      cover("/remote.jpg", "booknode", null),
    ]);
    expect(outliers.has("/mine.jpg")).toBe(false);
    expect(outliers.has("/remote.jpg")).toBe(false);
  });

  it("ne compare que des couvertures : planches et dos ne votent pas", () => {
    expect(
      coverConsensusOutlierUrls([
        cover("/bdphile.webp", "bdphile", SPG10.bdphile),
        {
          ...cover("/verso.webp", "bedetheque", SPG10.bdphile),
          type: "image" as const,
          role: "versos",
        },
        cover("/page.jpg", "booknode", SPG10.booknodePage),
      ]).size,
    ).toBe(0);
  });
});

describe("rankCoversForDisplay — accord des sources", () => {
  it("passe la planche et l'autre livre après les couvertures concordantes", () => {
    const ranked = rankCoversForDisplay([
      cover("/page.jpg", "booknode", SPG10.booknodePage),
      cover("/lorca.jpg", "booknode", SPG10.booknodeOtherBook),
      cover("/bdphile.webp", "bdphile", SPG10.bdphile),
      cover("/bedetheque.webp", "bedetheque", SPG10.bedetheque),
    ]).map((attachment) => attachment.url);

    expect(ranked.slice(0, 2).sort()).toEqual([
      "/bdphile.webp",
      "/bedetheque.webp",
    ]);
    expect(ranked.slice(2).sort()).toEqual(["/lorca.jpg", "/page.jpg"]);
  });
});

describe("rankCoversForDisplay — image partagée (ADR-042)", () => {
  it("passe la couverture qu'un autre numéro porte aussi après toutes les autres", () => {
    const ranked = rankCoversForDisplay([
      {
        ...cover("/q-galaxy.webp", "babelio", null),
        sharedWith: "Super Picsou Géant 101",
      },
      {
        ...cover("/photo.webp", "ebay", null),
        coverProvenance: "listing_photo",
      },
    ]).map((attachment) => attachment.url);
    expect(ranked).toEqual(["/photo.webp", "/q-galaxy.webp"]);
  });
});
