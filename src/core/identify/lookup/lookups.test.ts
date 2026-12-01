import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/catalog/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/catalog/catalog")>()),
  scrapeCatalogRetailerLookupEntries: () => [],
}));

import { mapBarcodeLookups } from "./lookups";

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
});
