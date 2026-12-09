import { describe, it, expect, vi, beforeEach } from "vitest";

import type { MetadataResult } from "@/types/metadataProvider";

// Keep the module light + deterministic: stub the provider fan-out and the
// storage/db layers that metadata.ts imports at module load.
const h = vi.hoisted(() => {
  let calls = 0;
  const fetchMetadataByType = vi.fn(
    async (name: string): Promise<MetadataResult | null> =>
      name.startsWith("MISS")
        ? null
        : ({ title: `${name} #${++calls}` } as MetadataResult),
  );
  return { fetchMetadataByType };
});
const fetchMetadataByType = h.fetchMetadataByType;

vi.mock("@/core/enrich/fetch", () => ({
  fetchMetadataByType: h.fetchMetadataByType,
}));
vi.mock("@/core/enrich/storage", () => ({
  formatMetadataFromStorage: vi.fn(),
  getCachedMetadata: vi.fn(),
  storeMetadata: vi.fn(),
  formatMetadataForStorage: vi.fn(),
  downloadRemoteImage: vi.fn(),
  readAttachmentImageMetrics: vi.fn(),
}));
vi.mock("@/core/enrich/database", () => ({
  confrontWithDatabase: vi.fn(),
  getDatabaseSuggestions: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

import { getMetadata } from "@/core/enrich";

beforeEach(() => {
  fetchMetadataByType.mockClear();
});

describe("getMetadata — short-lived lookup cache", () => {
  it("coalesces identical lookups into a single provider fetch", async () => {
    const a = await getMetadata("Sith Game A", "games", "111", "xbox");
    const b = await getMetadata("Sith Game A", "games", "111", "xbox");

    expect(fetchMetadataByType).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b); // same chosen result reused everywhere
  });

  it("dedupes concurrent in-flight lookups", async () => {
    const [a, b] = await Promise.all([
      getMetadata("Sith Game B", "games", "222", "xbox"),
      getMetadata("Sith Game B", "games", "222", "xbox"),
    ]);

    expect(fetchMetadataByType).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it("bypasses the cache for explicit refreshes", async () => {
    await getMetadata("Sith Game C", "games", "333", "xbox");
    await getMetadata("Sith Game C", "games", "333", "xbox", {
      bypassCache: true,
    });

    expect(fetchMetadataByType).toHaveBeenCalledTimes(2);
  });

  it("passes the fetch options through and consumes bypassCache locally", async () => {
    const options = {
      existingExternalIds: { atariage: "42" },
      existingProviderRecordUrls: { atariage: "https://example.test/record" },
      confirmDiscoveredBarcode: vi.fn(async () => null),
      onApiPassComplete: vi.fn(async () => {}),
      signal: new AbortController().signal,
    };
    await getMetadata("Forwarded options", "games", null, "atari2600", {
      bypassCache: true,
      ...options,
    });

    expect(fetchMetadataByType).toHaveBeenCalledWith(
      "Forwarded options",
      "games",
      null,
      "atari2600",
      options,
    );
  });

  it.each(["isBackground", "lightRefresh"] as const)(
    "keeps %s lookups apart from standard previews",
    async (mode) => {
      const name = `Cache mode ${mode}`;
      const [special, standard, sameMode] = await Promise.all([
        getMetadata(name, "games", null, "xbox", { [mode]: true }),
        getMetadata(name, "games", null, "xbox"),
        getMetadata(name, "games", null, "xbox", { [mode]: true }),
      ]);

      expect(special).not.toEqual(standard);
      expect(sameMode).toEqual(special);
      expect(fetchMetadataByType).toHaveBeenCalledTimes(2);
    },
  );

  it("keys on type/name/barcode/platform", async () => {
    await getMetadata("Sith Game D", "games", "444", "xbox");
    await getMetadata("Sith Game D", "games", "444", "ps2");

    expect(fetchMetadataByType).toHaveBeenCalledTimes(2);
  });

  it("does not cache empty results (retries transient misses)", async () => {
    const first = await getMetadata("MISS Game E", "games", "555", "xbox");
    const second = await getMetadata("MISS Game E", "games", "555", "xbox");

    expect(first).toBeNull();
    expect(second).toBeNull();
    expect(fetchMetadataByType).toHaveBeenCalledTimes(2);
  });

  it("an expired lookup that misses cannot evict its successful replacement", async () => {
    const first = Promise.withResolvers<MetadataResult | null>();
    const current = { title: "Current cached result" };
    fetchMetadataByType
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(current);

    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      const old = getMetadata("Shelf cache race", "movies");
      clock.mockReturnValue(now + 5 * 60_000 + 1);
      expect(await getMetadata("Shelf cache race", "movies")).toBe(current);
      first.resolve(null);
      expect(await old).toBeNull();

      expect(await getMetadata("Shelf cache race", "movies")).toBe(current);
      expect(fetchMetadataByType).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it("keeps two prints sharing a name and no barcode apart", async () => {
    // Set 3 prints five different Dalmatian Puppies under one name. Without the
    // print key in the cache key they collapse onto one entry, and the second
    // card silently inherits the fiche of the first.
    const first = await getMetadata("Chiot dalmatien", "tcg", null, null, {
      printKey: "lorcana:3-4a",
    });
    const second = await getMetadata("Chiot dalmatien", "tcg", null, null, {
      printKey: "lorcana:3-4b",
    });

    expect(fetchMetadataByType).toHaveBeenCalledTimes(2);
    expect(first).not.toEqual(second);
  });

  it("still coalesces two lookups of the very same print", async () => {
    const first = await getMetadata("Elsa", "tcg", null, null, {
      printKey: "lorcana:1-42",
    });
    const second = await getMetadata("Elsa", "tcg", null, null, {
      printKey: "lorcana:1-42",
    });

    expect(fetchMetadataByType).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
  });

  it("hands the print key to the provider fan-out", async () => {
    await getMetadata("La Reine", "tcg", null, null, {
      printKey: "lorcana:9-1",
    });

    expect(fetchMetadataByType).toHaveBeenCalledWith(
      "La Reine",
      "tcg",
      null,
      undefined,
      expect.objectContaining({ printKey: "lorcana:9-1" }),
    );
  });

  it("does not put abort-signaled lookups in the shared cache", async () => {
    await getMetadata("Sith Game F", "games", "666", "xbox", {
      signal: new AbortController().signal,
    });
    await getMetadata("Sith Game F", "games", "666", "xbox");

    expect(fetchMetadataByType).toHaveBeenCalledTimes(2);
  });
});
