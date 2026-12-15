/*
  Le contrat de la check-list distingue deux familles de produits, et c'est
  cette distinction qui décide de ce qu'on a le droit de promettre : un deck
  donne un chiffre, un booster une espérance. Les mélanger reviendrait à
  afficher une prédiction là où on n'a qu'une moyenne.
*/
import { describe, expect, it } from "vitest";

import {
  projectBuyProductForSet,
  projectBuyProductsBySet,
  sealedSourcesByPrint,
  singlesCostBreakdown,
  withContainerPackSizes,
} from "./buyAdvice";

describe("Pequignot Panini 2026 (s=980, m=7)", () => {
  const s = 980;
  const m = 7;

  it("matches the PDF progression table for E[distinct]", () => {
    /*
      Note Yann Pequignot — tableau p.6 :
      k sachets → distinctes / manquantes (arrondis publiés).
    */
    const distinct = (k: number) => s * (1 - (1 - m / s) ** k);
    expect(distinct(140)).toBeCloseTo(621, 0);
    expect(distinct(300)).toBeCloseTo(866, 0);
    expect(distinct(500)).toBeCloseTo(953, 0);
    expect(distinct(700)).toBeCloseTo(974, 0);
    expect(distinct(965)).toBeCloseTo(979, 0);
  });
});

/*
  Mesuré sur les prix collectés : médiane à deux centimes, maximum à deux mille
  euros. Compléter 95 % d'un set ne coûte presque rien, les 5 % restants
  coûtent tout. Un total seul serait donc trompeur — c'est la marche qu'il faut
  montrer.
*/
describe("la falaise des prix", () => {
  it("separates the cheap bulk from the few that cost everything", () => {
    const prices = [
      ...Array.from({ length: 90 }, () => 2),
      ...Array.from({ length: 10 }, () => 20000),
    ];
    const b = singlesCostBreakdown(prices);
    expect(b.priced).toBe(100);
    expect(b.cheapCount).toBe(90);
    expect(b.cheapCents).toBe(180);
    expect(b.expensiveCount).toBe(10);
    expect(b.expensiveCents).toBe(200000);
    expect(b.medianCents).toBe(2);
  });

  /** Une carte sans prix se compte, elle ne se devine pas à zéro. */
  it("counts what it cannot price instead of pretending it is free", () => {
    const b = singlesCostBreakdown([100, null, null]);
    expect(b.priced).toBe(1);
    expect(b.unpriced).toBe(2);
    expect(b.totalCents).toBe(100);
  });

  it("says nothing rather than zero when nothing is priced", () => {
    expect(singlesCostBreakdown([null, null]).medianCents).toBeNull();
  });
});

