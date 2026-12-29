import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { LorcanaCard } from "@/providers/lorcana/lorcanajson/fetch";

import { mergeSamePrintCards, scrapeLorcanaCards } from "./cards";
import {
  exportLorcanaCardsIndexJson,
  writeLorcanaTcgIndex,
} from "../indexStore";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));
vi.mock("@/providers/lorcana/lorcanajson/fetch", async (original) => ({
  ...(await original<object>()),
  loadLorcanaIndex: async () => ({ cards: [] }),
}));
const lorcast = vi.hoisted(() => vi.fn());
vi.mock("./lorcastFill", async (original) => ({
  ...(await original<object>()),
  loadLorcastFill: lorcast,
}));
vi.mock("./officialSiteSpoilers", () => ({
  applyOfficialSiteSpoilerFaces: async () => ({
    written: 0,
    matched: 0,
    unmatched: 0,
  }),
}));

const CDN = "https://api.lorcana.ravensburger.com/images/en/challenge2";
const roots: string[] = [];
afterEach(() => {
  while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("scrapeLorcanaCards", () => {
  it("écrit lang-first et crée la promo officielle", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "lorcana-layout-"));
    roots.push(root);
    const cards = path.join(root, "data/lorcana/cards");
    lorcast.mockResolvedValue({ prints: [], notes: [] });
    httpGet.mockImplementation(async (url: string) => ({
      status: 200,
      data: url.endsWith("/catalog/en")
        ? {
            cards: {
              actions: [
                {
                  name: "Stand Out",
                  card_identifier: "11/C2 EN 9",
                  card_sets: ["set9"],
                  variants: [
                    {
                      variant_id: "Regular",
                      foil_type: "Tempest",
                      detail_image_url: `${CDN}/11.jpg`,
                      foil_mask_url: `${CDN}/11m.jpg`,
                    },
                  ],
                },
              ],
            },
          }
        : url.endsWith("/catalog/fr")
          ? { cards: {} }
          : Buffer.from("octets"),
    }));

    await scrapeLorcanaCards({ root });

    expect(existsSync(path.join(cards, "9"))).toBe(false);
    expect(existsSync(path.join(cards, "en/9/11-c2/art.jpg"))).toBe(true);
    expect(existsSync(path.join(cards, "en/9/11-c2/mask.jpg"))).toBe(true);
    const index = exportLorcanaCardsIndexJson(
      path.join(root, "data/lorcana/catalog.sqlite"),
    );
    expect(Object.keys(index?.cards ?? {})).toEqual(["lorcana:9-11-c2"]);
    // Lorcast passe après : la référence officielle est déjà tenue.
    expect(lorcast.mock.calls[0]?.[0].has("C2|11")).toBe(true);
  });

  it("un tirage qui change de clé ne garde pas les images de l'ancienne", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "lorcana-rekey-"));
    roots.push(root);
    const dbPath = path.join(root, "data/lorcana/catalog.sqlite");
    writeLorcanaTcgIndex({
      dbPath,
      languages: ["en"],
      prints: [{ printKey: "lorcana:c2-15", setCode: "C2", number: "15" }],
      titles: [
        { printKey: "lorcana:c2-15", lang: "en", fullName: "Stand Out" },
      ],
      assets: [{ printKey: "lorcana:c2-15", lang: "en", art: "art.jpg" }],
    });
    lorcast.mockResolvedValue({ prints: [], notes: [] });
    httpGet.mockImplementation(async (url: string) => ({
      status: 200,
      data: url.endsWith("/catalog/en")
        ? {
            cards: {
              actions: [
                {
                  name: "Stand Out",
                  card_identifier: "15/C2 EN 9",
                  card_sets: ["set9"],
                  variants: [
                    {
                      variant_id: "Regular",
                      detail_image_url: `${CDN}/15.jpg`,
                    },
                  ],
                },
              ],
            },
          }
        : url.endsWith("/catalog/fr")
          ? { cards: {} }
          : Buffer.from("octets"),
    }));

    await scrapeLorcanaCards({ root });

    expect(
      Object.keys(exportLorcanaCardsIndexJson(dbPath)?.cards ?? {}),
    ).toEqual(["lorcana:9-15-c2"]);
  });
});

describe("mergeSamePrintCards", () => {
  it("un tirage à deux noms régionaux : une ligne, deux noms cherchables", () => {
    const card = (searchName: string) =>
      ({ printKey: "lorcana:7-26-p2", searchName }) as LorcanaCard;
    expect(
      mergeSamePrintCards([card("moana"), card("vaiana")]).map(
        (c) => c.searchName,
      ),
    ).toEqual(["vaiana moana"]);
  });
});
