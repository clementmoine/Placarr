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

const loadBubbleAlbumIndex = vi.fn();
vi.mock("./albumIndex", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./albumIndex")>()),
  loadBubbleAlbumIndex: () => loadBubbleAlbumIndex(),
}));

import { buildBubbleAlbumIndex, parseBubbleAlbumSitemap } from "./albumIndex";
import {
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

function algoliaResponse(eans = ALBUM_EAN) {
  return JSON.stringify({
    hits: [
      {
        objectId: "jjYB0jh2nqMdHP",
        permalink: "complot-a-versailles-tome-14-la-mauresse-de-moret",
        eans,
        title: "Complot à Versailles tome 14 - La mauresse de Moret",
        defaultSellingPrintObjectId: "cJr2eDoEpNITyk",
      },
    ],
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

describe("resolveBubbleAlbum", () => {
  beforeEach(() => {
    fetchHtmlDocument.mockReset();
    fetchPostTextWithFlareFallback.mockReset();
    loadBubbleAlbumIndex.mockReset();
    loadBubbleAlbumIndex.mockReturnValue(
      buildBubbleAlbumIndex(
        parseBubbleAlbumSitemap(fixture("sitemap-albums.xml")),
      ),
    );
    fetchHtmlDocument.mockResolvedValue({
      html: ALBUM_HTML,
      finalUrl: ALBUM_URL,
    });
  });

  it("retrouve une fiche directement par EAN dans l'index Algolia public", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(algoliaResponse());
    fetchHtmlDocument.mockResolvedValue({
      html: ALBUM_HTML,
      finalUrl: ALBUM_URL,
    });

    const album = await resolveBubbleAlbum({ barcode: ALBUM_EAN });

    expect(album?.barcode).toBe(ALBUM_EAN);
    expect(fetchPostTextWithFlareFallback).toHaveBeenCalledWith(
      expect.stringMatching(/\/indexes\/Albums\/query$/),
      JSON.stringify({ query: ALBUM_EAN, hitsPerPage: 10 }),
      expect.objectContaining({
        headers: expect.objectContaining({
          "content-type": "application/json",
          "x-algolia-application-id": expect.any(String),
        }),
      }),
    );
    expect(fetchHtmlDocument).toHaveBeenCalledWith(
      ALBUM_URL,
      expect.anything(),
    );
    expect(loadBubbleAlbumIndex).not.toHaveBeenCalled();
  });

  it("rejette un hit Algolia dont les EAN ne contiennent pas le code demandé", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(
      algoliaResponse("9782800100012"),
    );

    await expect(fetchBubbleAlbumByBarcode(ALBUM_EAN)).resolves.toBeNull();
    expect(fetchHtmlDocument).not.toHaveBeenCalled();
  });

  it("rejette une fiche Algolia dont le JSON-LD contredit l'EAN demandé", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(algoliaResponse());
    fetchHtmlDocument.mockResolvedValue({
      html: ALBUM_HTML.replaceAll(ALBUM_EAN, "9782800100012"),
      finalUrl: ALBUM_URL,
    });

    await expect(fetchBubbleAlbumByBarcode(ALBUM_EAN)).resolves.toBeNull();
  });

  it("returns the album whose page carries the scanned EAN", async () => {
    const album = await resolveBubbleAlbum({
      barcode: ALBUM_EAN,
      lookupQueries: ["Complot à Versailles tome 14"],
    });
    expect(album?.barcode).toBe(ALBUM_EAN);
    expect(fetchHtmlDocument).toHaveBeenCalledWith(
      ALBUM_URL,
      expect.anything(),
    );
  });

  it("rejects a title match whose page carries another EAN", async () => {
    const album = await resolveBubbleAlbum({
      barcode: "9782800100012",
      lookupQueries: ["Complot à Versailles tome 14"],
    });
    expect(album).toBeNull();
  });

  it("searches an EAN without a title and stays empty when Algolia misses", async () => {
    expect(await resolveBubbleAlbum({ barcode: ALBUM_EAN })).toBeNull();
    expect(fetchPostTextWithFlareFallback).toHaveBeenCalledOnce();
    expect(fetchHtmlDocument).not.toHaveBeenCalled();
  });

  it("stays empty when the index has not been synced yet", async () => {
    loadBubbleAlbumIndex.mockReturnValue(null);
    expect(
      await resolveBubbleAlbum({ name: "Complot à Versailles tome 14" }),
    ).toBeNull();
    expect(fetchHtmlDocument).not.toHaveBeenCalled();
  });

  it("opens a pinned album page directly", async () => {
    const album = await resolveBubbleAlbum({ pinnedUrl: ALBUM_URL });
    expect(album?.id).toBe("cJr2eDoEpNITyk");
    expect(loadBubbleAlbumIndex).not.toHaveBeenCalled();
  });
});