describe("projectBuyProductsBySet", () => {
  const tin = {
    slug: "tin-box",
    name: "Coffret Métal",
    kind: "coffret",
    behavior: "mixed_bundle" as const,
    setId: null,
    prints: ["naruto:ni-0156", "naruto:ni-0049", "naruto:pr-0016"],
    printsArePreview: false,
    packSize: 8,
    packsInContainer: 2,
    packsBySet: { s1: 1, s2: 1 },
    guaranteeSets: ["s4", "promo"],
  };

  const printSetIds = new Map([
    ["naruto:ni-0156", "s4"],
    // Reprint / mauvais rangement catalogue — ne doit PAS accrocher S5.
    ["naruto:ni-0049", "s5"],
    ["naruto:pr-0016", "promo"],
  ]);

  it("attaches a multi-set tin to each series it helps (not only a primary setId)", () => {
    const bySet = projectBuyProductsBySet({
      products: [tin],
      printSetIds,
    });
    expect([...bySet.keys()].sort()).toEqual(["promo", "s1", "s2", "s4"]);
    expect(bySet.get("s1")![0]).toMatchObject({
      slug: "tin-box",
      packsInContainer: 1,
      prints: [],
    });
    expect(bySet.get("s4")![0]).toMatchObject({
      packsInContainer: 0,
      prints: ["naruto:ni-0156"],
    });
    expect(bySet.get("promo")![0]).toMatchObject({
      packsInContainer: 0,
      prints: ["naruto:pr-0016"],
    });
    expect(bySet.get("s5")).toBeUndefined();
  });

  it("does not list Coffret Métal on S5 for a stray Invocation reprint", () => {
    expect(projectBuyProductForSet(tin, "s5", printSetIds)).toBeNull();
  });

  it("does not attach a multi-set gift box to Archazia via shop booster tiles", () => {
    const picsou = {
      slug: "coffret-cadeau-balthazar-picsou",
      name: "Coffret Cadeau - Balthazar Picsou",
      kind: "collector_box",
      behavior: "mixed_bundle" as const,
      setId: "10",
      prints: ["lorcana:10-36-p3"],
      printsArePreview: false,
      packsInContainer: 5,
      /* Après fix curated : pas de packsBySet inventé depuis les tuiles. */
      packsBySet: null as Record<string, number> | null,
      guaranteeSets: ["10"],
      packComposition: "none" as const,
      priceCents: 399,
    };
    const memberships = new Map([["lorcana:10-36-p3", "10"]]);
    expect(projectBuyProductForSet(picsou, "7", memberships)).toBeNull();
    expect(projectBuyProductForSet(picsou, "10", memberships)).toMatchObject({
      setId: "10",
      prints: ["lorcana:10-36-p3"],
      /* Sachets opaques : promo seulement, pas 5× loterie. */
      packsInContainer: 0,
    });
    /* Régression : l'ancien packsBySet {7:2,…} accrochait Archazia. */
    const legacyInvented = {
      ...picsou,
      packsBySet: { "6": 1, "7": 2, "8": 1, "10": 1 },
    };
    expect(
      projectBuyProductForSet(legacyInvented, "7", memberships),
    ).toMatchObject({
      packsInContainer: 2,
      prints: [],
    });
  });

  it("does not treat Elsa gift box as 5 Fabled lottery packs", () => {
    const elsa = {
      slug: "coffret-cadeau-fabuleux-elsa",
      name: "Coffret Cadeau - Elsa",
      kind: "collector_box",
      behavior: "mixed_bundle" as const,
      setId: "9",
      prints: ["lorcana:5-6-p3"],
      printsArePreview: false,
      packsInContainer: 5,
      packsBySet: null as Record<string, number> | null,
      guaranteeSets: ["5"],
      packComposition: "none" as const,
      priceCents: 1500,
    };
    const memberships = new Map([["lorcana:5-6-p3", "5"]]);
    expect(projectBuyProductForSet(elsa, "9", memberships)).toBeNull();
    expect(projectBuyProductForSet(elsa, "5", memberships)).toMatchObject({
      setId: "5",
      prints: ["lorcana:5-6-p3"],
      packsInContainer: 0,
    });
  });

  it("does not recommend an S1 starter to complete S4 via shared reprints", () => {
    const starter = {
      slug: "starter-maitre-hokage",
      name: "Starter Maître Hokage",
      kind: "deck",
      behavior: "known_bundle" as const,
      setId: "s1",
      prints: ["naruto:ni-0009", "naruto:ni-0002", "naruto:cl-0004"],
      printsArePreview: false,
    };
    const memberships = new Map<string, Set<string>>([
      ["naruto:ni-0009", new Set(["s1", "s4"])],
      ["naruto:ni-0002", new Set(["s1"])],
      ["naruto:cl-0004", new Set(["s1"])],
    ]);
    expect(projectBuyProductForSet(starter, "s4", memberships)).toBeNull();
    const bySet = projectBuyProductsBySet({
      products: [starter],
      printSetIds: memberships,
    });
    expect([...bySet.keys()]).toEqual(["s1"]);
  });

  it("keeps single-set products unchanged on their setId", () => {
    const projected = projectBuyProductForSet(
      {
        slug: "booster-s1",
        name: "Booster",
        kind: "booster",
        behavior: "random_pack",
        setId: "s1",
        packSize: 8,
        packsInContainer: 1,
      },
      "s1",
      printSetIds,
    );
    expect(projected).toMatchObject({
      setId: "s1",
      packsInContainer: 1,
    });
    expect(
      projectBuyProductForSet(
        {
          slug: "booster-s1",
          name: "Booster",
          kind: "booster",
          behavior: "random_pack",
          setId: "s1",
          packsInContainer: 1,
        },
        "s2",
        printSetIds,
      ),
    ).toBeNull();
  });
});

