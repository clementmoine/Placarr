import { expect, it, vi } from "vitest";

import type { MetadataResult } from "@/types/metadataProvider";
import type {
  MetadataAdapterContext,
  MetadataProviderAdapter,
} from "@/types/providerModule";
import type { ProviderInfo } from "@/types/providerRegistry";

import { createProviderLookupMemory } from "./providerLookupMemory";
import { resolveProviderDiscoveries } from "./resolveProviderDiscoveries";

const title = "Professeur Layton et la Boîte de Pandore";
const alias = "Professor Layton and the Diabolical Box";

function provider(id: string): ProviderInfo {
  return {
    id,
    label: id,
    canonical: true,
    types: ["games"],
    auth: { kind: "none" },
    capabilities: ["identify"],
  };
}

it("reuses exact attempts including misses, while a new barcode can run", async () => {
  const calls = vi.fn(async (_ctx: MetadataAdapterContext) => null);
  const registry = new Map([["source", { id: "source", resolve: calls }]]);
  const memory = createProviderLookupMemory(["source"], registry);
  const adapter = memory.adapters.get("source")!;
  const ctx = { name: title };
  await Promise.all([adapter.resolve(ctx), adapter.resolve(ctx)]);
  await adapter.resolve(ctx);
  await adapter.resolve({ ...ctx, barcode: "1234567890128" });
  expect(calls).toHaveBeenCalledTimes(2);
});

it("chains identifiers and titles between providers and stops when the discoveries are exhausted", async () => {
  const primary = provider("primary");
  const middle = provider("middle");
  const last = provider("last");
  const wrong = provider("wrong");
  const base = { name: title, platform: "ds", lookupQueries: [title] };
  const registry = new Map<string, MetadataProviderAdapter>();
  const middleResolve = vi.fn(async (ctx: MetadataAdapterContext) => {
    return ctx.externalIds?.productCode === "NTR-123"
      ? {
          title: alias,
          platformKey: "ds",
          externalIds: { productCode: "NTR-123", catalogueKey: "42" },
        }
      : null;
  });
  const lastResolve = vi.fn(async (ctx: MetadataAdapterContext) => {
    return ctx.externalIds?.catalogueKey === "42" &&
      ctx.lookupQueries?.includes(alias)
      ? {
          title: alias,
          platformKey: "ds",
          description: "Found in the same job.",
        }
      : null;
  });
  const wrongResolve = vi.fn(async (ctx: MetadataAdapterContext) =>
    ctx.externalIds?.productCode
      ? { title, platformKey: "ps5", aliases: ["Unrelated leaked alias"] }
      : null,
  );
  for (const [info, resolve] of [
    [middle, middleResolve],
    [last, lastResolve],
    [wrong, wrongResolve],
  ] as const) {
    registry.set(info.id, { id: info.id, resolve });
  }
  const memory = createProviderLookupMemory(
    [middle.id, last.id, wrong.id],
    registry,
  );
  const byProvider = new Map<string, MetadataResult | null>([
    [
      primary.id,
      { title, platformKey: "ds", externalIds: { productCode: "NTR-123" } },
    ],
  ]);
  for (const adapter of memory.adapters.values()) {
    byProvider.set(adapter.id, await adapter.resolve(base));
  }
  const onRound = vi.fn().mockResolvedValue(undefined);
  await resolveProviderDiscoveries({
    base,
    type: "games",
    providers: [primary, middle, last, wrong],
    eligibleProviderIds: new Set(memory.adapters.keys()),
    byProvider,
    memory,
    names: [title],
    newlyConfirmedBarcode: false,
    lookupQueriesForName: (name) => [name],
    concurrency: 3,
    onRound,
  });

  expect(byProvider.get(last.id)?.description).toBe("Found in the same job.");
  expect(byProvider.get(wrong.id)).toBeNull();
  expect(
    lastResolve.mock.calls.flatMap(([ctx]) => ctx.lookupQueries),
  ).not.toContain("Unrelated leaked alias");
  expect(middleResolve).toHaveBeenCalledTimes(2);
  expect(lastResolve).toHaveBeenCalledTimes(3);
  expect(onRound).toHaveBeenCalledTimes(2);
});
