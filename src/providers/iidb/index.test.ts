import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { iidbPlatformsForKey } from "./fetch";
import { iidbModule, iidbPlatformArtSuggestions } from "./index";
import { iidbShelfArtCatalogue } from "./catalogue";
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
    expect(typeof iidbModule.suggestShelfArt).toBe("function");
    expect(iidbModule.info.coverUrlHost).toBe("assets.iisu.network");
  });
});

describe("iiDB catalogue preview", () => {
  it("filters and returns stored platform logos", async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "placarr-iidb-preview-"));
    const originalDataDir = process.env.PLACARR_DATA_DIR;
    try {
      process.env.PLACARR_DATA_DIR = dataDir;
      const packDir = path.join(dataDir, "iidb");
      mkdirSync(packDir, { recursive: true });
      writeFileSync(
        path.join(packDir, "shelf-art.json"),
        JSON.stringify([
          {
            platform: {
              id: 199,
              name: "Nintendo Switch",
              consoleKey: "switch",
              gameCount: 100,
              assetCount: 2,
            },
            assets: [
              {
                id: 1,
                kind: "platform_logo",
                platformId: 199,
                rawUrl: "https://assets.iisu.network/logo.png",
                previewUrl: "https://assets.iisu.network/logo-preview.png",
                width: 400,
                height: 100,
                tags: ["console"],
                author: "Artist",
                credits: null,
                sourceUrl: null,
                createdAt: null,
                likeCount: 0,
              },
              {
                id: 2,
                kind: "platform_icon",
                platformId: 199,
                rawUrl: "https://assets.iisu.network/icon.png",
                previewUrl: null,
                width: 100,
                height: 100,
                tags: [],
                author: null,
                credits: null,
                sourceUrl: null,
                createdAt: null,
                likeCount: 0,
              },
            ],
          },
        ]),
      );

      const preview = iidbShelfArtCatalogue.preview;
      expect(preview).toBeDefined();
      if (!preview) throw new Error("iiDB catalogue preview is missing");
      const page = await preview.list({
        query: "Switch",
        filter: "platform_logo",
        page: 1,
      });

      expect(page.total).toBe(1);
      expect(page.entries[0]).toMatchObject({
        id: "199:1",
        subtitle: "Nintendo Switch",
        imageUrl: "https://assets.iisu.network/logo-preview.png",
      });
      expect(page.filters).toEqual([
        { value: "platform_logo", label: "Platform logos", count: 1 },
        { value: "platform_icon", label: "Platform icons", count: 1 },
      ]);
    } finally {
      if (originalDataDir === undefined) delete process.env.PLACARR_DATA_DIR;
      else process.env.PLACARR_DATA_DIR = originalDataDir;
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
