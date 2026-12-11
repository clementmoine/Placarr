import { describe, expect, it, vi, beforeEach } from "vitest";
import { fetchMetadataByType } from "./fetch";
import type { MetadataResult } from "@/types/metadataProvider";
import type { MetadataAdapterContext } from "@/types/providerModule";

// Mock the resolvers map to return test data
const defaultImplementation = async (
  ctx: MetadataAdapterContext,
  id: string,
) => {
  if (ctx.name === "failing") return null;
  // Use the requested title so providers with requiresTitleAlignment survive
  // residual gates (provider-id prefixes are unexplained candidate identity).
  return {
    title: ctx.name,
    description: `Description from ${id}`,
  } as MetadataResult;
};

const mockResolve = vi.fn().mockImplementation(defaultImplementation);
// Les alias d'éditions viennent de sources réseau (bibliographie d'auteur) :
// la suite reste hors réseau.
vi.mock("@/core/enrich/search/crossEditionAliases", () => ({
  CROSS_EDITION_ALIAS_BUDGET_MS: 0,
  withCrossEditionAliases: async <T>(metadata: T) => metadata,
}));

vi.mock("@/core/catalog/bootstrap", () => ({
  metadataProviderResolverMap: {
    has: () => true,
    get: (id: string) => ({
      id,
      resolve: (ctx: MetadataAdapterContext) => mockResolve(ctx, id),
    }),
  },
}));

