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

vi.mock("@/effects/pokemon/simeyStyle", async (original) => ({
  ...(await original<typeof import("@/effects/pokemon/simeyStyle")>()),
  simeyStyleForPattern: vi.fn(({ effect }: { effect: string }) => ({
    scope: `feuille-${effect}`,
  })),
}));
vi.mock("./reprintFoils", () => ({ reprintFoilFor: vi.fn(() => null) }));
// Le vrai catalogue est une donnée de la Sync : chaque test donne le sien.
vi.mock("./indexStore", async (original) => ({
  ...(await original<typeof import("./indexStore")>()),
  lookupTcgdexSearchRow: vi.fn(() => null),
}));
vi.mock("./discoveredSets", async (original) => ({
  ...(await original<typeof import("./discoveredSets")>()),
  isUnpublishedDiscoveredSet: vi.fn((id: string) => id.endsWith("-ja")),
  discoveredCardUrl: vi.fn(() => null),
}));
vi.mock("./communityFoils", async (original) => ({
  ...(await original<typeof import("./communityFoils")>()),
  communityFoilFor: vi.fn(() => null),
}));

vi.mock("@/effects/pokemon/resolveEffect", async (original) => ({
  ...(await original<typeof import("@/effects/pokemon/resolveEffect")>()),
  resolveEffectForPaperCard: vi.fn(() => null),
}));

import { resolveEffectForPaperCard } from "@/effects/pokemon/resolveEffect";
import { httpGet } from "@/lib/http/httpClient";
import { localPokemonCatalogueArtUrl } from "./disk/paperCardDisk";
import {
  mapTcgdexMetadata,
  tcgdexModule,
  toChecklistPrintCandidate,
  toPrintCandidate,
} from "./index";
import { mapTcgdexCard } from "./fetch";
import { communityFoilFor } from "./communityFoils";
import { lookupTcgdexSearchRow } from "./indexStore";
import { reprintFoilFor } from "./reprintFoils";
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

describe("série absente de TCGdex", () => {
  const card = {
    ...mapTcgdexCard(
      {
        id: "m26-002",
        localId: "002",
        name: "Lugulabre",
        set: { id: "m26", name: "Promo McDonald's 2026" },
      },
      "fr",
    )!,
    finishes: [],
  };

  it("prend la finition vendue, le foil et le masque écrits par la Sync", () => {
    vi.mocked(reprintFoilFor).mockReturnValueOnce({
      finishes: ["holo"],
      sourceUrl: "https://www.tcgplayer.com/product/730417",
      foil: {
        finish: "holo",
        material: "SquareConfetti",
        reprintOf: "sv3_fr_038",
        similarity: 0.93,
        maskUrls: { fr: "/fr.webp", en: "/en.webp" },
      },
    });
    const candidate = toPrintCandidate(card);
    expect(candidate.finishes).toEqual(["holo"]);
    expect(candidate.finishShaders).toEqual({ holo: "SquareConfetti" });
    expect(candidate.finishFoilMaskUrls).toEqual({ holo: "/fr.webp" });
  });

  it("préfère la finition vendue à celle de TCGdex", () => {
    vi.mocked(reprintFoilFor).mockReturnValueOnce({
      finishes: ["normal"],
      sourceUrl: "https://www.tcgplayer.com/product/284282",
    });
    const candidate = toPrintCandidate({ ...card, finishes: ["holo"] });
    expect(candidate.finishes).toEqual(["normal"]);
    expect(candidate.plainFinishes).toEqual(["normal"]);
  });

  it("n'invente pas de foil sans face reconstituée", () => {
    vi.mocked(reprintFoilFor).mockReturnValueOnce({
      finishes: ["normal"],
      sourceUrl: "https://www.tcgplayer.com/product/730416",
    });
    const candidate = toPrintCandidate(card);
    expect(candidate.finishes).toEqual(["normal"]);
    expect(candidate.finishShaders).toBeUndefined();
  });
});

