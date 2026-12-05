import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

import { httpGet } from "@/lib/http/httpClient";

import {
  createRawgResolver,
  filterRawgStoresForShelf,
  filterRawgTagsForShelf,
  pickRawgSearchMatch,
  preferResolvedRawgPlatformNames,
  readRawgCatalogAliases,
  readRawgGameplayClip,
} from "./resolver";

describe("readRawgGameplayClip", () => {
  it("returns the first HTTP clip URL with its label", () => {
    expect(
      readRawgGameplayClip({
        clips: {
          clips: [
            {
              clip: "https://media.rawg.io/media/clips/example.mp4",
              preview: "https://media.rawg.io/media/clips/example.jpg",
              video: "Trailer",
            },
          ],
        },
      }),
    ).toEqual({
      url: "https://media.rawg.io/media/clips/example.mp4",
      label: "Trailer",
    });
  });

  it("ignores entries without a usable clip URL", () => {
    expect(
      readRawgGameplayClip({
        clips: {
          clips: [{ clip: "", video: "Trailer" }, { clip: "ftp://bad" }],
        },
      }),
    ).toBeNull();
  });
});

describe("readRawgCatalogAliases", () => {
  it("collects name_original and alternative_names from detail", () => {
    expect(
      readRawgCatalogAliases({
        name_original: "Pokémon Yellow",
        alternative_names: [
          "Pokemon Jaune",
          { name: "Pocket Monsters Pikachu" },
        ],
      }),
    ).toEqual(["Pokémon Yellow", "Pokemon Jaune", "Pocket Monsters Pikachu"]);
  });
});

describe("pickRawgSearchMatch", () => {
  // Recherche RAWG par titre français : RAWG ne renvoie que des noms anglais,
  // trois épisodes DS de la même série (réponse réelle du 2026-11-29).
  const ds = [{ platform: { name: "Nintendo DS" } }];
  const seriesHits = [
    { name: "Professor Layton and the Diabolical Box", platforms: ds },
    { name: "Professor Layton and the Last Specter", platforms: ds },
    { name: "Professor Layton and the Unwound Future", platforms: ds },
  ];

  it("picks the episode matching a title other sources already know", () => {
    expect(
      pickRawgSearchMatch(
        seriesHits,
        "Professeur Layton et la boîte de Pandore",
        "Nintendo DS",
        ["Professor Layton and the Diabolical Box"],
      )?.name,
    ).toBe("Professor Layton and the Diabolical Box");
  });

  const retailYellow = {
    name: "Pokémon Yellow Version: Special Pikachu Edition",
    platforms: [
      { platform: { name: "Game Boy" } },
      { platform: { name: "Game Boy Color" } },
      { platform: { name: "Web" } },
    ],
  };
  const fangameOnlyWeb = {
    name: "Pokemon Yellow Version: Special Pikachu Edition",
    platforms: [{ platform: { name: "Web" } }],
  };

  it("prefers a Game Boy hit over a Web-only fangame", () => {
    expect(
      pickRawgSearchMatch(
        [fangameOnlyWeb, retailYellow],
        "Pokémon Yellow Version: Special Pikachu Edition",
        "Nintendo Gameboy",
      ),
    ).toEqual(retailYellow);
  });

  it("returns null when only a wrong-platform fangame aligns", () => {
    expect(
      pickRawgSearchMatch(
        [fangameOnlyWeb],
        "Pokémon Yellow Version: Special Pikachu Edition",
        "Nintendo Gameboy",
      ),
    ).toBeNull();
  });
});

describe("RAWG fact sanitizers", () => {
  it("drops Web when console platforms are present", () => {
    expect(
      preferResolvedRawgPlatformNames([
        "Game Boy",
        "Web",
        "Game Boy Color",
        "Nintendo",
      ]),
    ).toEqual(["Game Boy", "Game Boy Color", "Nintendo"]);
  });

  it("drops itch.io stores on a cartridge shelf", () => {
    expect(
      filterRawgStoresForShelf(
        ["itch.io", "Nintendo eShop"],
        "Nintendo Gameboy",
      ),
    ).toEqual(["Nintendo eShop"]);
  });

  it("drops fangame community tags on a cartridge shelf", () => {
    expect(
      filterRawgTagsForShelf(
        ["2D", "Horror", "GameMaker", "pokemon", "Fangame", "Game Boy"],
        "Nintendo Gameboy",
      ),
    ).toEqual(["2D", "pokemon", "Game Boy"]);
  });
});

describe("createRawgResolver — sa propre source seulement", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(httpGet).mockReset();
  });

  // 2026-12-05 : RAWG cherchait aussi la jaquette chez Cover Project (32 URL
  // devinées puis la recherche par le solver) : 15 s dans RAWG pour un travail
  // que la source Cover Project fait déjà de son côté.
  it("n'interroge que l'API RAWG et garde son image comme image RAWG", async () => {
    vi.stubEnv("RAWG_API_KEY", "test-key");
    const game = {
      id: 1,
      slug: "delta-force-urban-warfare",
      name: "Delta Force: Urban Warfare",
      background_image: "https://media.rawg.io/media/games/delta.jpg",
      platforms: [{ platform: { name: "PlayStation" } }],
    };
    vi.mocked(httpGet).mockImplementation(
      async (url: string) =>
        ({
          data: url.includes("/games?") ? { results: [game] } : game,
        }) as never,
    );

    const result = await createRawgResolver({ formatScore: () => null })(
      "Delta Force Urban Warfare",
      "PlayStation",
    );

    const hosts = vi
      .mocked(httpGet)
      .mock.calls.map(([url]) => new URL(String(url)).host);
    expect(new Set(hosts)).toEqual(new Set(["api.rawg.io"]));
    expect(
      result?.attachments?.find((entry) => entry.type === "cover"),
    ).toMatchObject({
      url: "https://media.rawg.io/media/games/delta.jpg",
      source: "rawg",
    });
  });
});
