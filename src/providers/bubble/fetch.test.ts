import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchHtmlDocument = vi.fn();
vi.mock("@/lib/http/htmlPage", () => ({
  fetchHtmlDocument: (...args: unknown[]) => fetchHtmlDocument(...args),
}));

const fetchPostTextWithFlareFallback = vi.fn();
vi.mock("@/lib/http/scrapeFetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/scrapeFetch")>()),
  fetchPostTextWithFlareFallback: (...args: unknown[]) =>
    fetchPostTextWithFlareFallback(...args),
}));

const httpGet = vi.fn();
vi.mock("@/lib/http/httpClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/httpClient")>()),
  httpGet: (...args: unknown[]) => httpGet(...args),
}));

import {
  bubbleSearchHitTitle,
  fetchBubbleAlbumByBarcode,
  parseBubbleAlbumPage,
  resolveBubbleAlbum,
} from "./fetch";
import type { BarcodeLookupPayload } from "@/core/identify/lookup/payload";
import { bubbleModule, mapBubbleMetadata } from "./index";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

const ALBUM_URL =
  "https://www.bubblebd.com/complot-a-versailles-tome-14-la-mauresse-de-moret/album/jjYB0jh2nqMdHP/cJr2eDoEpNITyk";
const ALBUM_EAN = "9782822249546";
const ALBUM_HTML = fixture("album-complot-a-versailles-14.html");

/** Hit réel de l'index `Albums` (2026-12-04), champs utiles. */
const ALBUM_HIT = {
  objectId: "jjYB0jh2nqMdHP",
  permalink: "complot-a-versailles-tome-14-la-mauresse-de-moret",
  tome: 14,
  title: "La mauresse de Moret",
  eans: ALBUM_EAN,
  note: 4.8,
  numberOfNotes: 11,
  serieTitle: "Complot à Versailles",
  price: "13.95",
  defaultSellingPrintObjectId: "cJr2eDoEpNITyk",
};

function algoliaResponse(hit: Record<string, unknown> = {}) {
  return JSON.stringify({ hits: [{ ...ALBUM_HIT, ...hit }] });
}

const HOME_URL = "https://www.bubblebd.com/";
const HOME_HTML =
  '<html><head><link rel="modulepreload" href="/assets/bubble-config-Bt4ZxS7-.js"/></head></html>';

/** Page d'accueil (qui référence la config publiée) ou fiche album. */
function servePages(albumHtml = ALBUM_HTML) {
  fetchHtmlDocument.mockImplementation(async (url: string) =>
    url === HOME_URL
      ? { html: HOME_HTML, finalUrl: HOME_URL }
      : { html: albumHtml, finalUrl: ALBUM_URL },
  );
  httpGet.mockImplementation(async (url: string) => {
    if (!url.endsWith("/assets/bubble-config-Bt4ZxS7-.js")) {
      throw new Error(`unexpected GET ${url}`);
    }
    return { status: 200, data: fixture("bubble-config.js") };
  });
}

describe("parseBubbleAlbumPage", () => {
  it("maps the Book + Product JSON-LD of a real album page", () => {
    const album = parseBubbleAlbumPage(ALBUM_HTML, ALBUM_URL);
    expect(album).toMatchObject({
      id: "cJr2eDoEpNITyk",
      productUrl: ALBUM_URL,
      title: "Complot à Versailles tome 14 - La mauresse de Moret",
      barcode: ALBUM_EAN,
      seriesName: "Complot à Versailles",
      issueNumber: "14",
      publisher: "Miss Jungle",
      pageCount: 56,
      releaseDate: "2026-11-05",
      coverUrl: "https://assets.bubblebd.com/img/8a9uqyesku/blxigfcfbq.jpg",
      priceCents: 1395,
      availability: "BackOrder",
    });
    expect(album?.authors).toEqual([
      "Carbone",
      "Cee Cee Mia",
      "Annie Jay",
      "Roberta Pierpaoli",
      "Mara Angelili",
    ]);
  });

  it("never takes the templated SEO description", () => {
    const album = parseBubbleAlbumPage(ALBUM_HTML, ALBUM_URL);
    expect(album).not.toHaveProperty("description");
    const metadata = mapBubbleMetadata(album);
    expect(metadata?.description).toBeUndefined();
  });

  it("returns null without a Book JSON-LD", () => {
    expect(
      parseBubbleAlbumPage("<html><body>404</body></html>", ALBUM_URL),
    ).toBeNull();
  });
});

