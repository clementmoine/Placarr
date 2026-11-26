import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { harvestColekaLeclercFacesForSet } from "./colekaLeclercFaces";
import {
  colekaLeclercListingForSet,
  colekaLeclercListingUrl,
} from "./parseColekaLeclerc";

describe("harvestColekaLeclercFacesForSet", () => {
  it("uses paginated fetch and preserves a valid staged page when the response is walled", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "leclerc-coleka-"));
    const staging = path.join(root, "staging");
    mkdirSync(staging, { recursive: true });
    const listing = colekaLeclercListingForSet("sw15")!;
    const pageOne = colekaLeclercListingUrl(listing, 1);
    const pageTwo = colekaLeclercListingUrl(listing, 2);
    const validHtml = `<li class="col-md-4 col-xs-6 col-lg-3"><a href="/fr/card_i1">
      <img src="https://thumbs.coleka.com/media/item/card_001_250x250.webp">
      <h3 class="product-title">Leia Organa</h3><span><span class="ref">Ref. 001</span></span>
    </a></li>`;
    const listingFile = path.join(staging, "listing-0.html");
    writeFileSync(listingFile, validHtml);
    writeFileSync(path.join(staging, "001.webp"), Buffer.from("staged face"));
    const requested: string[] = [];

    const result = await harvestColekaLeclercFacesForSet("sw15", {
      stagingDir: staging,
      fetchListingHtml: async (url) => {
        requested.push(url);
        return url === pageOne
          ? "<html><title>Vérification</title>Cloudflare</html>"
          : null;
      },
    });

    expect(requested).toEqual([pageOne, pageTwo]);
    expect(result).toMatchObject({ cards: 1, pages: 1, skip: 1 });
    expect(readFileSync(listingFile, "utf8")).toBe(validHtml);
    expect(existsSync(path.join(staging, "listing-1.html"))).toBe(false);
  });
});
