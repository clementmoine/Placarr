import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/scrapeFetch", () => ({
  fetchTextWithFlareFallback: vi.fn(),
}));

import { fetchTextWithFlareFallback } from "@/lib/http/scrapeFetch";

import {
  fetchColekaListingHtml,
  keepStagedListingCards,
  readColekaListingPages,
} from "./listingFetch";

const mockedFetchText = vi.mocked(fetchTextWithFlareFallback);

function stagedCards(cards: Array<{ number: string; name: string }>): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "coleka-listing-"));
  const file = path.join(dir, "cards.json");
  writeFileSync(file, JSON.stringify({ cards }));
  return file;
}

describe("keepStagedListingCards", () => {
  it("keeps cards already staged when a listing page was walled", () => {
    // Sage's Legacy FR, 2026-11-22 : page 2 behind the Coleka wall → 72 of
    // 120 singles, and the rebuilt index lost 48 FR titles.
    const file = stagedCards([
      { number: "001", name: "ancien" },
      { number: "099", name: "page 2" },
    ]);
    const byNumber = new Map([["001", { number: "001", name: "relu" }]]);

    keepStagedListingCards(byNumber, file, 1);

    expect([...byNumber.values()]).toEqual([
      { number: "001", name: "relu" },
      { number: "099", name: "page 2" },
    ]);
  });

  describe("fetchColekaListingHtml", () => {
    it("does not replace a valid staged page with a verification wall", async () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), "coleka-listing-cache-"));
      const dest = path.join(dir, "listing-1.html");
      const cached = `<html><body>${"valid listing ".repeat(40)}</body></html>`;
      writeFileSync(dest, cached);
      mockedFetchText.mockResolvedValueOnce(
        "<html><title>Vérification</title>Cloudflare</html>",
      );

      await expect(
        fetchColekaListingHtml(
          "https://www.coleka.com/listing?p=2",
          dest,
          true,
        ),
      ).resolves.toBe(cached);
      expect(readFileSync(dest, "utf8")).toBe(cached);
    });

    it("does not stage a verification wall when no valid cache exists", async () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), "coleka-listing-cache-"));
      const dest = path.join(dir, "listing-2.html");
      mockedFetchText.mockResolvedValueOnce(
        "<html><title>Vérification</title>Cloudflare</html>",
      );

      await expect(
        fetchColekaListingHtml(
          "https://www.coleka.com/listing?p=3",
          dest,
          true,
        ),
      ).resolves.toBeNull();
      expect(existsSync(dest)).toBe(false);
    });
  });

  it("trusts a complete read (no page missing)", () => {
    const file = stagedCards([{ number: "099", name: "retirée" }]);
    const byNumber = new Map([["001", { number: "001", name: "relu" }]]);
    keepStagedListingCards(byNumber, file, 0);
    expect([...byNumber.keys()]).toEqual(["001"]);
  });

  it("ignores a missing or unreadable staging file", () => {
    const byNumber = new Map([["001", { number: "001", name: "relu" }]]);
    keepStagedListingCards(byNumber, "/nope/cards.json", 2);
    expect([...byNumber.keys()]).toEqual(["001"]);
  });
});

describe("readColekaListingPages", () => {
  const filler = "<p>tuile</p>".repeat(60);

  it("lit chaque page en cache et prend la liste des pages sur la première", async () => {
    mockedFetchText.mockReset();
    const staging = mkdtempSync(path.join(os.tmpdir(), "coleka-pages-"));
    writeFileSync(
      path.join(staging, "listing-0.html"),
      `<div>Page 1 sur 2</div>${filler}`,
    );
    writeFileSync(
      path.join(staging, "listing-1.html"),
      `<div>p2</div>${filler}`,
    );
    const pages = await readColekaListingPages(
      ["https://www.coleka.com/fr/x"],
      staging,
      false,
    );
    expect(pages.map((html) => html.slice(0, 14))).toEqual([
      "<div>Page 1 su",
      "<div>p2</div><",
    ]);
    expect(mockedFetchText).not.toHaveBeenCalled();
  });

  it("saute une page illisible sans arrêter la lecture", async () => {
    mockedFetchText.mockReset().mockResolvedValue(null);
    const staging = mkdtempSync(path.join(os.tmpdir(), "coleka-pages-"));
    writeFileSync(
      path.join(staging, "listing-1.html"),
      `<div>p2</div>${filler}`,
    );
    const pages = await readColekaListingPages(
      ["https://www.coleka.com/fr/x", "https://www.coleka.com/fr/x?p=1"],
      staging,
      false,
    );
    expect(pages).toHaveLength(1);
  });
});
