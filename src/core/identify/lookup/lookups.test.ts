import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/catalog/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/catalog/catalog")>()),
  scrapeCatalogRetailerLookupEntries: () => [],
}));

import { readFileSync } from "node:fs";
import path from "node:path";

import { barcodeLookupSlotDefaults } from "@/core/catalog/barcodePrices";

import { mapBarcodeLookups } from "./lookups";
import { providerListingSlotKeys } from "./payload";

describe("mapBarcodeLookups", () => {
  it("recopie les slots déclarés par un provider (réponse d'OGDB, de Redump…)", () => {
    const hit = { title: "Mario Kart DS", platformKey: "ds" };
    const { payload } = mapBarcodeLookups(
      "games",
      { ogdb: hit, redump: null, inconnu: { title: "x" } },
      null,
    );
    expect(payload.ogdb).toEqual(hit);
    expect(payload.redump).toBeNull();
    expect((payload as unknown as Record<string, unknown>).inconnu).toBe(
      undefined,
    );
  });

  it("une source qui n'a pas encore répondu laisse son slot vide", () => {
    const { payload } = mapBarcodeLookups(
      "games",
      { sd: { igdb_metadata: { name: "Mario Kart DS" } } },
      null,
    );
    expect(payload.sd?.igdb_metadata?.name).toBe("Mario Kart DS");
    expect(payload.pc).toBeNull();
    expect(payload.ebay).toEqual([]);
  });

  it("ne recopie pas brut un slot que le mapping du type lit déjà", () => {
    const { payload } = mapBarcodeLookups("games", { pc: "pas un hit" }, null);
    expect(payload.pc).toBeNull();
  });

  it("un slot d'annonces déclaré par un provider ne garde que des annonces nommées, quel que soit le type", () => {
    const listings = [{ name: "Mario Kart DS" }, { name: " " }, { prix: 3 }];
    for (const type of ["games", "books", "musics", "movies", null]) {
      const { payload } = mapBarcodeLookups(
        type,
        { ebay: listings, freakxy: "pas une liste" },
        null,
      );
      expect(payload.ebay, String(type)).toEqual([{ name: "Mario Kart DS" }]);
      expect(payload.freakxy, String(type)).toEqual([]);
    }
  });

  it("le mapping et le signal de type ne nomment aucun slot d'annonces de provider", () => {
    const defaults = barcodeLookupSlotDefaults() as unknown as Record<
      string,
      () => unknown
    >;
    const owned = providerListingSlotKeys(defaults);
    expect(owned.length).toBeGreaterThan(0);
    for (const file of ["lookup/lookups.ts", "boardGameSignal.ts"]) {
      const source = readFileSync(
        path.join(process.cwd(), "src/core/identify", file),
        "utf8",
      );
      for (const key of owned) {
        expect(source, `${file} nomme ${key}`).not.toMatch(
          new RegExp(`\\.${key}\\b`),
        );
      }
    }
  });
});