describe("carte japonaise au foil repris d'un tirage international", () => {
  const card = {
    ...mapTcgdexCard(
      {
        id: "sv10-128",
        localId: "128",
        name: "ロケット団のアテナ",
        set: { id: "sv10", name: "ロケット団の栄光" },
      },
      "ja",
    )!,
    finishes: [],
  };
  const print = {
    finishes: ["holo"],
    sourceUrl: "https://www.tcgplayer.com/product/1",
    foil: {
      finish: "holo",
      material: "SvUltra",
      reprintOf: "carte_inconnue",
      similarity: 0.98,
      maskFrom: { kind: "official" as const, card: "carte_inconnue" },
      maskUrls: { ja: "/assets/pokemon/cards/ja/sv10/128/mask.webp" },
    },
  };

  it("demande le foil japonais, pas celui d'une carte de même numéro", () => {
    vi.mocked(reprintFoilFor).mockClear();
    toPrintCandidate(card);
    expect(vi.mocked(reprintFoilFor).mock.calls).toEqual([
      [card.printKey, "ja"],
    ]);
  });

  it("reprend le relief du tirage d'origine", () => {
    vi.mocked(reprintFoilFor).mockReturnValueOnce(print);
    vi.mocked(resolveEffectForPaperCard).mockReturnValueOnce({
      bundle: "carte_inconnue",
      variant: "std",
      shader: "SvUltra",
      maskTex: "m",
      etchTex: "e",
      coldFoilTex: null,
    } as never);
    const candidate = toPrintCandidate(card);
    expect(candidate.finishShaders).toEqual({ holo: "SvUltra" });
    expect(candidate.finishFoilMaskUrls).toEqual({
      holo: "/assets/pokemon/cards/ja/sv10/128/mask.webp",
    });
    expect(vi.mocked(resolveEffectForPaperCard)).toHaveBeenLastCalledWith({
      bundleId: "carte_inconnue",
      preferParallel: false,
    });
  });

  it("nomme la carte d'origine sur la fiche", () => {
    vi.mocked(reprintFoilFor).mockReturnValue(print);
    const facts = mapTcgdexMetadata(card)?.facts ?? [];
    vi.mocked(reprintFoilFor).mockReturnValue(null);
    expect(facts).toContainEqual(
      expect.objectContaining({
        label: "Foil repris de",
        value: "carte_inconnue",
      }),
    );
  });
});

describe("holo d'avant 2011, absente de TCG Live", () => {
  const card = mapTcgdexCard(
    {
      id: "base1-4",
      localId: "4",
      name: "Dracaufeu",
      set: { id: "base1", name: "Set de base" },
    },
    "fr",
  )!;
  const foil = {
    material: "Galaxy",
    maskUrls: { fr: "/fr.webp", en: "/en.webp" },
    maskFrom: [{ name: "dépôt", url: "https://example.org/masques" }],
    faces: {},
    method: "1",
  };

  it("pose le motif et le masque sur la holo et la première édition", () => {
    vi.mocked(communityFoilFor).mockReturnValueOnce(foil);
    const candidate = toPrintCandidate({
      ...card,
      finishes: ["holo", "firstEdition"],
    });
    expect(candidate.finishShaders).toEqual({
      holo: "Galaxy",
      firstEdition: "Galaxy",
    });
    expect(candidate.finishFoilMaskUrls?.holo).toBe("/fr.webp");
    // Sans feuille, le rendu CSS laisserait la carte plate.
    expect(candidate.finishSheets?.holo?.scope).toBe("feuille-Galaxy");
  });

  it("ne fait pas briller la version mate", () => {
    vi.mocked(communityFoilFor).mockReturnValueOnce(foil);
    const candidate = toPrintCandidate({
      ...card,
      finishes: ["normal", "holo", "reverse"],
    });
    expect(candidate.finishShaders).toEqual({ holo: "Galaxy" });
  });

  it("rend la finition brillante quand la recherche n'en donne aucune", () => {
    vi.mocked(communityFoilFor).mockReturnValueOnce(foil);
    expect(toPrintCandidate({ ...card, finishes: [] }).finishes).toEqual([
      "holo",
    ]);
  });
});

