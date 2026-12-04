import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  MetadataAdapterContext,
  MetadataProviderAdapter,
} from "@/types/providerModule";

const h = vi.hoisted(() => ({
  adapters: new Map<string, MetadataProviderAdapter>(),
}));

vi.mock("@/core/catalog/bootstrap", () => ({
  metadataProviderResolverMap: h.adapters,
}));
vi.mock("@/core/catalog/catalog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  bookIsbnBootstrapProviderIds: () => ["shopA", "shopB", "shopC"],
}));

import { bootstrapBookProvidersWithDiscoveredIsbn } from "./metadataFetchGating";

function slowShop(id: string, log: string[], delayMs: number) {
  const seen: MetadataAdapterContext[] = [];
  const adapter: MetadataProviderAdapter = {
    id,
    resolve: async (ctx) => {
      seen.push(ctx);
      log.push(`+${id}`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      log.push(`-${id}`);
      return id === "shopB" ? { title: "Naruto 37" } : null;
    },
  };
  return { adapter, seen };
}

describe("bootstrapBookProvidersWithDiscoveredIsbn", () => {
  beforeEach(() => h.adapters.clear());

  it("interroge les sources ensemble, avec le contexte et le signal du job", async () => {
    const log: string[] = [];
    const shops = ["shopA", "shopB", "shopC"].map((id) => {
      const shop = slowShop(id, log, 20);
      h.adapters.set(id, shop.adapter);
      return shop;
    });
    const controller = new AbortController();
    const byProvider = new Map();

    await bootstrapBookProvidersWithDiscoveredIsbn(
      "books",
      "Naruto 37",
      [{ title: "Naruto 37", barcode: "9782871290001" }],
      byProvider,
      {
        type: "books",
        name: "Naruto 37",
        isBackground: true,
        signal: controller.signal,
        shelfName: "Mangas",
      },
    );

    // Les trois démarrent avant que la première ne finisse.
    expect(log.slice(0, 3).sort()).toEqual(["+shopA", "+shopB", "+shopC"]);
    for (const { seen } of shops) {
      expect(seen[0]?.barcode).toBe("9782871290001");
      expect(seen[0]?.shelfName).toBe("Mangas");
      expect(seen[0]?.signal).toBeDefined();
    }
    expect(byProvider.get("shopB")).toEqual({ title: "Naruto 37" });
    expect(byProvider.has("shopA")).toBe(false);
  });

  it("ne fait rien sans ISBN découvert ni hors des livres", async () => {
    const log: string[] = [];
    h.adapters.set("shopA", slowShop("shopA", log, 1).adapter);
    const context = { type: "books" as const, name: "x" };
    await bootstrapBookProvidersWithDiscoveredIsbn(
      "books",
      "x",
      [{ title: "x" }],
      new Map(),
      context,
    );
    await bootstrapBookProvidersWithDiscoveredIsbn(
      "games",
      "x",
      [{ title: "x", barcode: "9782871290001" }],
      new Map(),
      { ...context, type: "games" },
    );
    expect(log).toEqual([]);
  });

  it("ne relance pas les boutiques avec l'ISBN d'une édition dans une autre langue", async () => {
    const log: string[] = [];
    h.adapters.set("shopA", slowShop("shopA", log, 1).adapter);
    const context = { type: "books" as const, name: "Naruto 37" };
    await bootstrapBookProvidersWithDiscoveredIsbn(
      "books",
      "Naruto 37",
      [
        {
          title: "Naruto 37",
          facts: [
            { kind: "identifier", label: "ISBN-13", value: "9783646703771" },
            { kind: "language", label: "Langue", value: "DE" },
          ],
        },
      ],
      new Map(),
      context,
    );
    expect(log).toEqual([]);

    await bootstrapBookProvidersWithDiscoveredIsbn(
      "books",
      "Naruto 37",
      [
        {
          title: "Naruto 37",
          facts: [
            { kind: "identifier", label: "ISBN-13", value: "9782871290001" },
            { kind: "language", label: "Langue", value: "FR" },
          ],
        },
      ],
      new Map(),
      context,
    );
    expect(log).toEqual(["+shopA", "-shopA"]);
  });
});
