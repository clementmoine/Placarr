import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchPostTextWithFlareFallback = vi.fn();
vi.mock("@/lib/http/scrapeFetch", () => ({
  fetchPostTextWithFlareFallback: (...args: unknown[]) =>
    fetchPostTextWithFlareFallback(...args),
}));

import {
  algoliaIndexNamed,
  createAlgoliaConfigSource,
  parseAlgoliaClientConfig,
  searchAlgoliaIndex,
} from "./algolia";

/** Module `bubble-config-*.js` publié par bubblebd.com (extrait réel). */
const BUBBLE_CONFIG = readFileSync(
  path.join(__dirname, "..", "bubble", "fixtures", "bubble-config.js"),
  "utf8",
);

/** Variables de la page d'accueil de chocobonplan.com (extrait réel). */
const CHOCOBONPLAN_PAGE = `<script>
    const algolia_id = 'MQTBESKZQM';
    const algolia_secret_public = 'b8aee761e824091520134191a14d5adc';
    const algolia_search_index = 'prod_DEALS';
</script>`;

describe("parseAlgoliaClientConfig", () => {
  it("reads the algolia block of a published config object", () => {
    const config = parseAlgoliaClientConfig(BUBBLE_CONFIG);
    expect(config).toMatchObject({
      appId: "6A891Z72ZD",
      apiKey: "7b4e51bd140b7d73c3241e3a00984f5b",
    });
    expect(config && algoliaIndexNamed(config, /^albums/i)).toBe("Albums");
  });

  it("never takes the appId of another service in the same script", () => {
    const config = parseAlgoliaClientConfig(BUBBLE_CONFIG);
    expect(config?.appId).not.toBe("mwga0v1k");
  });

  it("reads algolia-prefixed page variables", () => {
    const config = parseAlgoliaClientConfig(CHOCOBONPLAN_PAGE);
    expect(config).toEqual({
      appId: "MQTBESKZQM",
      apiKey: "b8aee761e824091520134191a14d5adc",
      indexes: { algolia_search_index: "prod_DEALS" },
    });
    expect(config && algoliaIndexNamed(config, /deals/i)).toBe("prod_DEALS");
  });

  it("returns null without both an app id and a key", () => {
    expect(parseAlgoliaClientConfig("const algolia_id = 'MQTBESKZQM';")).toBe(
      null,
    );
    expect(parseAlgoliaClientConfig("intercom:{appId:`mwga0v1k`}")).toBe(null);
  });
});

describe("searchAlgoliaIndex", () => {
  const discover = vi.fn();

  beforeEach(() => {
    discover.mockReset();
    fetchPostTextWithFlareFallback.mockReset();
    discover.mockResolvedValue(CHOCOBONPLAN_PAGE);
  });

  const search = (
    source = createAlgoliaConfigSource(discover),
    evidence?: Parameters<typeof searchAlgoliaIndex<string>>[1]["evidence"],
  ) =>
    searchAlgoliaIndex(source, {
      pickIndex: (config) => algoliaIndexNamed(config, /deals/i),
      params: { query: "zelda", hitsPerPage: 5 },
      select: (hits) =>
        hits.flatMap((hit) =>
          typeof (hit as { title?: unknown }).title === "string"
            ? [(hit as { title: string }).title]
            : [],
        ),
      evidence,
    });

  it("queries the published index with the published key", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(
      JSON.stringify({ hits: [{ title: "Zelda" }, { nope: 1 }] }),
    );
    expect(await search()).toEqual(["Zelda"]);
    expect(fetchPostTextWithFlareFallback).toHaveBeenCalledWith(
      "https://MQTBESKZQM-dsn.algolia.net/1/indexes/prod_DEALS/query",
      JSON.stringify({ query: "zelda", hitsPerPage: 5 }),
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-algolia-application-id": "MQTBESKZQM",
          "x-algolia-api-key": "b8aee761e824091520134191a14d5adc",
        }),
      }),
    );
  });

  it("reads the config again once when the query is refused", async () => {
    const source = createAlgoliaConfigSource(discover);
    fetchPostTextWithFlareFallback
      .mockResolvedValueOnce(JSON.stringify({ hits: [] }))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(JSON.stringify({ hits: [{ title: "Zelda" }] }));
    await search(source);
    expect(discover).toHaveBeenCalledTimes(1);
    expect(await search(source)).toEqual(["Zelda"]);
    expect(discover).toHaveBeenCalledTimes(2);
  });

  it("stays empty when the site publishes no config", async () => {
    discover.mockResolvedValue(null);
    expect(await search()).toEqual([]);
    expect(fetchPostTextWithFlareFallback).not.toHaveBeenCalled();
  });

  it("replays fresh evidence without any request", async () => {
    const read = vi.fn().mockResolvedValue(["Zelda (evidence)"]);
    const promote = vi.fn();
    expect(await search(undefined, { key: "k", read, promote })).toEqual([
      "Zelda (evidence)",
    ]);
    expect(discover).not.toHaveBeenCalled();
    expect(fetchPostTextWithFlareFallback).not.toHaveBeenCalled();
  });

  it("promotes the selected hits after an online search", async () => {
    fetchPostTextWithFlareFallback.mockResolvedValue(
      JSON.stringify({ hits: [{ title: "Zelda" }] }),
    );
    const promote = vi.fn();
    await search(undefined, {
      key: "k",
      read: vi.fn().mockResolvedValue(null),
      promote,
    });
    expect(promote).toHaveBeenCalledWith("k", ["Zelda"], {
      answeredEmpty: true,
    });
  });
});
