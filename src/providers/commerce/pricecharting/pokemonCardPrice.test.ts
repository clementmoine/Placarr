import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchPricesFromPriceChartingGameUrl = vi.fn();
const searchPriceChartingRows = vi.fn();
const resolvePriceChartingGamePath = vi.fn(
  async (gamePath: string) => gamePath,
);

vi.mock("./fetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./fetch")>();
  return {
    ...actual,
    fetchPricesFromPriceChartingGameUrl: (...args: unknown[]) =>
      fetchPricesFromPriceChartingGameUrl(...args),
    searchPriceChartingRows: (...args: unknown[]) =>
      searchPriceChartingRows(...args),
    resolvePriceChartingGamePath: (gamePath: string) =>
      resolvePriceChartingGamePath(gamePath),
  };
});

const lookupPrintCandidate = vi.fn(
  async (
    _printKey: string,
    _type: string,
    _options?: { language?: string | null },
  ): Promise<{ title: string; language: string } | null> => null,
);

vi.mock("@/core/identify/printSearch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/identify/printSearch")>()),
  lookupPrintCandidate: (...args: Parameters<typeof lookupPrintCandidate>) =>
    lookupPrintCandidate(...args),
}));

import { PROVIDER_MODULES } from "@/core/catalog/catalog";
import type { BarcodePriceRefreshContext } from "@/types/providerModule";
import type { PriceChartingSearchRow } from "./durableEvidence";
import {
  cardNameFromPriceChartingTitle,
  pickPriceChartingPokemonCardRow,
  priceChartingCardFicheMatchesPrint,
  priceChartingRowHasCollectorNumber,
  priceChartingRowLooksPokemon,
  priceChartingRowLooksPrintGame,
  priceChartingUrlLooksPrintGame,
  refreshPriceChartingPokemonOffers,
} from "./pokemonCardPrice";
import { parsePriceChartingPricesFromHtml } from "./fetch";

const pricechartingModule = PROVIDER_MODULES.find(
  (module) => module.info.id === "pricecharting",
)!;

function row(
  partial: Partial<PriceChartingSearchRow> &
    Pick<PriceChartingSearchRow, "title" | "platform" | "gamePath">,
): PriceChartingSearchRow {
  return {
    id: partial.id ?? "1",
    title: partial.title,
    platform: partial.platform,
    gamePath: partial.gamePath,
  };
}

function refreshCtx(
  overrides: Partial<BarcodePriceRefreshContext> = {},
): BarcodePriceRefreshContext {
  return {
    barcodes: [],
    primaryTitle: "Charizard",
    titles: ["Charizard"],
    acceptanceTitles: ["Charizard"],
    shelfType: "tcg",
    shelfName: "Base Set",
    printKey: "pokemon:base1-4",
    cleanedBarcode: "",
    primaryName: "Charizard",
    fallbackNames: [],
    leDenicheurQueries: [],
    isPal: true,
    isClassics: false,
    ...overrides,
  };
}