describe("tcgdexModule metadata d'un tirage affirmé", () => {
  const resolve = (printKey: string | null) =>
    tcgdexModule.createMetadataAdapter!()!.resolve({
      name: "Lugulabre",
      type: "tcg",
      printKey,
    } as never);

  beforeEach(() => {
    vi.mocked(httpGet).mockReset();
    // TCGdex ignore la série mais connaît un homonyme dans une autre.
    vi.mocked(httpGet).mockImplementation((async (url: string) => {
      if (/\/cards$/.test(url)) {
        return {
          data: [{ id: "sm2-13", localId: "13", name: "Lugulabre" }],
        };
      }
      if (/\/cards\/sm2-13$/.test(url)) {
        return {
          data: {
            ...detailPayload(),
            id: "sm2-13",
            localId: "13",
            name: "Lugulabre",
            set: { id: "sm2", name: "Gardiens Ascendants" },
          },
        };
      }
      throw new Error("404");
    }) as never);
  });

  // 2026-12-25 : 13 des 15 cartes McDo 2026 ont pris le numéro, l'illustrateur
  // et parfois l'image d'un homonyme d'une autre extension.
  it("se tait quand TCGdex ne connaît pas ce tirage", async () => {
    expect(await resolve("pokemon:m26-002")).toBeNull();
  });

  const row = {
    printKey: "pokemon:s4a.ja-010",
    setId: "s4a-ja",
    localId: "010",
    providerId: "S4a-010",
    lang: "ja",
    name: "ゴリランダーVMAX",
    setName: "シャイニースターV",
    setOfficialCount: 190,
  };

  it("lit au catalogue une carte d'une série que nous avons ajoutée", async () => {
    vi.mocked(lookupTcgdexSearchRow).mockReturnValueOnce(row as never);
    vi.mocked(reprintFoilFor).mockReturnValueOnce({
      finishes: ["holo"],
      sourceUrl: "https://www.tcgplayer.com/product/1",
      foil: {
        finish: "holo",
        material: "SunPillar",
        reprintOf: "carte_inconnue",
        similarity: 0.98,
        maskUrls: { ja: "/m.webp" },
      },
    });
    const metadata = await resolve(row.printKey);
    expect(metadata?.title).toBe("ゴリランダーVMAX");
    expect(metadata?.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ value: "010/190" }),
        expect.objectContaining({
          label: "Foil repris de",
          value: "carte_inconnue",
        }),
      ]),
    );
    expect(httpGet).not.toHaveBeenCalled();
  });

  it("lit au catalogue une carte ajoutée à une série de TCGdex", async () => {
    const added = {
      ...row,
      printKey: "pokemon:m.p-189",
      setId: "m-p",
      localId: "189",
      providerId: "MP-189",
      serieName: "ポケモンカードゲーム MEGA",
      setOfficialCount: 0,
      name: "ラプラスex",
    };
    vi.mocked(lookupTcgdexSearchRow).mockReturnValueOnce(added as never);
    const metadata = await resolve(added.printKey);
    expect(metadata?.title).toBe("ラプラスex");
    // TCGdex donne 0 comme total d'une promo : rien d'imprimé à montrer.
    expect(metadata?.facts).toContainEqual(
      expect.objectContaining({ value: "189" }),
    );
    // Sa page est chez la source qui l'a listée, pas chez TCGdex.
    expect(JSON.stringify(metadata?.observations)).toContain(
      "https://limitlesstcg.com/cards/jp/MP/189",
    );
  });

  it("se tait quand TCGdex ne répond pas pour une de ses cartes", async () => {
    vi.mocked(lookupTcgdexSearchRow).mockReturnValueOnce({
      ...row,
      printKey: "pokemon:m.p-001",
      setId: "m-p",
      localId: "001",
      providerId: "M-P-001",
    } as never);
    expect(await resolve("pokemon:m.p-001")).toBeNull();
  });

  it("cherche encore par nom quand aucun tirage n'est affirmé", async () => {
    expect((await resolve(null))?.title).toBe("Lugulabre");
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
