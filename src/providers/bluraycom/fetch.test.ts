import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/scrapeFetch", () => ({
  fetchPostTextWithFlareFallback: vi.fn(),
  fetchTextWithFlareFallback: vi.fn(),
}));

import {
  fetchPostTextWithFlareFallback,
  fetchTextWithFlareFallback,
} from "@/lib/http/scrapeFetch";

import { fetchBluRayComByTitle, sectionForBluRayComPlatform } from "./fetch";

const searchHtml = `<ul><li id="match0">Any Given Sunday</li></ul>
<script>var urls = new Array('https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/');</script>`;
const detailHtml = `<meta property="og:title" content="Any Given Sunday Blu-ray">
<meta property="og:url" content="https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/">
<img src="https://images.static-bluray.com/movies/covers/104820_front.jpg">
<img src="https://images.static-bluray.com/movies/covers/104820_back.jpg">`;

const mockedSearch = vi.mocked(fetchPostTextWithFlareFallback);
const mockedDetail = vi.mocked(fetchTextWithFlareFallback);

beforeEach(() => {
  mockedSearch.mockReset();
  mockedDetail.mockReset();
});

describe("Blu-ray.com fetch", () => {
  it("uses the source's read-only quicksearch POST and follows its selected result", async () => {
    mockedSearch.mockResolvedValueOnce(searchHtml);
    mockedDetail.mockResolvedValueOnce(detailHtml);

    await expect(
      fetchBluRayComByTitle("Any Given Sunday", "Blu-ray"),
    ).resolves.toMatchObject({
      productId: "104820",
      frontUrl:
        "https://images.static-bluray.com/movies/covers/104820_front.jpg",
      backUrl: "https://images.static-bluray.com/movies/covers/104820_back.jpg",
    });

    expect(mockedSearch).toHaveBeenCalledWith(
      "https://www.blu-ray.com/search/quicksearch.php",
      expect.stringContaining("section=bluraymovies"),
      expect.objectContaining({
        headers: expect.objectContaining({
          "X-Requested-With": "XMLHttpRequest",
        }),
      }),
    );
    expect(mockedDetail).toHaveBeenCalledWith(
      "https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/",
      expect.any(Object),
    );
  });

  it("selects the source's DVD section when the item platform is DVD", () => {
    expect(sectionForBluRayComPlatform("DVD")).toBe("dvdmovies");
    expect(sectionForBluRayComPlatform("4K UHD")).toBe("4k");
    expect(sectionForBluRayComPlatform("Blu-ray")).toBe("bluraymovies");
  });
});