describe("pokemon card PriceCharting match helpers", () => {
  it("detects pokemon rows and collector numbers", () => {
    const base = row({
      title: "Charizard #4 Pokemon Base Set",
      platform: "Pokemon Base Set",
      gamePath: "/game/pokemon-base-set/charizard-4",
    });
    expect(priceChartingRowLooksPokemon(base)).toBe(true);
    expect(priceChartingRowHasCollectorNumber(base, "4")).toBe(true);
    expect(priceChartingRowHasCollectorNumber(base, "004")).toBe(true);
    expect(priceChartingRowHasCollectorNumber(base, "40")).toBe(false);
    expect(
      priceChartingRowLooksPokemon(
        row({
          title: "Mario Kart Wii",
          platform: "Wii",
          gamePath: "/game/wii/mario-kart-wii",
        }),
      ),
    ).toBe(false);
  });

  it("strips collector number and bracket variants from PC titles", () => {
    expect(
      cardNameFromPriceChartingTitle(
        "Charizard [1st Edition] #4 Pokemon Base Set",
      ),
    ).toBe("Charizard");
    expect(
      cardNameFromPriceChartingTitle("Dark Charizard #4 Pokemon Team Rocket"),
    ).toBe("Dark Charizard");
  });

  it("picks the unlimited Base Set row among Charizard #4 variants", () => {
    const picked = pickPriceChartingPokemonCardRow(
      [
        row({
          id: "cel",
          title: "Charizard #4 Pokemon Celebrations",
          platform: "Pokemon Celebrations",
          gamePath: "/game/pokemon-celebrations/charizard-4",
        }),
        row({
          id: "base",
          title: "Charizard #4 Pokemon Base Set",
          platform: "Pokemon Base Set",
          gamePath: "/game/pokemon-base-set/charizard-4",
        }),
        row({
          id: "first",
          title: "Charizard [1st Edition] #4 Pokemon Base Set",
          platform: "Pokemon Base Set",
          gamePath: "/game/pokemon-base-set/charizard-4-1st-edition",
        }),
        row({
          id: "wii",
          title: "Mario Kart",
          platform: "Wii",
          gamePath: "/game/wii/mario-kart",
        }),
      ],
      {
        collectorNumber: "4",
        acceptanceTitles: ["Charizard"],
        shelfName: "Base Set",
      },
    );
    expect(picked?.id).toBe("base");
  });

  it("returns null when several non-bracket rows still match", () => {
    const picked = pickPriceChartingPokemonCardRow(
      [
        row({
          id: "a",
          title: "Charizard #4 Pokemon Base Set",
          platform: "Pokemon Base Set",
          gamePath: "/game/pokemon-base-set/charizard-4",
        }),
        row({
          id: "b",
          title: "Charizard #4 Pokemon Base Set 2",
          platform: "Pokemon Base Set 2",
          gamePath: "/game/pokemon-base-set-2/charizard-4",
        }),
      ],
      {
        collectorNumber: "4",
        acceptanceTitles: ["Charizard"],
        // No shelf — both remain plausible.
      },
    );
    expect(picked).toBeNull();
  });

  it("uses shelf sequel conflict to drop Base Set 2 when shelf is Base Set", () => {
    const picked = pickPriceChartingPokemonCardRow(
      [
        row({
          id: "base",
          title: "Charizard #4 Pokemon Base Set",
          platform: "Pokemon Base Set",
          gamePath: "/game/pokemon-base-set/charizard-4",
        }),
        row({
          id: "base2",
          title: "Charizard #4 Pokemon Base Set 2",
          platform: "Pokemon Base Set 2",
          gamePath: "/game/pokemon-base-set-2/charizard-4",
        }),
      ],
      {
        collectorNumber: "4",
        acceptanceTitles: ["Charizard"],
        shelfName: "Base Set",
      },
    );
    expect(picked?.id).toBe("base");
  });

  it("rejects unsupported print games at refresh", async () => {
    const offers = await refreshPriceChartingPokemonOffers(
      refreshCtx({ printKey: "mtg:lea-232", shelfName: "Alpha" }),
    );
    expect(offers).toEqual([]);
    expect(searchPriceChartingRows).not.toHaveBeenCalled();
  });

  it("accepts a unique Lorcana row by path token", () => {
    const picked = pickPriceChartingPokemonCardRow(
      [
        row({
          id: "elsa",
          title: "Elsa - Spirit of Winter #207 Lorcana First Chapter",
          platform: "Lorcana First Chapter",
          gamePath: "/game/lorcana-first-chapter/elsa-spirit-of-winter-207",
        }),
        row({
          id: "poke",
          title: "Charizard #4 Pokemon Base Set",
          platform: "Pokemon Base Set",
          gamePath: "/game/pokemon-base-set/charizard-4",
        }),
      ],
      {
        collectorNumber: "207",
        acceptanceTitles: ["Elsa - Spirit of Winter"],
        shelfName: "First Chapter",
        printGame: "lorcana",
      },
    );
    expect(picked?.id).toBe("elsa");
  });
});

