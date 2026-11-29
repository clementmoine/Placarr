import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/lib/http/httpClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/http/httpClient")>();
  return { ...actual, httpGet: vi.fn() };
});

// Catalogue folder art is gitignored runtime data: tests that need it stub
// this lookup instead of depending on what the last Sync left on disk.
vi.mock("./disk/paperCardDisk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./disk/paperCardDisk")>();
  return {
    ...actual,
    localPokemonCatalogueArtUrl: vi.fn(actual.localPokemonCatalogueArtUrl),
  };
});

import { httpGet } from "@/lib/http/httpClient";
import { localPokemonCatalogueArtUrl } from "./disk/paperCardDisk";
import {
  mapTcgdexMetadata,
  tcgdexModule,
  toChecklistPrintCandidate,
  toPrintCandidate,
} from "./index";
import { mapTcgdexCard } from "./fetch";
import { pickTcgdexPlayroomSamples } from "./playroomSamples";

function detailPayload() {
  return {
    id: "sv03.5-006",
    localId: "006",
    name: "Dracaufeu-ex",
    category: "Pokémon",
    illustrator: "5ban Graphics",
    rarity: "Double rare",
    image: "https://assets.tcgdex.net/fr/sv/sv03.5/006",
    set: {
      id: "sv03.5",
      name: "151",
      cardCount: { official: 165, total: 207 },
    },
    hp: 330,
    types: ["Feu"],
    stage: "Niveau 2",
    evolveFrom: "Reptincel",
    regulationMark: "G",
    variants: {
      firstEdition: false,
      holo: true,
      normal: false,
      reverse: false,
      wPromo: false,
    },
    pricing: {
      cardmarket: {
        unit: "EUR",
        idProduct: 733601,
        avg: 8.85,
        "avg-holo": null,
      },
    },
  };
}

