import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ findUnique: vi.fn(), updateMany: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { item: db } }));
vi.mock("@/core/catalog/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/catalog/catalog")>()),
  getProviderModule: (id: string) => ({
    info: {
      "boutique-fr": { defaultLanguage: "fr", capabilities: ["price"] },
      "base-fr": { defaultLanguage: "fr", capabilities: ["identify"] },
    }[id] ?? { defaultLanguage: "en", capabilities: ["price"] },
  }),
}));

import type { BarcodeResolveResult } from "@/core/identify/resolver";
import type { MetadataObservation } from "@/types/metadataObservation";

import {
  decideItemBarcode,
  fillItemBarcodeFromCandidates,
} from "./barcodeFill";

function seenBy(providerId: string, region = "unknown"): MetadataObservation {
  return {
    kind: "title",
    role: "listing_title",
    value: "x",
    language: region,
    provenance: {
      providerId,
      sourceDocumentRole: "listing",
      evidenceSignals: ["barcode_match"],
    },
    usage: {},
  } as unknown as MetadataObservation;
}

function resolved(
  name: string,
  platformKey: string | null,
  observations: MetadataObservation[] = [
    seenBy("boutique-fr"),
    seenBy("base-mondiale"),
  ],
): BarcodeResolveResult {
  return {
    provider: "a",
    rawNames: [name],
    cleanName: name,
    displayName: name,
    edition: null,
    suggestions: [],
    shelfType: "games",
    platformKey,
    observations,
    matches: [
      {
        name,
        suggestions: [],
        coverUrl: null,
        confidence: 0.8,
        platformKey,
        evidence: {
          providers: ["A", "B"],
          canonicalProviders: [],
          trustedRetailerProviders: [],
          rawCount: 2,
          canonicalCount: 0,
          trustedRetailerCount: 0,
          marketplaceCount: 0,
          hasCover: false,
          confidence: 0.8,
          reasons: [],
        },
      },
    ],
  };
}

const ds = { shelfType: "games", shelfName: "Nintendo DS" };

describe("decideItemBarcode", () => {
  it("pose le seul code confirmé et vendu dans la région", async () => {
    const decision = await decideItemBarcode(
      {
        ...ds,
        names: ["Hôtel Giant DS"],
        candidates: ["3760137145179", "0612561900295"],
      },
      async (code) =>
        code === "3760137145179"
          ? resolved("Hotel Giant DS", "ds")
          : resolved("Hotel Giant DS", "ds", [
              seenBy("ebay-us"),
              seenBy("base-mondiale"),
            ]),
    );
    expect(decision.barcode).toBe("3760137145179");
    expect(decision.confirmed).toHaveLength(2);
  });

  it("ne pose pas l'édition d'une autre région (My Sims américain)", async () => {
    const decision = await decideItemBarcode(
      { ...ds, names: ["My Sims"], candidates: ["014633153354"] },
      async () =>
        resolved("MySims", "ds", [seenBy("ebay-us"), seenBy("base-fr", "fr")]),
    );
    expect(decision.barcode).toBeNull();
    expect(decision.reason).toBe("aucune édition attestée pour la région");
  });

  it("une base mondiale en français n'atteste pas l'édition de la boîte", async () => {
    const decision = await decideItemBarcode(
      { ...ds, names: ["Mario Kart DS"], candidates: ["0045496462321"] },
      async () =>
        resolved("Mario Kart DS", "ds", [
          seenBy("base-fr", "fr"),
          seenBy("base-mondiale", "eu"),
        ]),
    );
    expect(decision.barcode).toBeNull();
  });

  it("refuse un code dont l'identification ne dit pas la plateforme", async () => {
    const decision = await decideItemBarcode(
      {
        ...ds,
        names: ["Alexandra Ledermann 2"],
        candidates: ["3307212810814"],
      },
      async () => resolved("Alexandra Ledermann 2", null),
    );
    expect(decision.barcode).toBeNull();
  });

  it("refuse un code qui identifie un autre jeu", async () => {
    const decision = await decideItemBarcode(
      { ...ds, names: ["Hôtel Giant DS"], candidates: ["3760137145117"] },
      async () => resolved("Hotel Giant 2", "ds"),
    );
    expect(decision.barcode).toBeNull();
  });

  it("refuse un code vu par une seule source", async () => {
    const one = resolved("Hotel Giant DS", "ds", [seenBy("boutique-fr")]);
    const decision = await decideItemBarcode(
      { ...ds, names: ["Hôtel Giant DS"], candidates: ["3760137145179"] },
      async () => one,
    );
    expect(decision.barcode).toBeNull();
  });

  it("ne pose rien quand deux éditions de la région restent possibles", async () => {
    const decision = await decideItemBarcode(
      {
        ...ds,
        names: ["Hôtel Giant DS"],
        candidates: ["3760137145179", "5016488116893"],
      },
      async () => resolved("Hotel Giant DS", "ds"),
    );
    expect(decision.barcode).toBeNull();
    expect(decision.reason).toBe("plusieurs éditions de la région");
  });

  it("écarte un chiffre de contrôle faux et compte 0045… = 045…", async () => {
    const calls: Array<{ platformHint?: string | null }> = [];
    const decision = await decideItemBarcode(
      {
        ...ds,
        names: ["Elite Beat Agents"],
        candidates: ["0045496464585", "045496464585", "3760137145170"],
      },
      async (_code, _type, opts) => {
        calls.push(opts);
        return resolved("Elite Beat Agents", "ds");
      },
    );
    // Un seul appel, et sans indice de plateforme.
    expect(calls).toEqual([{}]);
    expect(decision.barcode).toBe("0045496464585");
  });
});

it("confirms a newly discovered barcode but cannot write over a superseding job", async () => {
  const title = "Hôtel Giant DS";
  const code = "3760137145179";
  db.findUnique.mockResolvedValue({
    id: "item",
    name: title,
    barcode: null,
    metadataRefreshGeneration: 7,
    shelf: { type: "games", name: "Nintendo DS" },
    metadata: null,
  });
  // The generation changes after identification and before the write.
  db.updateMany.mockResolvedValue({ count: 0 });

  const resolve = vi.fn(async () => resolved(title, "ds"));
  const value = await fillItemBarcodeFromCandidates("item", resolve, {
    metadata: {
      title,
      facts: [{ kind: "barcode-candidate", label: "EAN", value: code }],
    },
    generation: 7,
    signal: new AbortController().signal,
  });

  expect(resolve).toHaveBeenCalledWith(code, "games", {});
  expect(db.updateMany).toHaveBeenCalledWith({
    where: {
      id: "item",
      metadataRefreshGeneration: 7,
      OR: [{ barcode: null }, { barcode: "" }],
    },
    data: { barcode: code },
  });
  expect(value).toBeNull();
});
