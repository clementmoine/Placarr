import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  shelfArtFileKey,
  shelfArtFilePath,
} from "@/core/catalog/shelfArtFiles";

import { localLogoCatalogue, shelfArtMappingProbe } from "./shelfArtCatalogue";

const entry = (name: string, aliases: string[] = []) => ({
  name,
  aliases,
  art: {
    kind: "logo" as const,
    url: `https://cdn.example/${encodeURIComponent(name)}.png`,
    tags: [],
    provider: "demo",
    providerLabel: "Demo",
    sourceUrl: "https://example.test/",
  },
});

describe("localLogoCatalogue", () => {
  let directory: string;
  const catalogue = localLogoCatalogue("demo", async () => []);

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "placarr-logos-"));
    vi.stubEnv("PLACARR_DATA_DIR", directory);
    mkdirSync(path.join(directory, "demo"));
    writeFileSync(
      path.join(directory, "demo", "shelf-art.json"),
      JSON.stringify([
        entry("Pokémon", ["Pocket Monsters"]),
        ...Array.from({ length: 30 }, (_, i) => entry(`Logo ${i}`)),
      ]),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  const store = (url: string) => {
    for (const kind of ["previews", "originals"] as const) {
      const file = shelfArtFilePath(shelfArtFileKey(url), kind)!;
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, "image");
    }
  };

  it("l'aperçu cherche par nom et alias, et borne la page", async () => {
    const list = catalogue.catalog.preview!.list;
    const found = await list({ query: "pocket", filter: "", page: 1 });
    expect(found.entries.map(({ title }) => title)).toEqual(["Pokémon"]);
    const last = await list({ query: "", filter: "", page: 99 });
    expect(last).toMatchObject({ page: 2, pages: 2, total: 31 });
    expect(last.entries).toHaveLength(7);
  });

  it("montre la copie locale dès qu'elle existe", async () => {
    const image = async () =>
      (
        await catalogue.catalog.preview!.list({
          query: "pokemon",
          filter: "",
          page: 1,
        })
      ).entries[0]!.imageUrl;
    expect(await image()).toMatch(/^https:\/\/cdn\.example\//);
    store(entry("Pokémon").art.url);
    expect(await image()).toMatch(/^\/api\/admin\/shelf-art\/preview\?id=/);
  });

  it("ne suggère qu'un logo téléchargé, au nom exact", async () => {
    const suggest = (shelfName: string) =>
      catalogue.suggestShelfArt({ shelfName });
    expect(await suggest("Pokémon")).toEqual([]);
    store(entry("Pokémon").art.url);
    expect(await suggest("pokemon")).toHaveLength(1);
    expect(await suggest("Poké")).toEqual([]);
  });

  it("distingue rien à chercher d'une source qui ne répond plus", async () => {
    const refresh = (found: null | []) =>
      localLogoCatalogue("demo", async () => found).catalog.refresh();
    await expect(refresh(null)).resolves.toBeUndefined();
    await expect(refresh([])).rejects.toThrow("aucun logo trouvé");
    expect(catalogue.listShelfArtCatalogue()).toHaveLength(31);
  });

  it("la sonde de mapping lit le corpus déclaré", async () => {
    const probe = shelfArtMappingProbe(catalogue, {
      name: "Pokémon",
      type: "games",
    });
    expect(await probe.runMappingProbe()).toMatchObject({
      example: "Pokémon",
      statusHint: "ok",
    });
  });
});
