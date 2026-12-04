import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { iidbPlatformsForKey } from "./fetch";
import { iidbModule, iidbPlatformArtSuggestions } from "./index";
import { parseIidbPlatformAssets, parseIidbPlatforms } from "./parse";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");
const platforms = parseIidbPlatforms(JSON.parse(fixture("platforms.json")));

describe("iidbPlatformsForKey", () => {
  it("rattache une plateforme par son nom exact", () => {
    expect(iidbPlatformsForKey(platforms, "switch").map((p) => p.id)).toEqual([
      199,
    ]);
    expect(iidbPlatformsForKey(platforms, "ps1").map((p) => p.name)).toEqual([
      "PlayStation",
    ]);
    expect(iidbPlatformsForKey(platforms, "snes").map((p) => p.id)).toEqual([
      160,
    ]);
  });

  it("ne prend pas une plateforme qui ne fait que contenir le nom", () => {
    const names = iidbPlatformsForKey(platforms, "pc").map((p) => p.name);
    expect(names).toContain("PC");
    expect(names).not.toContain("PC-98");
    expect(names).not.toContain("NEC PC Engine");
    expect(iidbPlatformsForKey(platforms, "gb").map((p) => p.name)).toEqual([
      "Game Boy",
    ]);
  });

  it("met la plus fournie d'abord quand deux noms désignent la console", () => {
    expect(
      iidbPlatformsForKey(platforms, "megadrive").map((p) => p.name),
    ).toEqual(["Sega Mega Drive", "Sega Genesis"]);
  });

  it("ne rattache rien à une clé inconnue", () => {
    expect(iidbPlatformsForKey(platforms, "inconnue")).toEqual([]);
  });
});

describe("iidbPlatformArtSuggestions", () => {
  const assets = [
    ...parseIidbPlatformAssets(fixture("platform-icons-switch.html"), 199),
    ...parseIidbPlatformAssets(fixture("platform-logos-switch.html"), 199),
  ];

  it("propose les logos avant les icônes, avec leur provenance", () => {
    const suggestions = iidbPlatformArtSuggestions(assets);
    expect(suggestions).toHaveLength(22);
    expect(suggestions.slice(0, 6).every((s) => s.kind === "logo")).toBe(true);
    expect(suggestions.slice(6).every((s) => s.kind === "icon")).toBe(true);
    expect(suggestions[0]).toMatchObject({
      provider: "iidb",
      providerLabel: "iiDB",
      sourceUrl: "https://iidb.iisu.network/platforms/199/logos",
    });
    expect(suggestions[0]?.url).toMatch(
      /^https:\/\/assets\.iisu\.network\/platforms\//,
    );
    expect(suggestions[0]?.author).toBeTruthy();
  });

  it("déclare le hook et l'hôte d'images", () => {
    expect(typeof iidbModule.suggestPlatformArt).toBe("function");
    expect(iidbModule.info.coverUrlHost).toBe("assets.iisu.network");
  });
});
