import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadCardnexusImage, fillCardnexusFaces } from "./fillFaces";

vi.mock("./client", () => ({
  cardnexusApiKey: () => "cnk_live_test",
}));

vi.mock("@/lib/http/httpClient", () => ({
  httpGet: vi.fn(async () => ({ data: new Uint8Array(1200).buffer })),
}));

import { httpGet } from "@/lib/http/httpClient";

describe("downloadCardnexusImage", () => {
  it("fetches the image URL as served — the bare stem is a 404 on img.cardnexus.com", async () => {
    const url = "https://img.cardnexus.com/pokemon/x.jpg/p1200.png";
    const buf = await downloadCardnexusImage(url);
    expect(buf?.length).toBe(1200);
    expect(vi.mocked(httpGet).mock.calls[0]![0]).toBe(url);
  });
});

describe("fillCardnexusFaces", () => {
  const dirs: string[] = [];
  afterEach(() => {
    dirs.length = 0;
  });

  it("writes the served PNG as art.cardnexus.png and asks for same-language faces only", async () => {
    const cardDir = mkdtempSync(path.join(os.tmpdir(), "cn-face-"));
    dirs.push(cardDir);
    const seen: Array<boolean | undefined> = [];

    const report = await fillCardnexusFaces(
      [{ printKey: "lorcana:12-223", cardDir, language: "en" }],
      {
        fetchProduct: async (_key, fetchOpts) => {
          seen.push(fetchOpts?.sameLanguageOnly);
          return {
            id: 1,
            gameId: "lorcana",
            name: "Jessie",
            imageUrl: "https://img.cardnexus.com/lorcana/j.jpg/p1200.png",
            productType: "card",
          };
        },
        downloadImage: async () => Buffer.alloc(1200, 7),
      },
    );

    expect(report.written).toBe(1);
    expect(report.productUrlsByPrintKey["lorcana:12-223"]).toBe(
      "https://cardnexus.com/fr/explore/lorcana/catalogue/card/jessie-1",
    );
    expect(seen).toEqual([true]);
    expect(existsSync(path.join(cardDir, "art.cardnexus.png"))).toBe(true);
    expect(readFileSync(path.join(cardDir, "art.cardnexus.png")).length).toBe(
      1200,
    );
  });

  it("skips when art.cardnexus already exists", async () => {
    const cardDir = mkdtempSync(path.join(os.tmpdir(), "cn-face-skip-"));
    const { writeFileSync } = await import("node:fs");
    writeFileSync(path.join(cardDir, "art.cardnexus.webp"), "x");

    const fetchProduct = vi.fn();
    const report = await fillCardnexusFaces(
      [{ printKey: "lorcana:12-1", cardDir }],
      { fetchProduct },
    );
    expect(report.skipped).toBe(1);
    expect(fetchProduct).not.toHaveBeenCalled();
  });
});