describe("mapBubbleMetadata", () => {
  it("cites the album page on every observation", () => {
    const metadata = mapBubbleMetadata(
      parseBubbleAlbumPage(ALBUM_HTML, ALBUM_URL),
    );
    expect(metadata?.barcode).toBe(ALBUM_EAN);
    expect(metadata?.externalIds).toEqual({ bubble: "cJr2eDoEpNITyk" });
    expect(metadata?.observations?.length).toBeGreaterThan(0);
    for (const observation of metadata?.observations ?? []) {
      expect(observation.provenance.sourceUrl).toBe(ALBUM_URL);
    }
  });

  it("contributes a verified Bubble EAN hit to book identification", () => {
    const album = parseBubbleAlbumPage(ALBUM_HTML, ALBUM_URL);
    const payload = { bubble: album } as BarcodeLookupPayload;

    expect(
      bubbleModule.buildBarcodeSources?.(payload, {
        type: "books",
        isBook: true,
        cleanedBarcode: ALBUM_EAN,
      }),
    ).toEqual([
      {
        mediaType: "books",
        label: "Bubble",
        products: [
          {
            name: "Complot à Versailles tome 14 - La mauresse de Moret",
            coverUrl:
              "https://assets.bubblebd.com/img/8a9uqyesku/blxigfcfbq.jpg",
          },
        ],
      },
    ]);
  });
});

describe("bubbleSearchHitTitle", () => {
  it("spells a hit the way the album page titles it", () => {
    expect(bubbleSearchHitTitle(ALBUM_HIT)).toBe(
      "Complot à Versailles tome 14 - La mauresse de Moret",
    );
  });

  it("keeps a one-shot titled after its series", () => {
    expect(
      bubbleSearchHitTitle({
        ...ALBUM_HIT,
        tome: undefined,
        title: "Le son des pièces",
        serieTitle: "Le son des pièces",
      }),
    ).toBe("Le son des pièces");
  });
});

