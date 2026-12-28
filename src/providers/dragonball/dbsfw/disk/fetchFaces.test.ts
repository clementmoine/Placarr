import { describe, expect, it } from "vitest";

import {
  DBSCARDS_SITES,
  dbscardsListPageUrl,
} from "@/providers/shared/tcgcards/list";
import { dbscardsPrintRef } from "@/providers/shared/tcgcards/tile";

import {
  DBS_FW_FACE_SOURCES,
  dbsFwFaceFileOf,
  dbsFwFaceFilename,
  pickBestFwFace,
} from "./faceChoice";
import {
  DBS_FW_FACE_LANGS,
  buildFwAssetUrlMap,
  fwBandaiAssetUrl,
  fwListedFaces,
} from "./fetchFaces";
import {
  DBS_FW_CARDLIST_LOCALES,
  DBS_FW_DEFAULT_LOCALES,
} from "../parse/cardlist";

const tile = (over: Record<string, unknown> = {}) =>
  ({
    itemId: null,
    slug: "en-st01-001-l-son-goten",
    ref: "st01-001",
    sku: "ST01-001-L",
    name: "Son Goten",
    lang: "en",
    priceText: null,
    price: null,
    currency: null,
    priceDeltaText: null,
    priceDelta: null,
    imageFront: "https://static.fw.dbscards.fr/cards/en/st01/…-son-goten.webp",
    imageBack:
      "https://static.fw.dbscards.fr/cards/en/st01/…-son-goten-back.webp",
    ...over,
  }) as never;

describe("the Fusion World site", () => {
  it("reads its own host, not Masters'", () => {
    // Same software, different game: `fw` serves Fusion World, `www` Masters.
    expect(dbscardsListPageUrl(1, "en", DBSCARDS_SITES.fusion)).toBe(
      "https://fw.dbscards.fr/cards/liste-cartes-anglaises",
    );
    expect(dbscardsListPageUrl(3, "ja", DBSCARDS_SITES.fusion)).toBe(
      "https://fw.dbscards.fr/cards/liste-cartes-japonaises/3",
    );
  });

  it("has no French list, because the game has no French printing", () => {
    expect(() => dbscardsListPageUrl(1, "fr", DBSCARDS_SITES.fusion)).toThrow();
  });

  it("reads a Japanese slug, whose locale prefix is `jp`", () => {
    expect(
      dbscardsPrintRef({ sku: null, slug: "jp-fb09-001-l-gogeta-br" }),
    ).toBe("fb09-001");
  });
});

describe("fwListedFaces", () => {
  it("reads a Leader's sides off the filenames, not off the tile labels", () => {
    const sides = {
      front: "https://static.fw.dbscards.fr/cards/en/fb01/beerus.webp",
      back: "https://static.fw.dbscards.fr/cards/en/fb01/beerus-back.webp",
    };
    expect(
      fwListedFaces({ imageFront: sides.back, imageBack: sides.front }),
    ).toEqual(sides);
    expect(
      fwListedFaces({ imageFront: sides.front, imageBack: sides.back }),
    ).toEqual(sides);
  });

  it("has no back for a card that has none", () => {
    expect(fwListedFaces(tile({ imageBack: null })).back).toBeNull();
  });
});

describe("fwBandaiAssetUrl", () => {
  it("reads the Bandai SAMPLE URL already stored on the cardlist scrape", () => {
    const map = buildFwAssetUrlMap([
      {
        printKey: "dbsfw:e-11",
        lang: "en",
        art: "https://www.dbs-cardgame.com/fw/images/cards/card/en/E-11.webp",
      },
      {
        printKey: "dbsfw:e-17-p1",
        lang: "EN",
        imageUrl:
          "https://www.dbs-cardgame.com/fw/images/cards/card/en/E-17_p1.webp",
      },
    ]);
    expect(fwBandaiAssetUrl(map, "dbsfw:e-11", "en")).toMatch(/E-11\.webp$/);
    expect(fwBandaiAssetUrl(map, "dbsfw:e-17-p1", "en")).toMatch(
      /E-17_p1\.webp$/,
    );
    expect(fwBandaiAssetUrl(map, "dbsfw:e-11", "ja")).toBeNull();
  });

  it("rejects non-http leftovers (basename / empty)", () => {
    const map = buildFwAssetUrlMap([
      { printKey: "dbsfw:e-11", lang: "en", art: "art.webp" },
      { printKey: "dbsfw:e-12", lang: "en", art: "" },
    ]);
    expect(fwBandaiAssetUrl(map, "dbsfw:e-11", "en")).toBeNull();
    expect(fwBandaiAssetUrl(map, "dbsfw:e-12", "en")).toBeNull();
  });
});

describe("pickBestFwFace", () => {
  it("lists publisher dumps plus CardNexus catalogue CDN", () => {
    // Deckplanet mirrors no Fusion World printing at all.
    expect([...DBS_FW_FACE_SOURCES]).toEqual([
      "dbscards",
      "bandai",
      "cardnexus",
      "client",
    ]);
  });

  it("prefers the larger client face over the dbscards scan", () => {
    expect(
      pickBestFwFace(
        [
          { source: "dbscards", width: 400, height: 560 },
          { source: "client", width: 512, height: 1024 },
        ],
        "en",
      ),
    ).toBe("client");
    expect(dbsFwFaceFilename("client")).toBe("art.client.webp");
    expect(dbsFwFaceFilename("client", "back")).toBe("back.client.webp");
    expect(dbsFwFaceFileOf("layer.picture.webp")).toBeNull();
    expect(dbsFwFaceFileOf("layer.text.webp")).toBeNull();
    expect(dbsFwFaceFileOf("layer.frame.webp")).toBeNull();
    expect(dbsFwFaceFileOf("layer.back-picture.webp")).toBeNull();
  });

  it("prefers the larger scan over Bandai's smaller one", () => {
    expect(
      pickBestFwFace(
        [
          { source: "bandai", width: 260, height: 363 },
          { source: "dbscards", width: 400, height: 560 },
        ],
        "en",
      ),
    ).toBe("dbscards");
  });

  it("returns null when every face is unmeasurable (no source-name fallback)", () => {
    expect(
      pickBestFwFace(
        [
          { source: "bandai", width: 0, height: 0 },
          { source: "dbscards", width: 0, height: 0 },
        ],
        "ja",
      ),
    ).toBeNull();
  });

  it("names files by role and source", () => {
    expect(dbsFwFaceFilename("dbscards")).toBe("art.dbscards.webp");
    expect(dbsFwFaceFilename("dbscards", "back")).toBe("back.dbscards.webp");
  });
});

describe("locale mapping", () => {
  it("files the Japanese printing under one locale, whatever names it", () => {
    /*
      Bandai publishes the same printing four times — `/fw/jp/` names it 孫悟天,
      `/fw/asia-en/` "Son Goten" — and dbscards lists it as `ja`. One printing,
      one folder, so nothing has to be translated between sources.
    */
    expect([...DBS_FW_FACE_LANGS]).toEqual(["en", "ja"]);
    for (const loc of ["asia-en", "jp", "asia-tc", "asia-th"] as const) {
      expect(DBS_FW_CARDLIST_LOCALES[loc].lang).toBe("ja");
    }
    expect(DBS_FW_CARDLIST_LOCALES.en.lang).toBe("en");
  });

  it("defaults to the catalogue written in Roman script", () => {
    expect([...DBS_FW_DEFAULT_LOCALES]).toEqual(["en", "asia-en"]);
  });
});