describe("parsePriceChartingPricesFromHtml ungraded", () => {
  it("maps ungraded_price onto priceUsed when used_price is absent", () => {
    const html = `
      <html><body>
        <h1>Charizard #4 <a>Pokemon Base Set</a></h1>
        <script>VGPC.forex_rates = {"EUR": 0.9}</script>
        <table><tr>
        <td id="ungraded_price"><span class="price js-price">$100.00</span></td>
        </tr></table>
      </body></html>
    `;
    const prices = parsePriceChartingPricesFromHtml(
      html,
      "https://www.pricecharting.com/game/pokemon-base-set/charizard-4",
    );
    expect(prices?.priceUsed).toBe(9000);
    expect(prices?.sourceUrl).toContain("pokemon-base-set/charizard-4");
  });

  it("prefers used_price (card Ungraded / Loose) when both ids exist", () => {
    const html = `
      <html><body>
        <h1>Charizard #4 <a>Pokemon Base Set</a></h1>
        <script>VGPC.forex_rates = {"EUR": 1}</script>
        <table><tr>
        <td id="used_price"><span class="price js-price">$278.19</span></td>
        <td id="ungraded_price"><span class="price js-price">$999.00</span></td>
        </tr></table>
      </body></html>
    `;
    const prices = parsePriceChartingPricesFromHtml(html);
    expect(prices?.priceUsed).toBe(27819);
  });
});

describe("pricecharting refreshBarcodePriceOffers tcg", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolvePriceChartingGamePath.mockImplementation(
      async (gamePath: string) => gamePath,
    );
  });

  it("declares tcg on the module", () => {
    expect(pricechartingModule.info.types).toContain("tcg");
  });

  it("returns a used Ungraded offer from a pinned pokemon fiche", async () => {
    fetchPricesFromPriceChartingGameUrl.mockResolvedValue({
      priceUsed: 25000,
      priceUsedCIB: 70000,
      priceNew: 200000,
      sourceUrl:
        "https://www.pricecharting.com/game/pokemon-base-set/charizard-4",
      productName: "Charizard #4 Pokemon Base Set",
    });

    const offers = await pricechartingModule.refreshBarcodePriceOffers!(
      refreshCtx({
        providerProductUrls: [
          {
            providerKey: "pricecharting",
            url: "https://www.pricecharting.com/game/pokemon-base-set/charizard-4",
          },
        ],
      }),
    );

    expect(searchPriceChartingRows).not.toHaveBeenCalled();
    expect(offers).toHaveLength(1);
    expect(offers[0]?.condition).toBe("used");
    expect(offers[0]?.priceCents).toBe(25000);
    expect(offers[0]?.metadataScoped).toBe(true);
    expect(offers[0]?.sourceUrl).toContain("pokemon-base-set/charizard-4");
  });

  it("searches by name + number when no pin, then fetches the fiche", async () => {
    searchPriceChartingRows.mockResolvedValue([
      row({
        id: "base",
        title: "Charizard #4 Pokemon Base Set",
        platform: "Pokemon Base Set",
        gamePath: "/game/pokemon-base-set/charizard-4",
      }),
      row({
        id: "first",
        title: "Charizard [1st Edition] #4 Pokemon Base Set",
        platform: "Pokemon Base Set",
        gamePath: "/game/pokemon-base-set/charizard-4-1st",
      }),
    ]);
    fetchPricesFromPriceChartingGameUrl.mockResolvedValue({
      priceUsed: 27819,
      sourceUrl:
        "https://www.pricecharting.com/game/pokemon-base-set/charizard-4",
      productName: "Charizard #4 Pokemon Base Set",
    });

    const offers =
      await pricechartingModule.refreshBarcodePriceOffers!(refreshCtx());

    expect(searchPriceChartingRows).toHaveBeenCalled();
    expect(fetchPricesFromPriceChartingGameUrl).toHaveBeenCalledWith(
      "https://www.pricecharting.com/game/pokemon-base-set/charizard-4",
      expect.anything(),
    );
    expect(offers[0]?.priceCents).toBe(27819);
    expect(offers[0]?.condition).toBe("used");
  });

  it("returns [] for evidenceOnly without a pin", async () => {
    const offers = await pricechartingModule.refreshBarcodePriceOffers!(
      refreshCtx({ evidenceOnly: true }),
    );
    expect(offers).toEqual([]);
    expect(searchPriceChartingRows).not.toHaveBeenCalled();
  });

  it("returns [] for unsupported tcg printKeys (e.g. mtg)", async () => {
    const offers = await pricechartingModule.refreshBarcodePriceOffers!(
      refreshCtx({
        printKey: "mtg:mh3-1",
        primaryName: "Ajani",
        primaryTitle: "Ajani",
        acceptanceTitles: ["Ajani"],
        shelfName: "Modern Horizons 3",
      }),
    );
    expect(offers).toEqual([]);
  });

  it("searches Lorcana printKeys on the allowlist", async () => {
    searchPriceChartingRows.mockResolvedValue([
      row({
        id: "elsa",
        title: "Elsa - Spirit of Winter #207 Lorcana First Chapter",
        platform: "Lorcana First Chapter",
        gamePath: "/game/lorcana-first-chapter/elsa-spirit-of-winter-207",
      }),
    ]);
    fetchPricesFromPriceChartingGameUrl.mockResolvedValue({
      priceUsed: 4500,
      sourceUrl:
        "https://www.pricecharting.com/game/lorcana-first-chapter/elsa-spirit-of-winter-207",
      productName: "Elsa - Spirit of Winter #207 Lorcana First Chapter",
    });

    const offers = await pricechartingModule.refreshBarcodePriceOffers!(
      refreshCtx({
        printKey: "lorcana:1-207",
        primaryName: "Elsa - Spirit of Winter",
        primaryTitle: "Elsa - Spirit of Winter",
        acceptanceTitles: ["Elsa - Spirit of Winter"],
        shelfName: "First Chapter",
      }),
    );

    expect(offers[0]?.priceCents).toBe(4500);
    expect(offers[0]?.condition).toBe("used");
  });
});