describe("toPrintCandidate / mapTcgdexMetadata", () => {
  it("exposes the print key, high cover, and pokemon pack", () => {
    const card = mapTcgdexCard(detailPayload(), "fr");
    expect(card).not.toBeNull();
    const candidate = toPrintCandidate(card!);
    expect(candidate.printKey).toBe("pokemon:sv03.5-006");
    expect(candidate.setCode).toBe("sv03.5");
    expect(candidate.setLabel).toBe("151");
    expect(candidate.imageUrl).toBe(
      "/assets/pokemon/cards/fr/sv3-5/006/art.webp",
    );
    expect(candidate.thumbnailUrl).toBe(candidate.imageUrl);
    expect(candidate.cardBackUrl).toBeUndefined();
    expect(candidate.effectPack).toBe("pokemon");
    // Pack default is EffectPack.cardBackUrl, not print scope.
    expect(candidate.variantImageUrls?.holo).toBe(
      "/assets/pokemon/cards/fr/sv3-5/006/art.webp",
    );
    expect(candidate.effectPack).toBe("pokemon");
    expect(candidate.finishes).toEqual(["holo"]);
    expect(candidate.plainFinishes).toEqual([]);
    // Live set id sv3-5 ← TCGdex sv03.5 (stub + full dump both carry 006)
    expect(candidate.finishShaders?.holo).toBe("SunPillar");
    expect(candidate.finishFoilMaskUrls?.holo).toBe(
      "/assets/pokemon/cards/fr/sv3-5/006/mask.webp",
    );
    expect(candidate.foilMaskUrl).toBe(
      "/assets/pokemon/cards/fr/sv3-5/006/mask.webp",
    );
    expect(candidate.externalIds?.pokemonLiveBundle).toBe("sv3-5_fr_006");
    expect(candidate.externalIds?.tcgdexImage).toContain("tcgdex.net");
    expect(candidate.faceQuarterTurns).toBeUndefined();

    const metadata = mapTcgdexMetadata({
      ...card!,
      serieName: "Écarlate et Violet",
      serieId: "sv",
    });
    expect(metadata?.title).toBe("Dracaufeu-ex");
    expect(metadata?.facts?.some((f) => f.label === "Série")).toBe(true);
    expect(metadata?.facts?.find((f) => f.label === "Série")?.value).toBe(
      "Écarlate et Violet",
    );
    expect(metadata?.facts?.find((f) => f.label === "Extension")?.value).toBe(
      "151",
    );
    expect(metadata?.facts?.find((f) => f.label === "Numéro")?.value).toBe(
      "006/165",
    );
    expect(metadata?.facts?.find((f) => f.label === "Type")?.value).toBe("Feu");
    expect(metadata?.facts?.find((f) => f.label === "Catégorie")?.value).toBe(
      "Pokémon",
    );
    expect(metadata?.facts?.find((f) => f.label === "PV")?.value).toBe("330");
    expect(metadata?.externalIds?.tcgdex).toBe("sv03.5-006");
    expect(metadata?.externalIds?.printKey).toBe("pokemon:sv03.5-006");
    // Local paper/Live face wins over remote TCGdex CDN when dumped.
    expect(
      metadata?.attachments?.some((a) => a.role?.startsWith("pokemon-face-")),
    ).toBe(true);
    expect(metadata?.attachments?.some((a) => a.role === "tcglive-front")).toBe(
      false,
    );
    expect(metadata?.attachments?.every((a) => a.source === "tcgdex")).toBe(
      true,
    );
  });

  it("checklist candidate prefers local paper art over CDN", () => {
    const card = mapTcgdexCard(detailPayload(), "fr");
    expect(card).not.toBeNull();
    const light = toChecklistPrintCandidate(card!);
    expect(light.printKey).toBe("pokemon:sv03.5-006");
    // Live/paper dump under sv3-5 wins over assets.tcgdex.net.
    expect(light.thumbnailUrl).toContain("/assets/pokemon/cards/");
    expect(light.finishShaders).toBeUndefined();
    expect(light.foilMaskUrl).toBeUndefined();
  });

  it("checklist falls back to TCGdex FR CDN (then EN via display chain)", () => {
    const card = mapTcgdexCard(
      {
        ...detailPayload(),
        id: "ex5-53",
        localId: "53",
        name: "Balbuto",
        image: "https://assets.tcgdex.net/en/ex/ex5/53",
        set: { id: "ex5", name: "EX Légendes Oubliées" },
        variants: {
          firstEdition: false,
          holo: false,
          normal: true,
          reverse: false,
          wPromo: false,
        },
      },
      "fr",
    );
    expect(card).not.toBeNull();
    const orphan = {
      ...card!,
      printKey: "pokemon:ex5-53-no-local",
      setId: "ex5",
    };
    const light = toChecklistPrintCandidate(orphan);
    expect(light.thumbnailUrl).toBe(
      "https://assets.tcgdex.net/fr/ex/ex5/53/low.webp",
    );
  });

  it("checklist candidate prefers local catalogue art when TCGdex has no face", () => {
    const card = mapTcgdexCard(
      {
        ...detailPayload(),
        id: "30th-c-001",
        localId: "001",
        name: "Dracaufeu",
        image: undefined,
        set: {
          id: "30th-c",
          name: "Collection Classique 30ᵉ Anniversaire",
        },
        variants: {
          firstEdition: false,
          holo: true,
          normal: false,
          reverse: false,
          wPromo: false,
        },
      },
      "fr",
    );
    expect(card).not.toBeNull();
    expect(card!.imageUrl).toBeNull();
    // Force catalogue printKey (API id remaps to me05.5c).
    const classic = {
      ...card!,
      printKey: "pokemon:me05.5c-001",
      setId: "me05.5c",
    };
    const tcgplayerArt =
      "/assets/pokemon/cards/fr/me05.5c/001/art.tcgplayer.jpg";
    vi.mocked(localPokemonCatalogueArtUrl).mockImplementationOnce((printKey) =>
      printKey === "pokemon:me05.5c-001" ? tcgplayerArt : null,
    );
    const light = toChecklistPrintCandidate(classic);
    // Catalogue folder art wins when present (TCGPlayer dump); Live remap is
    // only the fallback when that folder has no face.
    expect(light.thumbnailUrl).toBe(tcgplayerArt);
    expect(light.finishShaders).toBeUndefined();
  });

  it("keeps TCGdex low.webp as picker thumb when Live art is absent", () => {
    const card = mapTcgdexCard(
      {
        ...detailPayload(),
        id: "base1-4",
        localId: "4",
        name: "Dracaufeu",
        image: "https://assets.tcgdex.net/fr/base/base1/4",
        set: { id: "base1", name: "Set de Base" },
        variants: {
          firstEdition: false,
          holo: true,
          normal: false,
          reverse: false,
          wPromo: false,
        },
      },
      "fr",
    );
    expect(card).not.toBeNull();
    // Force no Live join by using a print the dump does not carry as primary.
    const orphan = { ...card!, printKey: "pokemon:zz99-999", setId: "zz99" };
    const candidate = toPrintCandidate(orphan);
    expect(candidate.thumbnailUrl).toBe(
      "https://assets.tcgdex.net/fr/base/base1/4/low.webp",
    );
    expect(candidate.imageUrl).toBe(
      "https://assets.tcgdex.net/fr/base/base1/4/high.webp",
    );
  });

  it("exposes live-ph when dual-foil dump is unreachable via holo alone", () => {
    const card = mapTcgdexCard(
      {
        ...detailPayload(),
        id: "bw10-16",
        localId: "16",
        name: "Démo Dual",
        image: "https://assets.tcgdex.net/fr/bw/bw10/16",
        set: { id: "bw10", name: "Glaciation Plasma" },
        variants: {
          firstEdition: false,
          holo: true,
          normal: false,
          reverse: false,
          wPromo: false,
        },
      },
      "fr",
    );
    expect(card).not.toBeNull();
    const candidate = toPrintCandidate(card!);
    expect(candidate.finishes).toEqual(["holo", "live-ph"]);
    expect(candidate.finishShaders?.holo).toBe("Tinsel");
    expect(candidate.finishShaders?.["live-ph"]).toBe("Rainbow");
    expect(candidate.finishFoilMaskUrls?.["live-ph"]).toContain(
      "/assets/pokemon/cards/fr/bw10/016/mask-ph.webp",
    );
  });

  it("marks BREAK / TURBO prints as one quarter turn", () => {
    const card = mapTcgdexCard(
      {
        ...detailPayload(),
        id: "xy10-14",
        localId: "14",
        name: "Goupelin TURBO",
        stage: "TURBO",
        image: "https://assets.tcgdex.net/fr/xy/xy10/14",
        set: { id: "xy10", name: "Impact des Destins" },
        variants: {
          firstEdition: false,
          holo: true,
          normal: false,
          reverse: false,
          wPromo: false,
        },
      },
      "fr",
    );
    expect(card?.stage).toBe("TURBO");
    const candidate = toPrintCandidate(card!);
    expect(candidate.faceQuarterTurns).toBe(1);
  });
});

