import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AffinityRow } from "@/core/catalog/providerAffinity";
import type { PriceOfferInput } from "@/core/enrich/evidence";
import type {
  BarcodePriceRefreshContext,
  ProviderModule,
} from "@/types/providerModule";

const evidenceAwareRefresh = vi.fn();
const httpOnlyRefresh = vi.fn();

/**
 * Two price modules: one that honors `evidenceOnly` (declared in `info`) and a
 * legacy one that would still hit the network on an evidence miss.
 */
vi.mock("@/core/catalog/registry", () => ({
  PROVIDER_MODULES: [
    {
      info: {
        id: "evidence-aware",
        label: "Evidence Aware",
        types: ["hardware"],
        capabilities: ["price"],
        evidenceOnlyPriceRefresh: true,
      },
      refreshBarcodePriceOffers: (ctx: BarcodePriceRefreshContext) =>
        evidenceAwareRefresh(ctx),
    },
    {
      info: {
        id: "http-only",
        label: "HTTP Only",
        types: ["hardware"],
        capabilities: ["price"],
      },
      refreshBarcodePriceOffers: (ctx: BarcodePriceRefreshContext) =>
        httpOnlyRefresh(ctx),
    },
    {
      info: { id: "ja-only", types: ["tcg"], pricedPrintLanguages: ["ja"] },
      printGames: ["jeu"],
      catalog: { hubPacks: [{ id: "jeu", ownNumberingLocales: ["ja"] }] },
      refreshBarcodePriceOffers: async () => [
        { source: "ja-only", condition: "new", priceCents: 13 },
      ],
    },
    {
      info: { id: "any-language", types: ["tcg"] },
      refreshBarcodePriceOffers: async () => [
        { source: "any-language", condition: "new", priceCents: 500 },
      ],
    },
  ] as unknown as ProviderModule[],
}));

const listAffinities = vi.fn(
  async (_input: unknown): Promise<AffinityRow[]> => [],
);

vi.mock("@/core/catalog/providerAffinity", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/core/catalog/providerAffinity")>();
  return {
    ...actual,
    listAffinities: (input: unknown) => listAffinities(input),
  };
});

const { collectRefreshBarcodePriceOffers } =
  await import("@/core/catalog/barcodePrices");

function refreshCtx(
  overrides: Partial<BarcodePriceRefreshContext> = {},
): BarcodePriceRefreshContext {
  return {
    shelfType: "hardware",
    barcodes: ["711719801564"],
    cleanedBarcode: "711719801564",
    primaryName: "PlayStation 3 Slim Gris",
    fallbackNames: ["PlayStation 3 Slim Silver"],
    titles: ["PlayStation 3 Slim Gris"],
    acceptanceTitles: ["PlayStation 3 Slim Gris", "PlayStation 3 Slim Silver"],
    isPal: true,
    isClassics: false,
    ...overrides,
  } as BarcodePriceRefreshContext;
}

const offer: PriceOfferInput = {
  source: "Evidence Aware",
  condition: "used",
  priceCents: 8990,
} as PriceOfferInput;

describe("collectRefreshBarcodePriceOffers — evidenceOnly", () => {
  beforeEach(() => {
    evidenceAwareRefresh.mockReset();
    httpOnlyRefresh.mockReset();
    listAffinities.mockReset();
    listAffinities.mockResolvedValue([]);
    evidenceAwareRefresh.mockResolvedValue([offer]);
    httpOnlyRefresh.mockResolvedValue([]);
  });

  it("runs every price module on a normal refresh", async () => {
    await collectRefreshBarcodePriceOffers(refreshCtx());

    expect(evidenceAwareRefresh).toHaveBeenCalledTimes(1);
    expect(httpOnlyRefresh).toHaveBeenCalledTimes(1);
  });

  it("still runs every price module when affinities are fresh (no consensus gate)", async () => {
    listAffinities.mockResolvedValue([
      {
        providerId: "evidence-aware",
        successCount: 12,
        confidence: 0.9,
        lastAt: new Date(),
      },
    ]);

    await collectRefreshBarcodePriceOffers(refreshCtx());

    expect(evidenceAwareRefresh).toHaveBeenCalledTimes(1);
    expect(httpOnlyRefresh).toHaveBeenCalledTimes(1);
  });

  it("skips modules that do not honor evidenceOnly", async () => {
    const offers = await collectRefreshBarcodePriceOffers(
      refreshCtx({ evidenceOnly: true }),
    );

    expect(httpOnlyRefresh).not.toHaveBeenCalled();
    expect(evidenceAwareRefresh).toHaveBeenCalledWith(
      expect.objectContaining({ evidenceOnly: true }),
    );
    expect(offers).toEqual([offer]);
  });
});

describe("langue de l'exemplaire", () => {
  const sources = async (language: string | null) =>
    (
      await collectRefreshBarcodePriceOffers(
        refreshCtx({ shelfType: "tcg", printKey: "jeu:1-1", language }),
      )
    ).map((offer) => offer.source);

  it("ne demande un prix japonais qu'aux sources qui cotent le japonais", async () => {
    expect(await sources("ja")).toEqual(["ja-only"]);
    expect(await sources("fr")).not.toContain("ja-only");
    expect(await sources("fr")).toContain("any-language");
  });
});
