import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const prismaMock = vi.hoisted(() => ({
  item: { findUnique: vi.fn() },
  priceOffer: {
    findMany: vi.fn(),
    deleteMany: vi.fn(() => ({ __op: "delete" })),
    createMany: vi.fn((args: unknown) => ({ __op: "create", args })),
  },
  $transaction: vi.fn(async () => undefined),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/core/catalog/providerAffinity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/catalog/providerAffinity")>()),
  recordPriceAffinityFromOffers: vi.fn(async () => undefined),
}));

import { PROVIDER_MODULES } from "@/core/catalog/registry";
import type { ProviderModule } from "@/types/providerModule";
import { persistItemPrices } from "./resolver";

const disowns = vi.fn<NonNullable<ProviderModule["disownsStoredPriceOffer"]>>();
const witness = {
  info: { id: "temoin", label: "Témoin", types: ["tcg"], capabilities: [] },
  disownsStoredPriceOffer: disowns,
} as unknown as ProviderModule;

const stored = (id: string, source: string, priceCents: number) => ({
  id,
  source,
  condition: "new",
  priceCents,
  currency: "EUR",
  productName: "Carte",
  sourceUrl: `https://example.com/${id}`,
  rawValue: { page: id },
  observedAt: new Date("2026-12-01T00:00:00Z"),
});

const refresh = (priceOffers: { source: string; priceCents: number }[] = []) =>
  persistItemPrices({
    itemId: "item",
    shelfType: "tcg",
    itemNames: ["Carte"],
    priceOffers: priceOffers.map((offer) => ({
      ...offer,
      condition: "new",
      metadataScoped: true,
      productName: "Carte",
    })),
  });

const written = () =>
  prismaMock.priceOffer.createMany.mock.calls.flatMap(([args]) =>
    (args as { data: { source: string; priceCents: number }[] }).data.map(
      ({ source, priceCents }) => [source, priceCents],
    ),
  );

describe("offre gardée désavouée par sa source", () => {
  beforeAll(() => {
    PROVIDER_MODULES.push(witness);
  });
  afterAll(() => {
    PROVIDER_MODULES.splice(PROVIDER_MODULES.indexOf(witness), 1);
  });
  beforeEach(() => {
    vi.clearAllMocks();
    disowns.mockReset();
    prismaMock.item.findUnique.mockResolvedValue({
      name: "Carte",
      printKey: "jeu:1-21-p1",
      barcode: null,
      shelf: { name: "Cartes" },
    });
    prismaMock.priceOffer.findMany.mockResolvedValue([
      stored("faux", "temoin", 100),
      stored("autre", "autre-source", 300),
    ]);
  });

  // Exemplaire passé du français au japonais : même numéro, autre carte.
  it("part quand la source ne cote pas la langue de l'exemplaire", async () => {
    disowns.mockReturnValue(false);
    const own = {
      info: { id: "proprietaire", types: ["tcg"], capabilities: [] },
      printGames: ["jeu"],
      catalog: { hubPacks: [{ id: "jeu", ownNumberingLocales: ["ja"] }] },
    } as unknown as ProviderModule;
    PROVIDER_MODULES.push(own);
    try {
      prismaMock.item.findUnique.mockResolvedValue({
        name: "Carte",
        printKey: "jeu:1-21",
        language: "ja",
        barcode: null,
        shelf: { name: "Cartes" },
      });
      await refresh();
      expect(written()).toEqual([["autre-source", 300]]);
    } finally {
      PROVIDER_MODULES.splice(PROVIDER_MODULES.indexOf(own), 1);
    }
  });

  it("part même quand le rafraîchissement ne rapporte rien", async () => {
    disowns.mockReturnValue(true);
    await refresh();
    expect(prismaMock.priceOffer.deleteMany).toHaveBeenCalled();
    expect(written()).toEqual([["autre-source", 300]]);
  });

  it("n'est montrée qu'à la source qui l'a écrite, avec le tirage", async () => {
    disowns.mockReturnValue(false);
    await refresh();
    expect(disowns).toHaveBeenCalledTimes(1);
    expect(disowns.mock.calls[0]?.[0]).toMatchObject({
      sourceUrl: "https://example.com/faux",
      rawValue: { page: "faux" },
    });
    expect(disowns.mock.calls[0]?.[1]).toMatchObject({
      printKey: "jeu:1-21-p1",
    });
  });

  it("laisse la place au nouveau prix de la même source", async () => {
    disowns.mockReturnValue(true);
    await refresh([{ source: "temoin", priceCents: 900 }]);
    expect(written()).toEqual(
      expect.arrayContaining([
        ["temoin", 900],
        ["autre-source", 300],
      ]),
    );
    expect(written()).toHaveLength(2);
  });

  it("reste quand la source se tait sans la désavouer", async () => {
    disowns.mockReturnValue(false);
    await refresh();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("reste quand le contrôle de la source échoue", async () => {
    disowns.mockRejectedValue(new Error("catalogue illisible"));
    await refresh();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("reste quand l'objet n'a pas de tirage", async () => {
    prismaMock.item.findUnique.mockResolvedValue({
      name: "Carte",
      printKey: null,
      barcode: null,
      shelf: { name: "Cartes" },
    });
    await refresh();
    expect(disowns).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