describe("cartes Topps rangées sous le nom du jeu", () => {
  const topps = {
    gamePath: "/game/pokemon-2003-topps-advanced/absol-9",
    platform: "Pokemon 2003 Topps Advanced",
    title: "Absol #9",
  };
  const url = (path: string) => `https://www.pricecharting.com${path}`;
  const fiche = (path: string) =>
    priceChartingCardFicheMatchesPrint({
      url: url(path),
      title: "Absol #9",
      printKey: "pokemon:m26-009",
      acceptanceTitles: ["Absol"],
    });

  // 2026-12-25 : la carte McDo 2026 n° 9 a pris l'image et le prix (20,82 €)
  // de la carte Topps 2003 n° 9.
  it("ne décrivent ni ne cotent une carte du jeu", () => {
    expect(fiche(topps.gamePath)).toBe(false);
    expect(priceChartingRowLooksPrintGame(topps, "pokemon")).toBe(false);
    expect(priceChartingUrlLooksPrintGame(url(topps.gamePath), "pokemon")).toBe(
      false,
    );
  });

  it("laissent passer la carte du jeu au même numéro", () => {
    expect(fiche("/game/pokemon-mcdonalds-2026/absol-9")).toBe(true);
  });
});

describe("la page se juge sur le titre du catalogue dans la langue de la source", () => {
  const page = (set: string, name: string, number: string) =>
    row({
      id: `${set}-${number}`,
      title: `${name} #${number}`,
      platform: `Lorcana ${set.replaceAll("-", " ")}`,
      gamePath: `/game/lorcana-${set}/${name.toLowerCase().replace(/[^a-z]+/g, "-")}-${number}`,
    });
  const wrong = page("azurite-sea", "Simba - Pride Protector", "20");
  const right = page("first-chapter", "Simba - Protective Cub", "20");
  const url = (path: string) => `https://www.pricecharting.com${path}`;
  const stored = (path: string) => [
    { providerKey: "pricecharting", url: url(path) },
  ];
  const simba = (overrides: Partial<BarcodePriceRefreshContext> = {}) =>
    refreshCtx({
      printKey: "lorcana:1-20",
      primaryName: "Simba - Lionceau protecteur",
      primaryTitle: "Simba - Lionceau protecteur",
      titles: ["Simba - Lionceau protecteur"],
      acceptanceTitles: ["Simba - Lionceau protecteur"],
      shelfName: "Lorcana",
      ...overrides,
    });
  const refresh = (ctx: BarcodePriceRefreshContext) =>
    pricechartingModule.refreshBarcodePriceOffers!(ctx);

  beforeEach(() => {
    vi.clearAllMocks();
    searchPriceChartingRows.mockReset();
    fetchPricesFromPriceChartingGameUrl.mockReset();
    lookupPrintCandidate.mockResolvedValue({
      title: "Simba - Protective Cub",
      language: "en",
    });
    fetchPricesFromPriceChartingGameUrl.mockImplementation(
      async (sourceUrl: string) => ({
        priceUsed: 71,
        sourceUrl,
        productName: [wrong, right].find((r) => sourceUrl.endsWith(r.gamePath))
          ?.title,
      }),
    );
  });

  afterEach(() => {
    lookupPrintCandidate.mockResolvedValue(null);
  });

  // 2026-12-26 : « Lionceau protecteur » ressemblait plus à « Pride Protector »
  // qu'à « Protective Cub », la bonne carte.
  it("ne cote pas une autre carte quand la bonne page manque", async () => {
    searchPriceChartingRows.mockResolvedValue([wrong]);
    expect(await refresh(simba())).toEqual([]);
  });

  it("cherche et choisit la bonne page", async () => {
    searchPriceChartingRows.mockResolvedValue([wrong, right]);
    const offers = await refresh(simba());
    expect(offers.map((offer) => offer.sourceUrl)).toEqual([
      url(right.gamePath),
    ]);
    expect(searchPriceChartingRows).toHaveBeenCalledWith(
      "Simba - Protective Cub 20",
    );
  });

  it("refuse l'adresse gardée d'une autre carte, puis cherche", async () => {
    searchPriceChartingRows.mockResolvedValue([right]);
    const offers = await refresh(
      simba({ providerProductUrls: stored(wrong.gamePath) }),
    );
    expect(offers.map((offer) => offer.sourceUrl)).toEqual([
      url(right.gamePath),
    ]);
  });

  it("refuse l'adresse gardée d'un autre numéro du même nom", async () => {
    searchPriceChartingRows.mockResolvedValue([]);
    fetchPricesFromPriceChartingGameUrl.mockResolvedValue({
      priceUsed: 71,
      productName: "Simba - Protective Cub #21",
    });
    expect(
      await refresh(
        simba({
          providerProductUrls: stored(
            "/game/lorcana-promo/simba-protective-cub-21",
          ),
        }),
      ),
    ).toEqual([]);
  });

  it("garde les titres du contexte si le catalogue n'a pas cette langue", async () => {
    lookupPrintCandidate.mockResolvedValue({
      title: "Simba - Lionceau protecteur",
      language: "fr",
    });
    searchPriceChartingRows.mockResolvedValue([right]);
    await refresh(
      simba({
        primaryName: "Simba - Protective Cub",
        primaryTitle: "Simba - Protective Cub",
      }),
    );
    expect(searchPriceChartingRows).toHaveBeenCalledWith(
      "Simba - Protective Cub 20",
    );
  });
});

