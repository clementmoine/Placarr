import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  iidbPlatformAssetPageUrl,
  parseIidbPlatformAssets,
  parseIidbPlatforms,
} from "./parse";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("parseIidbPlatforms", () => {
  it("lit l'API des plateformes", () => {
    const platforms = parseIidbPlatforms(JSON.parse(fixture("platforms.json")));
    expect(platforms.length).toBeGreaterThan(250);
    expect(platforms.find((p) => p.id === 199)).toEqual({
      id: 199,
      name: "Nintendo Switch",
      consoleKey: "switch",
      gameCount: 4028,
      assetCount: 432,
    });
  });

  it("ignore ce qui n'est pas une plateforme", () => {
    expect(parseIidbPlatforms(null)).toEqual([]);
    expect(
      parseIidbPlatforms([
        { id: 1 },
        { name: "X" },
        { id: 2, name: "Y", deleted_at: "2026" },
      ]),
    ).toEqual([]);
  });
});

describe("parseIidbPlatformAssets", () => {
  it("lit les logos d'une plateforme dans la page rendue", () => {
    const logos = parseIidbPlatformAssets(
      fixture("platform-logos-switch.html"),
      199,
    );
    expect(logos).toHaveLength(6);
    expect(logos.every((logo) => logo.kind === "platform_logo")).toBe(true);
    const redrawn = logos.find((logo) => logo.id === 15539);
    expect(redrawn).toMatchObject({
      rawUrl:
        "https://assets.iisu.network/platforms/199/platform_logo_u3be1ULp.png",
      width: 1800,
      height: 378,
      tags: ["transparent"],
      author: "Noilaedi",
      sourceUrl:
        "https://forums.launchbox-app.com/files/file/3402-v2-platform-logos-professionally-redrawn-official-versions-new-bigbox-defaults/",
    });
    expect(redrawn?.previewUrl).toMatch(
      /^https:\/\/assets\.iisu\.network\/thumbnail\//,
    );
  });

  it("lit les icônes et leurs étiquettes de thème", () => {
    const icons = parseIidbPlatformAssets(
      fixture("platform-icons-switch.html"),
      199,
    );
    expect(icons).toHaveLength(16);
    expect(icons.every((icon) => icon.kind === "platform_icon")).toBe(true);
    expect(icons.find((icon) => icon.id === 58031)?.tags).toEqual([
      "dark_mode",
      "transparent",
    ]);
  });

  it("écarte les images d'une autre plateforme", () => {
    expect(
      parseIidbPlatformAssets(fixture("platform-logos-switch.html"), 53),
    ).toEqual([]);
  });

  it("donne la page publique de l'image", () => {
    expect(iidbPlatformAssetPageUrl(199, "platform_logo")).toBe(
      "https://iidb.iisu.network/platforms/199/logos",
    );
    expect(iidbPlatformAssetPageUrl(199, "platform_icon")).toBe(
      "https://iidb.iisu.network/platforms/199/icons",
    );
  });
});