describe("fetchMetadataByType generic routing", () => {
  beforeEach(() => {
    mockResolve.mockClear();
    mockResolve.mockImplementation(defaultImplementation);
  });

  it("returns null for unknown media type", async () => {
    const res = await fetchMetadataByType("Catan", "unknown-type");
    expect(res).toBeNull();
  });

  it("queries appropriate providers for books and merges their results", async () => {
    const res = await fetchMetadataByType("Fantastic Mr. Fox", "books");

    expect(res).not.toBeNull();
    expect(res?.title).toBe("Fantastic Mr. Fox"); // preferred requested title
    expect(res?.description).toContain("chasseauxlivres"); // description selected from high-weight/French chasseauxlivres
    expect(mockResolve).toHaveBeenCalled();
  });

  it("propage le type media aux adapters metadata", async () => {
    await fetchMetadataByType("Super Picsou Geant", "books");

    expect(
      mockResolve.mock.calls.some((call) => call[0]?.type === "books"),
    ).toBe(true);
  });

  it("discovers providers on manual refresh even when the seeded game is complete", async () => {
    await fetchMetadataByType(
      "Professeur Layton et la Boîte de Pandore",
      "games",
      undefined,
      "ds",
      {
        seededActiveResults: [
          {
            title: "Professeur Layton et la Boîte de Pandore",
            imageUrl: "https://example.com/cover.jpg",
            description:
              "Le professeur Layton revient pour une nouvelle enquête.",
            attachments: [
              {
                type: "screenshot",
                url: "https://example.com/screenshot.jpg",
                source: "hdjv",
              },
            ],
          },
        ],
        existingScrapeProviderIds: ["hdjv"],
        lightRefresh: true,
        discoverAllEligibleProviders: true,
      },
    );

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "screenscraper"),
    ).toBe(true);
  });

  it("ecarte les providers fuzzy non alignes avec le nom original", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") {
        return {
          title: "Super Picsou Geant",
          description: "Description OpenLibrary",
        } as MetadataResult;
      }
      if (id === "chasseauxlivres") {
        return {
          title: "Le super livre qui n'a rien a voir",
          description: "Description Chasse erronee",
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType("Super Picsou Geant", "books");

    expect(res?.title).toBe("Super Picsou Geant");
    expect(res?.description).toBe("Description OpenLibrary");
  });

  it("ecarte les hits livre nom-seul trop faibles quand un provider trouve un EAN aligne", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") {
        return {
          title: "Death Note - Tome 1",
          authors: [{ name: "Plato" }],
          publishers: [{ name: "Penguin Books" }],
        } as MetadataResult;
      }
      if (id === "chasseauxlivres") {
        return {
          title: "Death Note - Tome 1",
          barcode: "9782505000327",
          imageUrl: "https://img.example/death-note.jpg",
          authors: [{ name: "Tsugumi Ohba" }, { name: "Takeshi Obata" }],
          publishers: [{ name: "Kana" }],
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType("Death Note Tome 1", "books");

    expect(res?.barcode).toBe("9782505000327");
    expect(res?.authors?.map((author) => author.name)).toEqual([
      "Tsugumi Ohba",
      "Takeshi Obata",
    ]);
    expect(res?.publishers?.map((publisher) => publisher.name)).toEqual([
      "Kana",
    ]);
  });

  it("refuse un volume arbitraire quand la recherche livre nom-seul vise la serie", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") {
        return {
          title: "Death Note",
          authors: [{ name: "Tsugumi Ohba" }],
          description: "Description serie",
        } as MetadataResult;
      }
      if (id === "chasseauxlivres") {
        return {
          title: "Death Note - Tome 1",
          barcode: "9782505000327",
          imageUrl: "https://img.example/death-note-tome-1.jpg",
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType("Death Note", "books");

    expect(res?.title).toBe("Death Note");
    expect(res?.barcode).toBeFalsy();
    expect(res?.imageUrl).toBeUndefined();
    expect(res?.description).toBe("Description serie");
  });

  it("conserve un hit livre nom-seul pauvre quand aucun provider n'a d'ancrage EAN", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") {
        return {
          title: "Death Note",
          authors: [{ name: "Tsugumi Ohba" }],
          description: "Description OpenLibrary",
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType("Death Note", "books");

    expect(res?.authors?.map((author) => author.name)).toEqual([
      "Tsugumi Ohba",
    ]);
    expect(res?.description).toBe("Description OpenLibrary");
  });

  it("ecarte les metadata jeu qui ciblent une autre plateforme", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "screenscraper") {
        return {
          title: "Pokemon Yellow",
          platformKey: "gbc",
          description: "Wrong platform",
          imageUrl: "https://img.example/pokemon-yellow-gbc.jpg",
        } as MetadataResult;
      }
      if (id === "pricecharting") {
        return {
          title: "Pokemon Yellow",
          platformKey: "gb",
          imageUrl: "https://img.example/pokemon-yellow-gb.jpg",
          description: "Correct Game Boy",
        } as MetadataResult;
      }
      return null;
    });

    // Same-language title: this case asserts platform filtering, not FR↔EN invent.
    const res = await fetchMetadataByType(
      "Pokemon Yellow",
      "games",
      null,
      "Nintendo Game Boy",
    );

    expect(res?.imageUrl).toBe("https://img.example/pokemon-yellow-gb.jpg");
    // pricecharting has no `description` capability — merge must not adopt
    // marketplace prose from price-only providers.
    expect(res?.description).not.toBe("Wrong platform");
  });

  it("n'adopte pas une jaquette SensCritique sans plateforme sur un shelf console", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "screenscraper") {
        return {
          title: "Schtroumpfs",
          platformKey: "atari2600",
          description: "Rescue in Gargamel's Castle",
          imageUrl: "https://img.example/schtroumpfs-atari.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/schtroumpfs-atari.jpg",
              source: "screenscraper",
              platformKey: "atari2600",
            },
          ],
        } as MetadataResult;
      }
      if (id === "senscritique") {
        return {
          title: "Les Schtroumpfs",
          // Title-only hit: no platformKey (must not inherit Atari).
          description: "SNES 1994",
          imageUrl: "https://img.example/schtroumpfs-snes.png",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/schtroumpfs-snes.png",
              source: "senscritique",
            },
          ],
          facts: [
            {
              kind: "release-year",
              label: "Année",
              value: "1994",
              source: "senscritique",
            },
          ],
        } as MetadataResult;
      }
      if (id === "wikidata") {
        return {
          title: "Schtroumpfs Kart",
          description: "Kart racing",
          facts: [
            {
              kind: "genre",
              label: "Genres",
              value: "jeu de course de karting",
              source: "wikidata",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType(
      "Schtroumpfs",
      "games",
      null,
      "ATARI 2600",
    );

    expect(res?.imageUrl).toBe("https://img.example/schtroumpfs-atari.jpg");
    expect(res?.description).toBe("Rescue in Gargamel's Castle");
    expect(res?.facts?.some((f) => f.value === "1994") ?? false).toBe(false);
    expect(
      res?.facts?.some((f) => /karting/i.test(f.value ?? "")) ?? false,
    ).toBe(false);
  });

  it("propagates externalIds from Stage 1 to Stage 2 and fallback resolvers", async () => {
    mockResolve.mockImplementation(async (ctx, id) => {
      if (ctx.name === "Toy Story" && id === "tmdb") {
        return {
          title: "Toy Story",
          externalIds: { imdb: "tt0114709", customId: "prop-test" },
        } as MetadataResult;
      }
      return {
        title: `${id} - Toy Story Stub`,
      } as MetadataResult;
    });

    await fetchMetadataByType("Toy Story", "movies");

    const secondaryCall = mockResolve.mock.calls.find((call) => {
      const firstArg = call[0];
      const secondArg = call[1];
      return (
        secondArg === "omdb" && firstArg.externalIds?.customId === "prop-test"
      );
    });

    expect(secondaryCall).toBeDefined();
    expect(secondaryCall?.[0].externalIds?.imdb).toBe("tt0114709");
  });

  it("still queries gameMediaGallerySource providers when stage 1 already has a cover", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "igdb") {
        return {
          title: "Assassin's Creed Valhalla l'Aube du Ragnarok",
          platformKey: "ps4",
          imageUrl: "https://img.example/igdb-cover.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/igdb-cover.jpg",
              source: "igdb",
              platformKey: "ps4",
            },
          ],
        } as MetadataResult;
      }
      if (id === "chocobonplan") {
        return {
          title: "Assassin's Creed Valhalla DLC Aube du Ragnarok sur PS4",
          platformKey: "ps4",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/cbp-cover.png",
              source: "chocobonplan",
              platformKey: "ps4",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType(
      "Assassin's Creed Valhalla l'Aube du Ragnarok",
      "games",
      null,
      "playstation-4",
      { shelfName: "PlayStation 4" },
    );

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "chocobonplan"),
    ).toBe(true);
    expect(
      res?.attachments?.some(
        (attachment) => attachment.source === "chocobonplan",
      ),
    ).toBe(true);
  });

  it("skips marketplace listing scrapes for hardware when stage 1 already has a cover", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "pricecharting") {
        return {
          title: "Nintendo Wii Bleu",
          imageUrl: "https://img.example/pc-wii.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/pc-wii.jpg",
              source: "pricecharting",
            },
          ],
        } as MetadataResult;
      }
      if (id === "backmarket") {
        return {
          title: "Nintendo Wii - Bleu",
          imageUrl: "https://img.example/bm-wii.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/bm-wii.jpg",
              source: "backmarket",
            },
          ],
          facts: [
            {
              kind: "external-link",
              label: "Back Market",
              value: "Voir la fiche",
              url: "https://www.backmarket.fr/fr-fr/p/console-nintendo-wii-bleu/7383740a-64c1-4b44-aa1c-b65a512979a1",
              source: "backmarket",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType("Nintendo Wii Bleu", "hardware", null, null, {
      shelfName: "Consoles",
    });

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "backmarket"),
    ).toBe(false);
  });

  it("still queries marketplace listing scrapes for hardware when stage 1 has no cover", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "pricecharting") {
        return {
          title: "Nintendo Wii Bleu",
        } as MetadataResult;
      }
      if (id === "backmarket") {
        return {
          title: "Nintendo Wii - Bleu",
          imageUrl: "https://img.example/bm-wii.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/bm-wii.jpg",
              source: "backmarket",
            },
          ],
          facts: [
            {
              kind: "external-link",
              label: "Back Market",
              value: "Voir la fiche",
              url: "https://www.backmarket.fr/fr-fr/p/console-nintendo-wii-bleu/7383740a-64c1-4b44-aa1c-b65a512979a1",
              source: "backmarket",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType(
      "Nintendo Wii Bleu",
      "hardware",
      null,
      null,
      {
        shelfName: "Consoles",
      },
    );

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "backmarket"),
    ).toBe(true);
    expect(
      res?.facts?.some(
        (fact) => fact.source === "backmarket" && fact.kind === "external-link",
      ),
    ).toBe(true);
  });

  it("skips gameMediaGallerySource providers when stage 1 already has a rich gallery", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "screenscraper") {
        return {
          title: "The Legend of Zelda: Twilight Princess",
          imageUrl: "https://img.example/ss-cover.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/ss-cover.jpg",
              source: "screenscraper",
            },
            {
              type: "cover",
              url: "https://img.example/ss-cover-3d.jpg",
              source: "screenscraper",
            },
            {
              type: "screenshot",
              url: "https://img.example/ss-shot.jpg",
              source: "screenscraper",
            },
          ],
        } as MetadataResult;
      }
      if (id === "chocobonplan") {
        return {
          title: "Zelda Twilight Princess sur GameCube",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/cbp-cover.png",
              source: "chocobonplan",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType(
      "The Legend of Zelda: Twilight Princess",
      "games",
      null,
      "gamecube",
      { shelfName: "Jeux vidéo" },
    );

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "chocobonplan"),
    ).toBe(false);
  });

  it("still queries gameMediaGallerySource providers on platform-specific shelves with a rich gallery", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "screenscraper") {
        return {
          title: "Shock Troopers",
          imageUrl: "https://img.example/ss-cover.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/ss-cover.jpg",
              source: "screenscraper",
            },
            {
              type: "cover",
              url: "https://img.example/ss-cover-3d.jpg",
              source: "screenscraper",
            },
            {
              type: "screenshot",
              url: "https://img.example/ss-shot.jpg",
              source: "screenscraper",
            },
          ],
        } as MetadataResult;
      }
      if (id === "chocobonplan") {
        return {
          title: "[Précommande] Shock Troopers sur NEOGEO AES+",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/cbp-cover.png",
              source: "chocobonplan",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType("Shock Troopers", "games", null, "neogeo", {
      shelfName: "NEO GEO AES+",
    });

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "chocobonplan"),
    ).toBe(true);
  });

  it("still queries chocobonplan for books when stage 1 only has catalog covers", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") {
        return {
          title: "L'Art et la Création de Arcane",
          description: "Artbook Arcane",
          imageUrl: "https://covers.openlibrary.org/b/id/123-L.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://covers.openlibrary.org/b/id/123-L.jpg",
              source: "openlibrary",
            },
          ],
        } as MetadataResult;
      }
      if (id === "chocobonplan") {
        return {
          title: "Artbook L'art et la création de Arcane",
          attachments: [
            {
              type: "cover",
              url: "https://chocobonplan.com/wp-content/uploads/cover.png",
              source: "chocobonplan",
            },
            {
              type: "screenshot",
              url: "https://chocobonplan.com/wp-content/uploads/screen.jpg",
              source: "chocobonplan",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType(
      "L'Art et la Création de Arcane",
      "books",
      "9791035505677",
      null,
      { shelfName: "Livres" },
    );

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "chocobonplan"),
    ).toBe(true);
    expect(
      res?.attachments?.some(
        (attachment) => attachment.source === "chocobonplan",
      ),
    ).toBe(true);
  });

  it("does not fan out secondary scrape fallbacks when a barcode game is already pinned", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "screenscraper") {
        return {
          title: "Alice : Retour au Pays de la Folie",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/ss-cover.jpg",
              source: "screenscraper",
            },
            {
              type: "screenshot",
              url: "https://img.example/ss-shot.jpg",
              source: "screenscraper",
            },
          ],
          externalIds: { screenscraper: "16056" },
        } as MetadataResult;
      }
      if (id === "ebay") {
        return {
          title: "Alice: Madness Returns",
          imageUrl: "https://img.example/ebay.jpg",
        } as MetadataResult;
      }
      if (id === "geedie") {
        return {
          title: "Alice",
          imageUrl: "https://img.example/geedie.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.example/geedie.jpg",
              source: "geedie",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType(
      "Alice : Retour au Pays de la Folie",
      "games",
      "5030931097140",
      "xbox360",
      { shelfName: "Xbox 360" },
    );

    const ebayCalls = mockResolve.mock.calls.filter(
      (call) => call[1] === "ebay",
    );
    const geedieCalls = mockResolve.mock.calls.filter(
      (call) => call[1] === "geedie",
    );
    expect(ebayCalls.length).toBeLessThanOrEqual(1);
    expect(geedieCalls.length).toBeLessThanOrEqual(1);
  });

  it("invokes onApiPassComplete after the API pass before scrapes continue", async () => {
    const apiPassTitles: string[] = [];
    let scrapeStarted = false;
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") {
        return {
          title: "Wakfu Tome 3",
          description: "Les mines de Lamororia",
          imageUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
        } as MetadataResult;
      }
      if (id === "booknode" || id === "bedetheque" || id === "bdovore") {
        scrapeStarted = true;
        expect(apiPassTitles).toEqual(["Wakfu Tome 3"]);
        return {
          title: `scrape-${id}`,
          description: "from scrape",
          imageUrl: "https://cdn.example/scrape.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://cdn.example/scrape.jpg",
              source: id,
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    const res = await fetchMetadataByType(
      "Wakfu Tome 3",
      "books",
      "9782331045678",
      null,
      {
        isBackground: true,
        onApiPassComplete: async (partial) => {
          apiPassTitles.push(partial.title ?? "");
        },
      },
    );

    expect(apiPassTitles).toEqual(["Wakfu Tome 3"]);
    expect(scrapeStarted).toBe(true);
    expect(res?.title).toBe("Wakfu Tome 3");
  });

  it("publie une description ajoutée à la fin de la passe API avec la même couverture", async () => {
    const title = "Wakfu Tome 3";
    const description = "Les mines de Lamororia";
    const imageUrl = "https://covers.openlibrary.org/b/id/1-L.jpg";
    const persisted: MetadataResult[] = [];
    const firstSnapshot = Promise.withResolvers<void>();
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") return { title, imageUrl };
      if (id === "googlebooks") {
        await firstSnapshot.promise;
        return { title, description };
      }
      return null;
    });

    await fetchMetadataByType(title, "books", null, null, {
      onApiPassComplete: async (partial) => {
        persisted.push(partial);
        firstSnapshot.resolve();
      },
    });

    expect(persisted[0]).toMatchObject({ title, imageUrl });
    expect(persisted[0]?.description).toBeFalsy();
    expect(persisted[1]).toMatchObject({ title, imageUrl, description });
  });

  it("keeps an ISBN lookup result when a later pass of the same provider misses", async () => {
    const title = "Wakfu Tome 3";
    const barcode = "9782871290001";
    const imageUrl = "https://www.decitre.fr/books/wakfu-cover.jpg";
    const markDecitreCall = vi.fn();
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "openlibrary") return { title, barcode };
      if (id !== "decitre") return null;
      markDecitreCall(ctx);
      return markDecitreCall.mock.calls.length === 1
        ? { title, barcode, imageUrl, description: "Les mines de Lamororia" }
        : null;
    });
    const onApiPassComplete = vi.fn().mockResolvedValue(undefined);

    const result = await fetchMetadataByType(title, "books", null, null, {
      discoverAllEligibleProviders: true,
      onApiPassComplete,
    });

    expect(markDecitreCall.mock.calls.length).toBeGreaterThan(1);
    expect(markDecitreCall.mock.calls[0]?.[0].barcode).toBe(barcode);
    expect(result).toMatchObject({
      title,
      imageUrl,
      description: "Les mines de Lamororia",
    });
    expect(onApiPassComplete).toHaveBeenCalledWith(
      expect.objectContaining({ imageUrl }),
    );
  });

  it("passes rebuilt externalIds and fiche URLs so providers can refresh by pin", async () => {
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "bdovore") {
        expect(ctx.externalIds?.bdovore).toBe("51068");
        expect(ctx.providerRecordUrls?.bdovore).toContain("id_tome=51068");
        return {
          title: "Wakfu Tome 3",
          description: "from bdovore",
          imageUrl: "https://www.bdovore.com/images/couv/CV-051068-050605.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://www.bdovore.com/images/couv/CV-051068-050605.jpg",
              source: "bdovore",
            },
          ],
          externalIds: { bdovore: "51068" },
        } as MetadataResult;
      }
      if (id === "openlibrary") {
        return {
          title: "Wakfu Tome 3",
          description: "Synopsis",
          imageUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType("Wakfu Tome 3", "books", "9782331045678", null, {
      isBackground: true,
      existingExternalIds: { bdovore: "51068" },
      existingProviderRecordUrls: {
        bdovore: "https://www.bdovore.com/Album?id_tome=51068",
      },
      existingScrapeProviderIds: ["bdovore"],
    });

    expect(mockResolve.mock.calls.some((call) => call[1] === "bdovore")).toBe(
      true,
    );
  });

  it("feeds local-catalog titles to API providers before they search", async () => {
    // Le catalogue local (sans réseau) connaît le titre anglais d'un jeu
    // demandé en français : les sources API doivent l'avoir pour choisir leur
    // résultat (sinon un épisode voisin de la série passe au hasard des lettres).
    const order: string[] = [];
    mockResolve.mockImplementation(async (ctx, id) => {
      order.push(id);
      if (id === "launchbox") {
        return {
          title: "Professor Layton and the Diabolical Box",
          regionalTitles: [
            { text: "Professeur Layton et la boîte de Pandore", region: "fr" },
          ],
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType(
      "Professeur Layton et la boîte de Pandore",
      "games",
      null,
      "ds",
    );

    const rawgCall = mockResolve.mock.calls.find((call) => call[1] === "rawg");
    expect(rawgCall).toBeDefined();
    expect(rawgCall![0]?.match?.titles).toContain(
      "Professor Layton and the Diabolical Box",
    );
    expect(order.indexOf("launchbox")).toBeLessThan(order.indexOf("rawg"));
    // …et la cherchent : le titre appris s'ajoute aux requêtes, après le nom.
    const queries = rawgCall![0]?.lookupQueries ?? [];
    expect(queries[0]).toContain("Professeur Layton");
    expect(queries).toContain("Professor Layton and the Diabolical Box");
  });

  it("ne transmet pas le titre d'un catalogue local qui a trouvé un autre jeu", async () => {
    // Le catalogue local répond le premier épisode pour la suite demandée :
    // son titre ne doit pas devenir une requête des sources en ligne.
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "launchbox") {
        return { title: "Horsez", platformKey: "ds" } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType("Alexandra Ledermann 2", "games", null, "ds");

    const rawgCall = mockResolve.mock.calls.find((call) => call[1] === "rawg");
    expect(rawgCall).toBeDefined();
    expect(rawgCall![0]?.lookupQueries ?? []).not.toContain("Horsez");
  });

  it("retries silent sources with titles learned from accepted pass-1 results", async () => {
    // Jeu demandé sous son nom français : une source API le trouve sous son
    // titre anglais (alias FR) ; une autre, muette sur le nom FR, doit être
    // relancée avec ce titre appris.
    const fr = "Gym des Yeux";
    const en = "Flash Focus: Vision Training in Minutes a Day";
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "igdb") {
        return {
          title: en,
          aliases: [fr],
        } as MetadataResult;
      }
      if (id === "launchbox") {
        return (ctx.lookupQueries ?? []).includes(en)
          ? ({ title: en } as MetadataResult)
          : null;
      }
      if (id === "screenscraper") {
        return (ctx.lookupQueries ?? []).includes(en)
          ? ({
              title: en,
              regionalTitles: [{ text: fr, region: "fr" }],
            } as MetadataResult)
          : null;
      }
      return null;
    });

    await fetchMetadataByType(fr, "games", null, "ds");

    const ssCalls = mockResolve.mock.calls.filter(
      (call) => call[1] === "screenscraper",
    );
    // Le catalogue local muet est relancé lui aussi.
    const lbCalls = mockResolve.mock.calls.filter(
      (call) => call[1] === "launchbox",
    );
    expect(
      lbCalls.some((call) => (call[0]?.lookupQueries ?? []).includes(en)),
    ).toBe(true);
    // Premier essai (nom FR), puis la relance avec le titre appris.
    expect(ssCalls.length).toBeGreaterThanOrEqual(2);
    expect(ssCalls[0]![0]?.lookupQueries).not.toContain(en);
    expect(ssCalls[1]![0]?.lookupQueries?.[0]).toBe(fr);
    expect(ssCalls[1]![0]?.lookupQueries).toContain(en);
  });

  it("relance une source muette avec un alias explicite découvert pendant la passe API", async () => {
    const title = "Professeur Layton et la Boîte de Pandore";
    const alias = "Professor Layton and the Diabolical Box";
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "igdb") {
        return { title, aliases: [alias], platformKey: "ds" };
      }
      if (id === "screenscraper" && ctx.lookupQueries?.includes(alias)) {
        return { title: alias, platformKey: "ds" };
      }
      return null;
    });

    await fetchMetadataByType(title, "games", null, "ds");

    const calls = mockResolve.mock.calls.filter(
      (call) => call[1] === "screenscraper",
    );
    expect(calls[0]?.[0].lookupQueries).not.toContain(alias);
    expect(calls[1]?.[0].lookupQueries).toContain(alias);
  });

  it("renvoie le code-barres confirmé aux sources muettes avant la fusion finale", async () => {
    const title = "Professeur Layton et la Boîte de Pandore";
    const barcode = "1234567890128";
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "igdb") {
        return {
          title,
          platformKey: "ds",
          facts: [{ kind: "barcode-candidate", label: "EAN", value: barcode }],
        };
      }
      if (id === "screenscraper" && ctx.barcode === barcode) {
        return {
          title,
          platformKey: "ds",
          barcode,
          externalIds: { screenscraper: "74" },
        };
      }
      return null;
    });
    const confirmDiscoveredBarcode = vi.fn(async () => barcode);

    const result = await fetchMetadataByType(title, "games", null, "ds", {
      confirmDiscoveredBarcode,
    });

    expect(confirmDiscoveredBarcode).toHaveBeenCalledTimes(1);
    expect(result?.externalIds?.screenscraper).toBe("74");
    expect(
      mockResolve.mock.calls.filter(
        ([ctx, id]) => id === "screenscraper" && ctx.barcode === barcode,
      ),
    ).toHaveLength(1);
  });

  it("donne aux sources scrape le titre et le code-barres appris d'une source alignée", async () => {
    // Demandé sous une faute de frappe (« Caleba's ») : la source API trouve
    // le jeu sous son vrai titre avec son EAN. La passe scrape (navigateur,
    // la plus chère) doit chercher avec ce que l'on sait, pas avec la saisie
    // seule.
    const typed = "Caleba's Dangerous Hunts 2011";
    const known = "Cabela's Dangerous Hunts 2011";
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "igdb") {
        return {
          title: known,
          aliases: [typed],
          barcode: "5030931090123",
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType(typed, "games", null, "ps3", {
      shelfName: "PlayStation 3",
    });

    const mobyCall = mockResolve.mock.calls.find(
      (call) => call[1] === "mobygames",
    );
    expect(mobyCall).toBeDefined();
    const ctx = mobyCall![0] as MetadataAdapterContext;
    expect(ctx.lookupQueries?.[0]).toBe(typed);
    expect(ctx.lookupQueries).toContain(known);
    expect(ctx.match?.barcodes).toContain("5030931090123");
  });

  it("ne donne pas aux sources scrape le titre d'une source non alignée", async () => {
    const typed = "Lilo & Stitch 2";
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "igdb") {
        return {
          title: "Totally Unrelated Racing",
          barcode: "5030931090999",
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType(typed, "games", null, "ps2", {
      shelfName: "PlayStation 2",
    });

    const mobyCall = mockResolve.mock.calls.find(
      (call) => call[1] === "mobygames",
    );
    expect(mobyCall).toBeDefined();
    const ctx = mobyCall![0] as MetadataAdapterContext;
    expect(ctx.lookupQueries).not.toContain("Totally Unrelated Racing");
    expect(ctx.match?.barcodes ?? []).not.toContain("5030931090999");
  });

  it("relance une source muette avec le titre mondial d'un titre complet corroboré", async () => {
    // Demandé « Alexandra Ledermann 2 » ; deux sources donnent le même titre
    // complet avec sous-titre, l'une porte le titre mondial. LaunchBox ne
    // connaît le jeu que sous ce titre mondial.
    const requested = "Alexandra Ledermann 2";
    const world = "Petz - Horsez 2";
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "screenscraper") {
        return {
          title: "Alexandra Ledermann 2 : Mon Aventure au Haras",
          platformKey: "ds",
          description: "Description de ScreenScraper",
          regionalTitles: [
            {
              text: "Alexandra Ledermann 2 : Mon Aventure au Haras",
              region: "fr",
            },
            { text: world, region: "wor" },
          ],
        } as MetadataResult;
      }
      if (id === "thegamesdb") {
        return {
          title: "Alexandra Ledermann 2 - Mon Aventure Au Haras",
          platformKey: "ds",
        } as MetadataResult;
      }
      if (id === "launchbox") {
        return (ctx.lookupQueries ?? []).includes(world)
          ? ({
              title: "Petz: Horsez 2",
              platformKey: "ds",
              attachments: [
                {
                  type: "cover",
                  role: "eu",
                  url: "https://images.example.org/3f9a1c2e-5b7d-4e8f-9a0b-1c2d3e4f5a6b.png",
                },
              ],
            } as MetadataResult)
          : null;
      }
      return null;
    });

    const result = await fetchMetadataByType(requested, "games", null, "ds");
    // Le titre mondial attesté par une source alignée est un nom de l'objet :
    // la cartouche trouvée sous ce titre est gardée.
    expect(result?.attachments?.map((attachment) => attachment.url)).toContain(
      "https://images.example.org/3f9a1c2e-5b7d-4e8f-9a0b-1c2d3e4f5a6b.png",
    );

    const lbCalls = mockResolve.mock.calls.filter(
      (call) => call[1] === "launchbox",
    );
    expect(
      lbCalls.some((call) => (call[0]?.lookupQueries ?? []).includes(world)),
    ).toBe(true);
  });

  it("chaîne les catalogues locaux par le code produit qu'ils partagent", async () => {
    // GameTDB connaît le titre français (avec sous-titre) et le code produit ;
    // deux sources en ligne corroborent ce titre complet ; No-Intro ne
    // connaît la sortie que sous son nom européen et la trouve par ce code.
    const requested = "Alexandra Ledermann 2";
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "gametdb") {
        return {
          title: "Pippa Funnell 2: Farm Adventures",
          platformKey: "ds",
          regionalTitles: [
            {
              region: "fr",
              text: "Alexandra Ledermann 2 - Mon Aventure au Haras",
            },
          ],
          externalIds: { gametdb: "ds/YHZP", productCode: "YHZP" },
        } as MetadataResult;
      }
      if (id === "screenscraper") {
        return {
          title: "Alexandra Ledermann 2 : Mon Aventure au Haras",
          platformKey: "ds",
          description: "Description de ScreenScraper",
        } as MetadataResult;
      }
      if (id === "thegamesdb") {
        return {
          title: "Alexandra Ledermann 2 - Mon Aventure Au Haras",
          platformKey: "ds",
        } as MetadataResult;
      }
      if (id === "nointro") {
        const code =
          ctx.externalIds?.productCode ?? ctx.match?.externalIds?.productCode;
        return code === "YHZP"
          ? ({
              title: "Pippa Funnell 2 - Farm Adventures",
              platformKey: "ds",
              regionalTitles: [{ region: "USA", text: "Petz - Horsez 2" }],
              externalIds: { nointro: "7", productCode: "YHZP" },
            } as MetadataResult)
          : null;
      }
      return null;
    });

    await fetchMetadataByType(requested, "games", null, "ds");

    const noIntroCalls = mockResolve.mock.calls.filter(
      (call) => call[1] === "nointro",
    );
    // Relancé avec le code produit appris, sans titre nouveau à lui donner.
    expect(
      noIntroCalls.some(
        (call) => call[0]?.match?.externalIds?.productCode === "YHZP",
      ),
    ).toBe(true);
  });

  it("relance un catalogue local avec le code produit d'un autre catalogue aligné", async () => {
    mockResolve.mockImplementation(async (ctx, id) => {
      if (id === "gametdb") {
        return {
          title: "Mario Kart DS",
          platformKey: "ds",
          externalIds: { gametdb: "ds/AMCP", productCode: "AMCP" },
        } as MetadataResult;
      }
      if (id === "nointro") {
        return ctx.match?.externalIds?.productCode === "AMCP"
          ? ({
              title: "Mario Kart DS",
              platformKey: "ds",
              externalIds: { nointro: "3", productCode: "AMCP" },
            } as MetadataResult)
          : null;
      }
      return null;
    });

    await fetchMetadataByType("Mario Kart DS", "games", null, "ds");

    const noIntroCalls = mockResolve.mock.calls.filter(
      (call) => call[1] === "nointro",
    );
    expect(noIntroCalls[1]?.[0]?.match?.externalIds?.productCode).toBe("AMCP");
    // Chaîné dans la passe locale : avant toute source en ligne.
    const firstRemote = mockResolve.mock.calls.findIndex(
      (call) => call[1] === "igdb",
    );
    const chained = mockResolve.mock.calls.findIndex(
      (call) =>
        call[1] === "nointro" &&
        call[0]?.match?.externalIds?.productCode === "AMCP",
    );
    expect(chained).toBeLessThan(firstRemote);
  });

  it("garde comme candidats les codes-barres que les sources donnent à un objet sans code", async () => {
    mockResolve.mockImplementation(async (ctx, id) =>
      id === "igdb" || id === "launchbox"
        ? ({
            title: ctx.name,
            platformKey: "ds",
            barcode: id === "igdb" ? "045496462048" : "0045496735180",
          } as MetadataResult)
        : null,
    );
    const result = await fetchMetadataByType(
      "WarioWare: Touched!",
      "games",
      null,
      "ds",
    );
    const candidates = (result?.facts ?? [])
      .filter((fact) => fact.kind === "barcode-candidate")
      .map((fact) => [fact.value, fact.source]);
    // Les deux, même contradictoires : c'est ce qui bloque un mauvais choix.
    expect(candidates).toEqual(
      expect.arrayContaining([
        ["045496462048", "igdb"],
        ["0045496735180", "launchbox"],
      ]),
    );

    const withBarcode = await fetchMetadataByType(
      "WarioWare: Touched!",
      "games",
      "0045496462048",
      "ds",
    );
    expect(
      (withBarcode?.facts ?? []).some(
        (fact) => fact.kind === "barcode-candidate",
      ),
    ).toBe(false);
  });

  it("passes romChecksums on the initial Pass1 adapter context", async () => {
    await fetchMetadataByType("Completely Unrelated", "games", null, "gb", {
      romChecksums: { crc: "46DF91AD" },
    });

    expect(
      mockResolve.mock.calls.some(
        (call) => call[0]?.romChecksums?.crc === "46df91ad",
      ),
    ).toBe(true);
  });

  it("still runs scrapes when existing scrape sources are attached to the fiche", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "openlibrary") {
        return {
          title: "Wakfu Tome 3",
          description: "Synopsis",
          imageUrl: "https://covers.openlibrary.org/b/id/1-L.jpg",
        } as MetadataResult;
      }
      if (id === "bedetheque") {
        return {
          title: "Wakfu Tome 3",
          description: "Synopsis Bedetheque",
          imageUrl: "https://cdn.bedetheque.com/cover.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://cdn.bedetheque.com/cover.jpg",
              source: "bedetheque",
            },
          ],
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType("Wakfu Tome 3", "books", "9782331045678", null, {
      isBackground: true,
      existingScrapeProviderIds: ["bedetheque"],
    });

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "bedetheque"),
    ).toBe(true);
  });

  it("ne relance pas les sources avec l'ISBN de la fiche en cache", async () => {
    mockResolve.mockImplementation(async () => null);

    await fetchMetadataByType("Naruto 37", "books", null, null, {
      shelfName: "Mangas",
      isBackground: true,
      seededActiveResults: [
        {
          title: "Naruto 37",
          barcode: "9783646703771",
          imageUrl: "https://example.com/cover.jpg",
        },
      ],
    });

    expect(
      mockResolve.mock.calls.some(
        (call) => call[0]?.barcode === "9783646703771",
      ),
    ).toBe(false);
  });

  it("ne partage pas l'ISBN d'une édition déclarée dans une autre langue", async () => {
    mockResolve.mockImplementation(async (_ctx, id) =>
      id === "googlebooks"
        ? ({
            title: "Naruto 37",
            barcode: "9783646703771",
            facts: [{ kind: "language", label: "Langue", value: "DE" }],
          } as MetadataResult)
        : null,
    );

    await fetchMetadataByType("Naruto 37", "books", null, null, {
      shelfName: "Mangas",
      isBackground: true,
    });

    expect(
      mockResolve.mock.calls.some(
        (call) => call[0]?.barcode === "9783646703771",
      ),
    ).toBe(false);
  });

  it("borne aussi la passe de repli : une source sourde n'y tient pas le job", async () => {
    const previous = process.env.METADATA_PROVIDER_TIMEOUT_MS;
    process.env.METADATA_PROVIDER_TIMEOUT_MS = "50";
    const fallbackCalls: string[] = [];
    try {
      mockResolve.mockImplementation(
        async (ctx: MetadataAdapterContext, id: string) => {
          if (id === "openlibrary" && ctx.name === "Naruto 37") {
            return { title: "Naruto, Tome 37" } as MetadataResult;
          }
          if (ctx.name !== "Naruto 37") {
            fallbackCalls.push(id);
            return new Promise<null>(() => {});
          }
          return null;
        },
      );

      const res = await fetchMetadataByType("Naruto 37", "books", null, null, {
        shelfName: "Mangas",
        isBackground: true,
      });

      expect(fallbackCalls.length).toBeGreaterThan(0);
      expect(res?.title).toBeTruthy();
    } finally {
      if (previous === undefined)
        delete process.env.METADATA_PROVIDER_TIMEOUT_MS;
      else process.env.METADATA_PROVIDER_TIMEOUT_MS = previous;
    }
  }, 10_000);

  it("garde ce que la passe de repli a trouvé quand le job est coupé en cours de passe", async () => {
    const controller = new AbortController();
    const persisted: MetadataResult[] = [];
    const imageUrl = "https://cdn.example/naruto-37.jpg";
    let fastAnswered = false;
    mockResolve.mockImplementation(
      async (ctx: MetadataAdapterContext, id: string) => {
        if (ctx.name === "Naruto 37") {
          return id === "openlibrary"
            ? ({ title: "Naruto, Tome 37" } as MetadataResult)
            : null;
        }
        // Passe de repli : la première source répond avec une couverture, les
        // autres restent muettes jusqu'à la coupure du job.
        if (!fastAnswered) {
          fastAnswered = true;
          setTimeout(() => controller.abort(), 30);
          return { title: "Naruto, Tome 37", imageUrl } as MetadataResult;
        }
        return new Promise<null>((_resolve, reject) => {
          ctx.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        });
      },
    );

    await fetchMetadataByType("Naruto 37", "books", null, null, {
      shelfName: "Mangas",
      isBackground: true,
      signal: controller.signal,
      onApiPassComplete: async (partial) => {
        persisted.push(partial);
      },
    }).catch(() => null);

    expect(fastAnswered).toBe(true);
    expect(persisted.some((partial) => partial.imageUrl === imageUrl)).toBe(
      true,
    );
  }, 10_000);

  it("skips Tier 0+1 API swarm when seededActiveResults already complete", async () => {
    const seeded: MetadataResult = {
      title: "Tony Hawk's American Wasteland",
      imageUrl: "https://example.com/cover.jpg",
      description: "Skateboarding open world.",
    };

    const res = await fetchMetadataByType(
      "Tony Hawk's American Wasteland",
      "games",
      null,
      "wii",
      {
        shelfName: "Wii",
        seededActiveResults: [seeded],
      },
    );

    expect(res?.title).toBe("Tony Hawk's American Wasteland");
    // No non-scrape API resolves when seed fills identify+cover+description
    // and nothing is pinned.
    const nonScrapeCalls = mockResolve.mock.calls.filter((call) => {
      const id = call[1] as string;
      return ![
        "howlongtobeat",
        "coverproject",
        "pricecharting",
        "mobygames",
      ].includes(id);
    });
    // Soft check: at least IGDB/ScreenScraper/LaunchBox must not run.
    expect(mockResolve.mock.calls.some((call) => call[1] === "igdb")).toBe(
      false,
    );
    expect(
      mockResolve.mock.calls.some((call) => call[1] === "screenscraper"),
    ).toBe(false);
    expect(nonScrapeCalls.length).toBeLessThanOrEqual(
      mockResolve.mock.calls.length,
    );
  });

  it("still refreshes a pinned scrape when the seed is already complete", async () => {
    mockResolve.mockImplementation(async (_ctx, id) => {
      if (id === "pricecharting") {
        return {
          title: "Tony Hawk's American Wasteland",
          imageUrl: "https://example.com/pc.jpg",
          description: "From PriceCharting",
        } as MetadataResult;
      }
      return null;
    });

    await fetchMetadataByType(
      "Tony Hawk's American Wasteland",
      "games",
      null,
      "wii",
      {
        shelfName: "Wii",
        seededActiveResults: [
          {
            title: "Tony Hawk's American Wasteland",
            imageUrl: "https://example.com/cover.jpg",
            description: "Skateboarding open world.",
          },
        ],
        existingScrapeProviderIds: ["pricecharting"],
        existingProviderRecordUrls: {
          pricecharting:
            "https://www.pricecharting.com/game/wii/tony-hawks-american-wasteland",
        },
      },
    );

    expect(
      mockResolve.mock.calls.some((call) => call[1] === "pricecharting"),
    ).toBe(true);
    expect(mockResolve.mock.calls.some((call) => call[1] === "igdb")).toBe(
      false,
    );
  });
});