describe("tcgdexModule.refreshBarcodePriceOffers", () => {
  beforeEach(() => {
    vi.mocked(httpGet).mockReset();
  });

  it("emits EUR new/foil buckets for a printKey", async () => {
    vi.mocked(httpGet).mockResolvedValue({
      data: {
        ...detailPayload(),
        id: "sv03.5-001",
        localId: "001",
        name: "Bulbizarre",
        variants: {
          firstEdition: false,
          holo: false,
          normal: true,
          reverse: true,
          wPromo: false,
        },
        pricing: {
          cardmarket: {
            unit: "EUR",
            idProduct: 733596,
            avg: 0.12,
            "avg-holo": 0.36,
          },
        },
      },
    } as never);

    const offers = await tcgdexModule.refreshBarcodePriceOffers!({
      shelfType: "tcg",
      shelfName: "Pokémon",
      primaryTitle: "Bulbizarre",
      titles: ["Bulbizarre"],
      acceptanceTitles: ["Bulbizarre"],
      barcodes: [],
      cleanedBarcode: "",
      primaryName: "Bulbizarre",
      fallbackNames: [],
      leDenicheurQueries: [],
      isPal: true,
      isClassics: false,
      printKey: "pokemon:sv03.5-001",
    });

    expect(offers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          condition: "new",
          priceCents: 12,
          currency: "EUR",
        }),
        expect.objectContaining({
          condition: "foil",
          priceCents: 36,
          currency: "EUR",
        }),
      ]),
    );
  });

  it("ignores non-pokemon print keys", async () => {
    const offers = await tcgdexModule.refreshBarcodePriceOffers!({
      shelfType: "tcg",
      shelfName: "Lorcana",
      primaryTitle: "Elsa",
      titles: ["Elsa"],
      acceptanceTitles: ["Elsa"],
      barcodes: [],
      cleanedBarcode: "",
      primaryName: "Elsa",
      fallbackNames: [],
      leDenicheurQueries: [],
      isPal: true,
      isClassics: false,
      printKey: "lorcana:1-1",
    });
    expect(offers).toEqual([]);
    expect(httpGet).not.toHaveBeenCalled();
  });
});

describe("pickTcgdexPlayroomSamples", () => {
  it("returns a seeded holo sample when asked", () => {
    const card = mapTcgdexCard(detailPayload(), "fr")!;
    const samples = pickTcgdexPlayroomSamples(
      new Map([[card.providerId, card]]),
      [{ finish: "holo", varnish: null }],
    );
    expect(samples).toHaveLength(1);
    expect(samples[0]).toMatchObject({
      printKey: "pokemon:sv03.5-006",
      variant: "holo",
      shelfType: "tcg",
      imageUrl: "/assets/pokemon/cards/fr/sv3-5/006/art.webp",
      foilMaskUrl: "/assets/pokemon/cards/fr/sv3-5/006/mask.webp",
    });
  });

  it("skips Lorcana varnish needs", () => {
    const card = mapTcgdexCard(detailPayload(), "fr")!;
    expect(
      pickTcgdexPlayroomSamples(new Map([[card.providerId, card]]), [
        { finish: "Silver", varnish: "HighGloss" },
      ]),
    ).toEqual([]);
  });
});

describe("tcgdexModule info", () => {
  it("declares Pokémon catalogue traits", () => {
    expect(tcgdexModule.info.id).toBe("tcgdex");
    expect(tcgdexModule.info.types).toContain("tcg");
    expect(tcgdexModule.info.nameDatabase).toBeFalsy();
    expect(tcgdexModule.info.defaultLanguage).toBe("fr");
    expect(tcgdexModule.info.coverUrlHost).toBe("assets.tcgdex.net");
    expect(tcgdexModule.info.capabilities).toEqual(
      expect.arrayContaining(["identify", "cover", "price"]),
    );
  });
});
