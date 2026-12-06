import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  listLaunchBoxImageCatalogue,
  toProviderCatalogPreviewPage,
} from "@/providers/launchbox/catalogue";
import {
  __resetLaunchBoxIndexForTests,
  __setLaunchBoxIndexForTests,
  ensureLaunchBoxIndex,
} from "@/providers/launchbox/indexStore";
import type { LaunchBoxGameRecord } from "@/providers/launchbox/parse";

const games: LaunchBoxGameRecord[] = [
  {
    databaseId: 10,
    name: "Super Mario Odyssey",
    platform: "Nintendo Switch",
    alternateNames: [],
    images: [
      {
        databaseId: 10,
        fileName: "mario-odyssey-logo.png",
        type: "Clear Logo",
        region: "North America",
      },
      {
        databaseId: 10,
        fileName: "mario-odyssey-box.png",
        type: "Box - Front",
      },
    ],
  },
  {
    databaseId: 11,
    name: "Mario Kart 64",
    platform: "Nintendo 64",
    alternateNames: [
      { databaseId: 11, name: "Super Mario Kart 64", region: "World" },
    ],
    images: [
      {
        databaseId: 11,
        fileName: "mario-kart-64-logo.png",
        type: "Clear Logo",
      },
    ],
  },
  {
    databaseId: 12,
    name: "Sonic the Hedgehog",
    platform: "Sega Genesis",
    alternateNames: [],
    images: [
      {
        databaseId: 12,
        fileName: "sonic-gameplay.png",
        type: "Screenshot - Gameplay",
      },
    ],
  },
];

async function list(input: {
  query?: string;
  type?: string;
  page?: number;
  limit?: number;
}) {
  const db = await ensureLaunchBoxIndex();
  if (!db) throw new Error("LaunchBox test index unavailable");
  return listLaunchBoxImageCatalogue(db, input);
}

describe("LaunchBox image catalogue", () => {
  beforeEach(() => {
    __resetLaunchBoxIndexForTests();
    __setLaunchBoxIndexForTests(games);
  });

  afterEach(() => {
    __resetLaunchBoxIndexForTests();
  });

  it("filters by image type and searches game titles and alternate names", async () => {
    const result = await list({ query: "Super Mario", type: "Clear Logo" });

    expect(result.total).toBe(2);
    expect(result.entries.map((entry) => entry.databaseId)).toEqual([10, 11]);
    expect(result.entries.every((entry) => entry.type === "Clear Logo")).toBe(
      true,
    );
  });

  it("paginates without duplicating or skipping matching images", async () => {
    const first = await list({ type: "Clear Logo", page: 1, limit: 1 });
    const second = await list({ type: "Clear Logo", page: 2, limit: 1 });

    expect(first.total).toBe(2);
    expect(first.pages).toBe(2);
    expect(first.entries[0]?.fileName).toBe("mario-odyssey-logo.png");
    expect(second.entries[0]?.fileName).toBe("mario-kart-64-logo.png");
  });

  it("returns available image types and avoids broad results for unsearchable input", async () => {
    const result = await list({ query: "!!!" });

    expect(result.total).toBe(0);
    expect(result.types.map(({ type }) => type)).toEqual([
      "Box - Front",
      "Clear Logo",
      "Screenshot - Gameplay",
    ]);
  });

  it("maps LaunchBox images to the shared provider catalogue gallery contract", async () => {
    const result = await list({ type: "Clear Logo" });
    const page = toProviderCatalogPreviewPage(result);

    expect(page.entries[0]).toEqual({
      id: "10:mario-odyssey-logo.png:North America",
      title: "Super Mario Odyssey",
      subtitle: "Nintendo Switch",
      imageUrl: "https://images.launchbox-app.com/mario-odyssey-logo.png",
      details: ["Clear Logo", "North America"],
    });
    expect(page.filters).toContainEqual({
      value: "Clear Logo",
      label: "Clear Logo",
      count: 2,
    });
  });
});
