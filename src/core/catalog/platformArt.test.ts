import { describe, expect, it } from "vitest";

import type {
  PlatformArtSuggestion,
  ProviderModule,
} from "@/types/providerModule";

import { suggestShelfPlatformArt } from "./platformArt";

const art = (url: string, provider = "a"): PlatformArtSuggestion => ({
  url,
  kind: "logo",
  tags: [],
  provider,
  providerLabel: provider.toUpperCase(),
  sourceUrl: `https://example.test/${provider}`,
});

function moduleWith(
  id: string,
  suggest?: ProviderModule["suggestPlatformArt"],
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
    ...(suggest ? { suggestPlatformArt: suggest } : {}),
  };
}

describe("suggestShelfPlatformArt", () => {
  it("demande la plateforme de l'étagère à chaque source qui sait", async () => {
    const asked: string[] = [];
    const result = await suggestShelfPlatformArt(
      { shelfName: "PlayStation 4", shelfType: "games" },
      [
        moduleWith("a", async ({ platformKey }) => {
          asked.push(platformKey);
          return [art("https://a.test/1.png"), art("https://a.test/2.png")];
        }),
        moduleWith("b", async () => [
          art("https://a.test/1.png", "b"),
          art("https://b.test/3.png", "b"),
        ]),
        moduleWith("muet"),
      ],
    );
    expect(asked).toEqual(["ps4"]);
    expect(result.platformKey).toBe("ps4");
    expect(result.suggestions.map((s) => s.url)).toEqual([
      "https://a.test/1.png",
      "https://a.test/2.png",
      "https://b.test/3.png",
    ]);
  });

  it("une source en erreur n'empêche pas les autres", async () => {
    const result = await suggestShelfPlatformArt(
      { shelfName: "Nintendo Switch", shelfType: "games" },
      [
        moduleWith("panne", async () => {
          throw new Error("hors ligne");
        }),
        moduleWith("b", async () => [art("https://b.test/1.png", "b")]),
      ],
    );
    expect(result.suggestions.map((s) => s.provider)).toEqual(["b"]);
  });

  it("rien pour une étagère qui ne range pas une plateforme", async () => {
    let called = false;
    const modules = [
      moduleWith("a", async () => {
        called = true;
        return [art("https://a.test/1.png")];
      }),
    ];
    expect(
      await suggestShelfPlatformArt(
        { shelfName: "DVD", shelfType: "movies" },
        modules,
      ),
    ).toEqual({ platformKey: null, suggestions: [] });
    expect(
      await suggestShelfPlatformArt(
        { shelfName: "Mes jeux", shelfType: "games" },
        modules,
      ),
    ).toEqual({ platformKey: null, suggestions: [] });
    expect(called).toBe(false);
  });
});
