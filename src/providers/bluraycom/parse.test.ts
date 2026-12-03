import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { parseBluRayComProductPage, parseBluRayComSearch } from "./parse";

const searchHtml = readFileSync(
  new URL("./fixtures/quicksearch.html", import.meta.url),
  "utf8",
);
const detailHtml = readFileSync(
  new URL("./fixtures/detail.html", import.meta.url),
  "utf8",
);

describe("Blu-ray.com quicksearch parser", () => {
  it("pairs the best title hit with its product URL", () => {
    expect(parseBluRayComSearch(searchHtml, "Any Given Sunday")).toEqual({
      productId: "104820",
      productUrl:
        "https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/",
      searchTitle: "Any Given Sunday (15th Anniversary Edition) (…",
    });
  });

  it("rejects substring hits and unrelated collection bundles", () => {
    expect(parseBluRayComSearch(searchHtml, "Sunday")).toBeNull();
    expect(parseBluRayComSearch(searchHtml, "The Replacements")).toBeNull();
  });
});

describe("Blu-ray.com product parser", () => {
  it("extracts only the front and back scans attested on the exact product page", () => {
    expect(
      parseBluRayComProductPage(
        detailHtml,
        "Any Given Sunday",
        "https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/",
      ),
    ).toEqual({
      productId: "104820",
      productUrl:
        "https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/",
      title:
        "Any Given Sunday Blu-ray (15th Anniversary Edition | Director's Cut | Includes Theatrical Cut DVD)",
      frontUrl:
        "https://images.static-bluray.com/movies/covers/104820_front.jpg",
      backUrl: "https://images.static-bluray.com/movies/covers/104820_back.jpg",
    });
  });

  it("rejects a page whose movie title does not match the query", () => {
    expect(
      parseBluRayComProductPage(
        detailHtml,
        "The Natural",
        "https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/",
      ),
    ).toBeNull();
  });
});
