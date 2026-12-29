import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { LorcanaCard } from "@/providers/lorcana/lorcanajson/fetch";

import { scrapeLorcanaCards, splitRegionalPrints } from "./cards";
import {
  exportLorcanaCardsIndexJson,
  writeLorcanaTcgIndex,
} from "../indexStore";

const httpGet = vi.hoisted(() => vi.fn());
const lorcanaJson = vi.hoisted(() =>
  vi.fn(async (_language: string): Promise<{ cards: unknown[] }> => ({
    cards: [],
  })),
);
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));
vi.mock("@/providers/lorcana/lorcanajson/fetch", async (original) => ({
  ...(await original<object>()),
  loadLorcanaIndex: lorcanaJson,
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

describe("masque absent de LorcanaJSON", () => {
  it("prend chez l'éditeur le masque et la finition de la même fiche", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "lorcana-mask-"));
    roots.push(root);
    lorcast.mockResolvedValue({ prints: [], notes: [] });
    lorcanaJson.mockImplementation(async (language) => ({
      cards:
        language === "en"
          ? [
              {
                printKey: "lorcana:1-36-p2",
                providerId: "3595",
                setCode: "1",
                number: 36,
                promoGrouping: "P2",
                language: "en",
                fullName: "Mickey Mouse - True Friend",
                name: "Mickey Mouse",
                searchName: "mickey mouse true friend",
                artists: [],
                foilTypes: [],
                foilEffectColors: [],
                subtypes: [],
                imageUrl: `${CDN}/36.jpg`,
                foilMaskUrl: null,
                varnishMaskUrl: null,
              },
            ]
          : [],
    }));
    httpGet.mockImplementation(async (url: string) => ({
      status: 200,
      data: url.endsWith("/catalog/en")
        ? {
            cards: {
              characters: [
                {
                  name: "Mickey Mouse",
                  culture_invariant_id: 3595,
                  card_identifier: "36/P2 EN 1",
                  card_sets: ["set1"],
                  variants: [
                    {
                      variant_id: "Regular",
                      foil_type: "Glitter",
                      detail_image_url: `${CDN}/36.jpg`,
                      foil_mask_url: `${CDN}/36m.jpg`,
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
    lorcanaJson.mockImplementation(async () => ({ cards: [] }));

    expect(
      existsSync(path.join(root, "data/lorcana/cards/en/1/36-p2/mask.jpg")),
    ).toBe(true);
    const db = new DatabaseSync(path.join(root, "data/lorcana/catalog.sqlite"));
    try {
      expect(
        db
          .prepare(
            `SELECT p.foil_types_json AS finish, t.foil_mask_url AS mask
               FROM prints p JOIN print_titles t USING (print_key)`,
          )
          .get(),
      ).toEqual({ finish: '["Glitter"]', mask: `${CDN}/36m.jpg` });
    } finally {
      db.close();
    }
  });
});

describe("une source Lorcana ne répond pas", () => {
  const officialCard = (id: number, identifier: string, set: string) => ({
    name: `Carte ${id}`,
    culture_invariant_id: id,
    card_identifier: identifier,
    card_sets: [set],
    variants: [
      {
        variant_id: "Regular",
        detail_image_url: `${CDN}/${id}.jpg`,
        foil_mask_url: `${CDN}/${id}m.jpg`,
      },
    ],
  });
  const official = {
    cards: {
      characters: [
        officialCard(1, "1/204 EN 9", "set9"),
        officialCard(2, "11/C2 EN 9", "set9"),
      ],
    },
  };
  /** `down` : l'éditeur ne répond plus. */
  const serve = (down = false) =>
    httpGet.mockImplementation(async (url: string) => {
      if (!url.includes("/catalog/")) {
        return { status: 200, data: Buffer.from("octets") };
      }
      if (down) throw new Error("éditeur en panne");
      return {
        status: 200,
        data: url.endsWith("/en") ? official : { cards: {} },
      };
    });
  const lorcanaJsonDown = (...languages: string[]) =>
    lorcanaJson.mockImplementation(async (language) => {
      if (languages.includes(language)) throw new Error("LorcanaJSON en panne");
      return { cards: [] };
    });
  const keys = (root: string) =>
    Object.keys(
      exportLorcanaCardsIndexJson(
        path.join(root, "data/lorcana/catalog.sqlite"),
      )?.cards ?? {},
    ).sort();
  const newRoot = () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "lorcana-panne-"));
    roots.push(root);
    return root;
  };
  afterEach(() => {
    lorcanaJson.mockImplementation(async () => ({ cards: [] }));
  });

  it("sans LorcanaJSON ni copie, l'éditeur donne aussi les cartes de set", async () => {
    const root = newRoot();
    lorcast.mockResolvedValue({ prints: [], notes: [] });
    lorcanaJsonDown("en");
    serve();
    await scrapeLorcanaCards({ root });
    expect(keys(root)).toEqual(["lorcana:9-1", "lorcana:9-11-c2"]);
    expect(
      existsSync(path.join(root, "data/lorcana/cards/en/9/1/mask.jpg")),
    ).toBe(true);
  });

  it("sans l'éditeur, sa dernière bonne réponse garde les promos", async () => {
    const root = newRoot();
    lorcast.mockResolvedValue({ prints: [], notes: [] });
    serve();
    await scrapeLorcanaCards({ root });
    expect(keys(root)).toEqual(["lorcana:9-11-c2"]);
    serve(true);
    await scrapeLorcanaCards({ root });
    expect(keys(root)).toEqual(["lorcana:9-11-c2"]);
  });

  it("sans aucune des deux, la Sync s'arrête et garde le catalogue", async () => {
    const root = newRoot();
    lorcast.mockResolvedValue({ prints: [], notes: [] });
    lorcanaJsonDown("fr", "en");
    serve(true);
    await expect(scrapeLorcanaCards({ root })).rejects.toThrow("LorcanaJSON");
    expect(existsSync(path.join(root, "data/lorcana/catalog.sqlite"))).toBe(
      false,
    );
  });
});

describe("splitRegionalPrints", () => {
  it("deux cartes au même numéro : la dernière garde la clé, l'autre prend son nom", () => {
    const card = (name: string) =>
      ({ printKey: "lorcana:7-26-p2", name }) as LorcanaCard;
    expect(
      splitRegionalPrints([
        card("Moana"),
        { printKey: "lorcana:7-27-p2", name: "Stitch" } as LorcanaCard,
        card("Vaiana"),
      ]).map((c) => [c.name, c.printKey]),
    ).toEqual([
      ["Moana", "lorcana:7-26moana-p2"],
      ["Stitch", "lorcana:7-27-p2"],
      ["Vaiana", "lorcana:7-26-p2"],
    ]);
  });

  it("une fiche publiée deux fois sous le même nom reste une seule carte", () => {
    const card = (providerId: string) =>
      ({
        printKey: "lorcana:7-26-p2",
        name: "Vaiana",
        providerId,
      }) as LorcanaCard;
    expect(
      splitRegionalPrints([card("1"), card("2")]).map((c) => c.providerId),
    ).toEqual(["2"]);
  });
});