describe("offre PriceCharting gardée d'une carte", () => {
  const disowns = (productName: string | null, path: string) =>
    pricechartingModule.disownsStoredPriceOffer!(
      {
        source: "PriceCharting",
        productName,
        sourceUrl: `https://www.pricecharting.com/game/${path}`,
      },
      { printKey: "lorcana:1-20" },
    );
  const wrong = [
    "Simba - Pride Protector #20",
    "lorcana-azurite-sea/simba-pride-protector-20",
  ] as const;

  beforeEach(() => {
    lookupPrintCandidate.mockResolvedValue({
      title: "Simba - Protective Cub",
      language: "en",
    });
  });
  afterEach(() => {
    lookupPrintCandidate.mockResolvedValue(null);
  });

  it("est désavouée quand la page est celle d'une autre carte", async () => {
    expect(await disowns(...wrong)).toBe(true);
    expect(
      await disowns(
        "Simba - Protective Cub #21",
        "lorcana-promo/simba-protective-cub-21",
      ),
    ).toBe(true);
  });

  it("est gardée quand la page est la bonne", async () => {
    expect(
      await disowns(
        "Simba - Protective Cub #20",
        "lorcana-first-chapter/simba-protective-cub-20",
      ),
    ).toBe(false);
  });

  it("est gardée sans titre attesté dans la langue de la source", async () => {
    lookupPrintCandidate.mockResolvedValue(null);
    expect(await disowns(...wrong)).toBe(false);
    lookupPrintCandidate.mockResolvedValue({
      title: "Simba - Lionceau protecteur",
      language: "fr",
    });
    expect(await disowns(...wrong)).toBe(false);
  });

  it("est gardée sans nom de page à comparer", async () => {
    expect(await disowns(null, wrong[1])).toBe(false);
  });
});
