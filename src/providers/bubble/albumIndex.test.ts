import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildBubbleAlbumIndex,
  bubbleAlbumSlugTitle,
  parseBubbleAlbumSitemap,
  parseBubbleSitemapIndex,
} from "./albumIndex";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("parseBubbleSitemapIndex", () => {
  it("keeps only the album sitemaps", () => {
    expect(parseBubbleSitemapIndex(fixture("sitemap-index.xml"))).toEqual([
      "https://www.bubblebd.com/sitemaps/sitemap-albums-1.xml",
      "https://www.bubblebd.com/sitemaps/sitemap-albums-29.xml",
    ]);
  });
});

describe("parseBubbleAlbumSitemap", () => {
  it("reads every album path", () => {
    const paths = parseBubbleAlbumSitemap(fixture("sitemap-albums.xml"));
    expect(paths).toHaveLength(12);
    expect(paths).toContain(
      "/complot-a-versailles-tome-14-la-mauresse-de-moret/album/jjYB0jh2nqMdHP/cJr2eDoEpNITyk",
    );
  });

  it("ignores urls that are not album pages", () => {
    const xml =
      "<urlset><url><loc>https://www.bubblebd.com/complot-a-versailles/serie/KxAx9Kzv0y</loc></url>" +
      "<url><loc>https://evil.example/x/album/a/b</loc></url></urlset>";
    expect(parseBubbleAlbumSitemap(xml)).toEqual([]);
  });
});

describe("bubbleAlbumSlugTitle", () => {
  it("spells the series, the volume and the title", () => {
    expect(
      bubbleAlbumSlugTitle(
        "/complot-a-versailles-tome-14-la-mauresse-de-moret/album/a/b",
      ),
    ).toBe("complot a versailles tome 14 la mauresse de moret");
  });

  it("collapses one-shots whose slug repeats the series", () => {
    expect(bubbleAlbumSlugTitle("/sabca-sabca/album/a/b")).toBe("sabca");
    expect(
      bubbleAlbumSlugTitle(
        "/celles-qui-font-des-vagues-celles-qui-font-des-vagues/album/a/b",
      ),
    ).toBe("celles qui font des vagues");
  });
});

describe("BubbleAlbumIndex.find", () => {
  const index = buildBubbleAlbumIndex(
    parseBubbleAlbumSitemap(fixture("sitemap-albums.xml")),
  );

  it("finds a volume from its series and number", () => {
    expect(index.find("Complot à Versailles tome 14")[0]).toBe(
      "/complot-a-versailles-tome-14-la-mauresse-de-moret/album/jjYB0jh2nqMdHP/cJr2eDoEpNITyk",
    );
  });

  it("never returns another volume of the series", () => {
    expect(index.find("Complot à Versailles tome 13")).toEqual([]);
  });

  it("keeps sibling series apart by their own words", () => {
    expect(index.find("Bob et Bobette Amphoria tome 2")[0]).toBe(
      "/bob-et-bobette-amphoria-tome-2-tomes-4-5-6/album/lafXORgIEzRWd2/MM7TlWLpcywDso",
    );
  });

  it("finds a one-shot by its title", () => {
    expect(index.find("Le son des pièces")[0]).toBe(
      "/le-son-des-pieces-le-son-des-pieces/album/D7k8hWCvisgJ4f/nMEz9nQbod1C3I",
    );
  });

  it("returns nothing for an unrelated title", () => {
    expect(index.find("Astérix le Gaulois")).toEqual([]);
  });
});
