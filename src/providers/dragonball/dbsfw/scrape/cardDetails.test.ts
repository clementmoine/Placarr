import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));
vi.mock("@/lib/async", async (original) => ({
  ...(await original<typeof import("@/lib/async")>()),
  sleep: async () => undefined,
}));
vi.mock("../indexStore", async (original) => ({
  ...(await original<typeof import("../indexStore")>()),
  loadDbsFwIndex: () => ({
    prints: [
      { printKey: "dbsfw:fp-021", setCode: "fp", number: "021" },
      { printKey: "dbsfw:fp-093", setCode: "fp", number: "093" },
    ],
  }),
}));

import { loadDbsFwFacts, scrapeDbsFwCardDetails } from "./cardDetails";

/** Ce que le site anglais répond pour une carte qu'il n'a pas. */
const EMPTY = "<title>FP-093 | …</title><p>-</p><dt>Card type</dt><dd>-</dd>";
const english = (number: string) =>
  `<p>${number}</p><p>PR</p><h1>Kefla</h1><dt>Card type</dt><dd>BATTLE</dd>`;
const JAPANESE =
  "<p>FP-093</p><p>PR</p><h1>ケフラ</h1><dt>カードタイプ</dt><dd>BATTLE</dd>";

let root: string;
/** Réponse par adresse ; `null` : le site ne répond pas. */
let site: (url: string) => string | null;
const asked = () => httpGet.mock.calls.map(([url]) => String(url));
const crawl = () => scrapeDbsFwCardDetails({ root, delayMs: 0 });

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "fw-details-"));
  httpGet.mockReset();
  httpGet.mockImplementation(async (url: string) => {
    const data = site(url);
    if (data == null) throw new Error("panne");
    return { data };
  });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("lit en japonais la carte absente du site anglais", async () => {
  site = (url) =>
    url.includes("/jp/")
      ? JAPANESE
      : url.endsWith("FP-021")
        ? english("FP-021")
        : EMPTY;
  expect(await crawl()).toMatchObject({ fetched: 2, failed: 0 });
  expect(loadDbsFwFacts(root)?.cards["FP-093"]).toMatchObject({
    name: "ケフラ",
    lang: "ja",
  });
  expect(asked().filter((url) => url.includes("/jp/"))).toHaveLength(1);

  // La Sync suivante ne redemande que l'anglaise, et garde la japonaise.
  httpGet.mockClear();
  expect(await crawl()).toMatchObject({ listed: 1, fetched: 0, failed: 0 });
  expect(asked()).toEqual([expect.stringContaining("/en/")]);
  expect(loadDbsFwFacts(root)?.cards["FP-093"]?.lang).toBe("ja");

  // La carte sort en anglais : sa fiche remplace la japonaise.
  site = () => english("FP-093");
  expect(await crawl()).toMatchObject({ fetched: 1 });
  expect(loadDbsFwFacts(root)?.cards["FP-093"]).not.toHaveProperty("lang");
});

it("ne prend pas une panne du site anglais pour une carte japonaise", async () => {
  site = (url) => (url.includes("/jp/") ? JAPANESE : null);
  expect(await crawl()).toMatchObject({ fetched: 0, failed: 2 });
  expect(asked().some((url) => url.includes("/jp/"))).toBe(false);
});
