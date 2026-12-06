import { describe, expect, it, vi } from "vitest";

import type {
  ShelfArtSuggestion,
  ProviderModule,
} from "@/types/providerModule";

import { suggestShelfArt } from "./shelfArt";

const art = (url: string, provider = "a"): ShelfArtSuggestion => ({
  url,
  kind: "logo",
  tags: [],
  provider,
  providerLabel: provider.toUpperCase(),
  sourceUrl: `https://example.test/${provider}`,
});

function moduleWith(
  id: string,
  suggest?: ProviderModule["suggestShelfArt"],
): ProviderModule {
  return {
    info: {
      id,
      label: id,
      types: ["games"],
      capabilities: [],
      auth: { kind: "none" },
      canonical: false,
    },
    ...(suggest ? { suggestShelfArt: suggest } : {}),
  };
}

describe("suggestShelfArt", () => {
  it("passe le nom, le type et la plateforme dérivée à chaque source", async () => {
    const asked: Array<{
      shelfName: string;
      shelfType: string;
      platformKey?: string | null;
    }> = [];
    const result = await suggestShelfArt(
      { shelfName: "PlayStation 4", shelfType: "games" },
      [
        moduleWith("a", async (input) => {
          asked.push(input);
          return [art("https://a.test/1.png"), art("https://a.test/2.png")];
        }),
        moduleWith("b", async () => [
          art("https://a.test/1.png", "b"),
          art("https://b.test/3.png", "b"),
        ]),
        moduleWith("muet"),
      ],
    );
    expect(asked).toEqual([
      {
        shelfName: "PlayStation 4",
        shelfType: "games",
        platformKey: "ps4",
      },
    ]);
    expect(result.suggestions.map((s) => s.url)).toEqual([
      "https://a.test/1.png",
      "https://a.test/2.png",
      "https://b.test/3.png",
    ]);
  });

  it("une source en erreur n'empêche pas les autres", async () => {
    const result = await suggestShelfArt(
      { shelfName: "Nintendo Switch", shelfType: "games" },
      [
        moduleWith("panne", async () => {
          throw new Error("hors ligne");
        }),
        moduleWith("b", async () => [art("https://b.test/1.png", "b")]),
      ],
    );
    expect(result.suggestions.map((s) => s.provider)).toEqual(["b"]);
    expect(result.incomplete).toBe(true);
  });

  it("signale un délai dépassé sans perdre les logos déjà disponibles", async () => {
    vi.useFakeTimers();
    try {
      const logo = art("https://b.test/1.png", "b");
      const response = suggestShelfArt(
        { shelfName: "Nintendo Switch", shelfType: "games" },
        [
          moduleWith("b", async () => [logo]),
          moduleWith("lente", () => new Promise(() => {})),
        ],
      );

      await vi.advanceTimersByTimeAsync(15_000);

      await expect(response).resolves.toEqual({
        suggestions: [logo],
        incomplete: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("interroge une source générique même sans plateforme reconnue", async () => {
    const asked: string[] = [];
    const result = await suggestShelfArt(
      { shelfName: "Pokémon", shelfType: "tcg" },
      [
        moduleWith("other-source", async ({ shelfName, platformKey }) => {
          asked.push(`${shelfName}:${platformKey}`);
          return [art("https://provider.test/pokemon.png", "other-source")];
        }),
      ],
    );
    expect(asked).toEqual(["Pokémon:null"]);
    expect(result.incomplete).toBeUndefined();
    expect(result.suggestions.map((suggestion) => suggestion.url)).toEqual([
      "https://provider.test/pokemon.png",
    ]);
  });
});