describe("resolveBubbleAlbum", () => {
  beforeEach(() => {
    fetchHtmlDocument.mockReset();
    fetchPostTextWithFlareFallback.mockReset();
    httpGet.mockReset();
    servePages();
    fetchPostTextWithFlareFallback.mockResolvedValue(algoliaResponse());
  });

  it("finds an album from its EAN alone, with the published key", async () => {
    const album = await resolveBubbleAlbum({ barcode: ALBUM_EAN });

    expect(album).toMatchObject({
      barcode: ALBUM_EAN,
      ratingValue: 4.8,
      ratingCount: 11,
    });
    expect(fetchPostTextWithFlareFallback).toHaveBeenCalledWith(
      "https://6A891Z72ZD-dsn.algolia.net/1/indexes/Albums/query",
      JSON.stringify({ query: ALBUM_EAN, hitsPerPage: 10 }),
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-algolia-application-id": "6A891Z72ZD",
          "x-algolia-api-key": "7b4e51bd140b7d73c3241e3a00984f5b",
        }),
      }),
    );
    expect(fetchHtmlDocument).toHaveBeenCalledWith(
      ALBUM_URL,
      expect.anything(),
    );
  });

  it("never opens a hit whose EANs miss the scanned code", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(
      algoliaResponse({ eans: "9782800100012" }),
    );

    await expect(fetchBubbleAlbumByBarcode(ALBUM_EAN)).resolves.toBeNull();
    expect(fetchHtmlDocument).not.toHaveBeenCalledWith(
      ALBUM_URL,
      expect.anything(),
    );
  });

  it("rejects a page whose JSON-LD contradicts the scanned EAN", async () => {
    servePages(ALBUM_HTML.replaceAll(ALBUM_EAN, "9782800100012"));
    await expect(fetchBubbleAlbumByBarcode(ALBUM_EAN)).resolves.toBeNull();
  });

  it("finds an album from its title alone", async () => {
    const album = await resolveBubbleAlbum({
      name: "Complot à Versailles tome 14",
    });
    expect(album?.barcode).toBe(ALBUM_EAN);
    expect(fetchPostTextWithFlareFallback).toHaveBeenCalledWith(
      expect.any(String),
      JSON.stringify({
        query: "Complot à Versailles tome 14",
        hitsPerPage: 10,
      }),
      expect.anything(),
    );
  });

  it("never takes another volume of the series for a title", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(
      algoliaResponse({ tome: 13, title: "Le secret de la reine" }),
    );
    expect(
      await resolveBubbleAlbum({ name: "Complot à Versailles tome 14" }),
    ).toBeNull();
    expect(fetchHtmlDocument).not.toHaveBeenCalledWith(
      ALBUM_URL,
      expect.anything(),
    );
  });

  it("picks the volume itself over a special edition naming it", async () => {
    // Forme réelle (Blacksad tome 7, 2026-12-04) transposée : l'édition
    // intégrale cite le tome demandé mais porte un autre numéro.
    fetchPostTextWithFlareFallback.mockResolvedValue(
      JSON.stringify({
        hits: [
          {
            ...ALBUM_HIT,
            objectId: "EditionObj01",
            permalink: "complot-a-versailles-edition-integrale-tome-13",
            serieTitle: "Complot à Versailles - Édition intégrale",
            tome: 13,
            title: "Tomes 13 et 14",
            defaultSellingPrintObjectId: "EditionPrint1",
          },
          ALBUM_HIT,
        ],
      }),
    );
    const album = await resolveBubbleAlbum({
      name: "Complot à Versailles tome 14",
    });
    expect(album?.issueNumber).toBe("14");
    expect(fetchHtmlDocument).not.toHaveBeenCalledWith(
      expect.stringContaining("EditionObj01"),
      expect.anything(),
    );
  });

  it("never takes another series carrying the same volume number", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(
      algoliaResponse({ serieTitle: "Les Mystères du Louvre" }),
    );
    expect(
      await resolveBubbleAlbum({ name: "Complot à Versailles tome 14" }),
    ).toBeNull();
  });

  it("with a barcode, a title hit must still carry that EAN", async () => {
    const album = await resolveBubbleAlbum({
      barcode: "9782800100012",
      lookupQueries: ["Complot à Versailles tome 14"],
    });
    expect(album).toBeNull();
    expect(fetchHtmlDocument).not.toHaveBeenCalledWith(
      ALBUM_URL,
      expect.anything(),
    );
  });

  it("stays empty when Algolia has no hit", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(
      JSON.stringify({ hits: [] }),
    );
    expect(await resolveBubbleAlbum({ barcode: ALBUM_EAN })).toBeNull();
    expect(fetchPostTextWithFlareFallback).toHaveBeenCalledOnce();
  });

  it("opens a pinned album page without searching", async () => {
    const album = await resolveBubbleAlbum({ pinnedUrl: ALBUM_URL });
    expect(album?.id).toBe("cJr2eDoEpNITyk");
    expect(fetchPostTextWithFlareFallback).not.toHaveBeenCalled();
  });
});

describe("mapBubbleMetadata rating", () => {
  it("states the readers' rating as a fact", () => {
    const album = parseBubbleAlbumPage(ALBUM_HTML, ALBUM_URL);
    const metadata = mapBubbleMetadata(
      album && { ...album, ratingValue: 4.8, ratingCount: 11 },
    );
    expect(metadata?.facts).toContainEqual(
      expect.objectContaining({
        kind: "rating",
        value: "4.8/5 (11 avis)",
        source: "bubble",
      }),
    );
  });
});