describe("withContainerPackSizes", () => {
  it("copies the booster's cards-per-pack onto a display that lacks one", () => {
    const box = withContainerPackSizes([
      {
        slug: "booster",
        name: "Booster 12 cartes",
        kind: "booster",
        behavior: "random_pack",
        packSize: 12,
      },
      {
        slug: "display",
        name: "display",
        kind: "display",
        behavior: "pack_container",
        packsInContainer: 24,
      },
    ]).find((p) => p.slug === "display");
    expect(box?.packSize).toBe(12);
    expect(box?.packsInContainer).toBe(24);
  });

  it("blister ×1 donates packSize but not packsInContainer=1 to a display", () => {
    const products = withContainerPackSizes([
      {
        slug: "blister",
        name: "Blister carton",
        kind: "blister",
        behavior: "pack_container",
        setId: "1",
        packSize: 12,
        packsInContainer: 1,
        language: "fr",
      },
      {
        slug: "display",
        name: "Display",
        kind: "display",
        behavior: "pack_container",
        setId: "1",
        packsInContainer: 24,
        language: "fr",
      },
    ]);
    expect(products.find((p) => p.slug === "display")).toMatchObject({
      packSize: 12,
      packsInContainer: 24,
    });
  });

  it("fills packsInContainer from a same-set display sibling (Storm 3 FR)", () => {
    const products = withContainerPackSizes([
      {
        slug: "booster-s28",
        name: "Booster",
        kind: "booster",
        behavior: "random_pack",
        setId: "s28",
        packSize: 8,
        language: "fr",
      },
      {
        slug: "display-s28",
        name: "Display EN",
        kind: "display",
        behavior: "pack_container",
        setId: "s28",
        packSize: 10,
        packsInContainer: 24,
        language: "en",
      },
      {
        slug: "display-s28-fr",
        name: "Display FR",
        kind: "display",
        behavior: "pack_container",
        setId: "s28",
        language: "fr",
      },
    ]);
    const fr = products.find((p) => p.slug === "display-s28-fr");
    expect(fr).toMatchObject({
      packSize: 8,
      packsInContainer: 24,
    });
  });

  it("does not copy packSize from another set's booster", () => {
    const products = withContainerPackSizes([
      {
        slug: "booster-s1",
        name: "Booster S1",
        kind: "booster",
        behavior: "random_pack",
        setId: "s1",
        packSize: 8,
        language: "fr",
      },
      {
        slug: "display-s28-fr",
        name: "Display S28",
        kind: "display",
        behavior: "pack_container",
        setId: "s28",
        packsInContainer: 24,
        language: "fr",
      },
    ]);
    expect(
      products.find((p) => p.slug === "display-s28-fr")?.packSize,
    ).toBeUndefined();
  });
});

describe("sealedSourcesByPrint", () => {
  it("indexes guaranteed prints from fixed bundles only", () => {
    const index = sealedSourcesByPrint([
      {
        slug: "starter",
        name: "Starter Aurora",
        kind: "deck",
        behavior: "known_bundle",
        prints: ["lorcana:1-1", "lorcana:1-2"],
        imageUrl: "/assets/lorcana/products/starter/art.webp",
      },
      {
        slug: "gift",
        name: "Gift Hades",
        kind: "coffret",
        behavior: "mixed_bundle",
        prints: ["lorcana:1-5"],
      },
      {
        slug: "booster",
        name: "Booster",
        kind: "booster",
        behavior: "random_pack",
        prints: ["lorcana:1-1"],
        packSize: 12,
      },
      {
        slug: "preview",
        name: "Coffret preview",
        kind: "coffret",
        behavior: "mixed_bundle",
        prints: ["lorcana:1-99"],
        printsArePreview: true,
      },
    ]);
    expect(index.get("lorcana:1-1")?.map((s) => s.slug)).toEqual(["starter"]);
    expect(index.get("lorcana:1-1")?.[0]?.imageUrl).toBe(
      "/assets/lorcana/products/starter/art.webp",
    );
    expect(index.get("lorcana:1-5")?.map((s) => s.slug)).toEqual(["gift"]);
    expect(index.get("lorcana:1-99")).toBeUndefined();
  });

  it("indexes listed random pools (manga prerelease, not set lottery)", () => {
    const index = sealedSourcesByPrint([
      {
        slug: "kana-manga-pack-1-2-3",
        name: "Pack manga",
        kind: "special",
        behavior: "random_pack",
        setId: "s1",
        randomPoolScope: "listed",
        randomPoolPrints: [
          "naruto:ni-0019-prerelease",
          "naruto:ni-0025-prerelease",
        ],
        cardCount: 1,
        imageUrl: "/assets/naruto/carddass/products/kana-manga/art.jpg",
      },
      {
        slug: "booster-s1",
        name: "Booster S1",
        kind: "booster",
        behavior: "random_pack",
        setId: "s1",
        packSize: 8,
      },
    ]);
    expect(index.get("naruto:ni-0019-prerelease")?.map((s) => s.slug)).toEqual([
      "kana-manga-pack-1-2-3",
    ]);
    expect(index.get("naruto:ni-0025-prerelease")?.[0]?.imageUrl).toContain(
      "kana-manga",
    );
    expect(index.get("naruto:ni-0019")).toBeUndefined();
  });
});
