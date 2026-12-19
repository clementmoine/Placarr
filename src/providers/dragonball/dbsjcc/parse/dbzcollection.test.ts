import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  dbzcAbsoluteUrl,
  dbzcCardDetailFromTile,
  dbzcSerieUrl,
  decodeDbzcEntities,
  parseDbzcollectionListing,
} from "./dbzcollection";
import {
  assignCardGroupings,
  dbzcPinnedGroupings,
  pairDbzcFaceBackPackWrites,
} from "../scrape/dbzcollection";
import {
  dbsjccPrintKey,
  dbsjccSetLabel,
  dbsjccSetSortKey,
  formatDbsjccCollectorReference,
  formatDbsjccReference,
  normalizeGrouping,
  parseDbsjccNumber,
} from "../printKey";

describe("printKey", () => {
  it("normalizes printed card numbers", () => {
    expect(parseDbsjccNumber("D-1")).toBe("d0001");
    expect(parseDbsjccNumber("D-51")).toBe("d0051");
    expect(parseDbsjccNumber("D-123")).toBe("d0123");
    expect(parseDbsjccNumber("D-123a")).toBe("d0123a");
    expect(parseDbsjccNumber("d0123b")).toBe("d0123b");
    expect(parseDbsjccNumber("D-938")).toBe("d0938");
    expect(parseDbsjccNumber("SP-01")).toBe("sp0001");
    expect(parseDbsjccNumber("SP-25")).toBe("sp0025");
    expect(parseDbsjccNumber("DB-001")).toBe("db0001");
    expect(parseDbsjccNumber("DB001")).toBe("db0001");
    expect(parseDbsjccNumber("DB-189")).toBe("db0189");
    expect(parseDbsjccNumber("invalid")).toBeNull();
  });

  it("normalizes variant grouping slugs", () => {
    expect(normalizeGrouping("Monde de Kaio")).toBe("mondedekaio");
    expect(normalizeGrouping("Enfer")).toBe("enfer");
    expect(normalizeGrouping("PA 1000")).toBe("pa1000");
    expect(normalizeGrouping("NC 7")).toBe("nc7");
  });

  it("builds valid printKeys without and with grouping", () => {
    expect(dbsjccPrintKey("part1", "D-1")).toBe("dbsjcc:part1-d0001");
    expect(dbsjccPrintKey("ss1", "DB-001")).toBe("dbsjcc:ss1-db0001");
    expect(dbsjccPrintKey("part4", "D-431", "kaio")).toBe(
      "dbsjcc:part4-d0431-kaio",
    );
    expect(dbsjccPrintKey("sp", "SP-25")).toBe("dbsjcc:sp-sp0025");
  });

  it("formats reference strings nicely", () => {
    expect(dbsjccSetLabel("part1")).toBe("Série 1 — Super-Saiyans");
    expect(dbsjccSetLabel("part5")).toBe("Série 5 — Planète / Résistance");
    expect(dbsjccSetLabel("ss4")).toBe("Super Série 4 — Puissance des Saiyans");
    expect(dbsjccSetLabel("tinbox")).toBe("Tin box — Hobby / Collector");
    expect(dbsjccSetLabel("promo")).toBe("Promo (hors série)");
    expect(dbsjccSetLabel("sp")).toBe("Hors-série");
    expect(dbsjccSetLabel("accessory")).toBe("Détecteur");
    expect(formatDbsjccCollectorReference("part2", "d0127")).toBe("D-127");
    expect(formatDbsjccCollectorReference("part2", "d0123b")).toBe("D-123b");
    expect(formatDbsjccCollectorReference("sp", "sp0025")).toBe("SP-25");
    expect(formatDbsjccReference("part1", "D-1", "Commune")).toBe(
      "Série 1 D-1 (Commune)",
    );
    expect(
      formatDbsjccReference("part4", "D-431", "Commune", "Monde de kaio"),
    ).toBe("Série 4 D-431 (Monde de kaio, Commune)");
  });

  it("orders Série 1…10 before promo, hors-série and accessoire", () => {
    expect(dbsjccSetSortKey("part1")).toBe(1);
    expect(dbsjccSetSortKey("part10")).toBe(10);
    expect(dbsjccSetSortKey("ss1")).toBe(21);
    expect(dbsjccSetSortKey("tinbox")).toBe(30);
    expect(dbsjccSetSortKey("promo")).toBe(100);
    expect(dbsjccSetSortKey("sp")).toBe(101);
    expect(dbsjccSetSortKey("accessory")).toBe(102);
  });
});

describe("parseDbzcollection", () => {
  const part10 = readFileSync(
    path.join(
      __dirname,
      "../../shared/dbzcollection/fixtures/serie-jcc-part10.html",
    ),
    "utf8",
  );

  it("decodes HTML entities properly", () => {
    expect(decodeDbzcEntities("Cartes &Agrave; Jouer")).toBe("Cartes À Jouer");
    expect(decodeDbzcEntities("Mal&eacute;fique")).toBe("Maléfique");
  });

  it("generates the new catalogue URLs", () => {
    expect(dbzcSerieUrl("1")).toBe(
      "https://www.dbzcollection.fr/catalogue/serie.php?id=1",
    );
    expect(dbzcAbsoluteUrl("cartes/1/1/h100_51_carte.jpg")).toBe(
      "https://www.dbzcollection.fr/cartes/1/1/h100_51_carte.jpg",
    );
  });

  it("parses cards and packs from a series page", () => {
    const parsed = parseDbzcollectionListing(part10);
    expect(
      parsed.cards.map((c) => [c.cardId, c.printed, c.rarityTile]),
    ).toEqual([
      ["26015", "D-129", "Commune"],
      ["26096", "D-545", "Rare"],
      ["26097", "D-545", "Rare"],
    ]);
    expect(parsed.cards[1]).toMatchObject({
      name: "Majin buu",
      otherInfo: "Booster",
      facePath: "/cartes/1/393/h400_26096_carte.jpg",
      hdFacePath: "/cartes/1/393/h3000_26096_carte.jpg",
    });
    expect(parsed.packs.map((p) => p.label)).toEqual([
      "Booster",
      "Booster",
      "Détecteur",
      "Starter",
      "Starter",
    ]);
  });

  it("keeps the archived 2v2 stats the new site no longer shows", () => {
    const tile = parseDbzcollectionListing(part10).cards[1]!;
    // Fiche AJAX 2v2 de la carte 26096, archivée avant la refonte.
    const archived = {
      cardId: "26096",
      collection: "Cartes À Jouer Et À Collectionner JCC fr",
      serie: "Part 10",
      printed: "D-545",
      rarity: "Rare",
      name: "Majin buu",
      cost: "Spécial",
      characteristics: "Maléfice absolu",
      powerCost: "Maléfique - Criminel - neutre",
      power: "Quand ce personnage participe à la bataille…",
      pouvoirCache: "Monde de Kaïo",
      nature: "Maléfique",
      otherInfo: "Booster",
      hdPath: "cartes/1/393/h3000_26096_carte.jpg",
    };
    expect(dbzcCardDetailFromTile(tile, archived)).toEqual({
      ...archived,
      hdPath: "/cartes/1/393/h3000_26096_carte.jpg",
    });
    // Le site a renommé la rareté Prism en Holo (part10 27147…) : la fiche
    // archivée garde la main, le grouping `kaioprism` ne bouge pas.
    expect(
      dbzcCardDetailFromTile(
        { ...tile, rarityTile: "Holo" },
        { ...archived, rarity: "Prism" },
      ).rarity,
    ).toBe("Prism");
    expect(dbzcCardDetailFromTile(tile, null)).toEqual({
      cardId: "26096",
      collection: null,
      serie: null,
      printed: "D-545",
      rarity: "Rare",
      name: "Majin buu",
      cost: null,
      characteristics: null,
      powerCost: null,
      power: null,
      pouvoirCache: null,
      nature: null,
      otherInfo: "Booster",
      hdPath: "/cartes/1/393/h3000_26096_carte.jpg",
    });
  });

  it("assigns unique grouping to duplicate card numbers based on power or rarity", () => {
    const cards = [
      {
        cardId: "51",
        printed: "D-1",
        rarityTile: "Commune",
        thumbPath: "",
        facePath: "",
        hdFacePath: "",
        name: null,
        otherInfo: null,
        detail: {
          cardId: "51",
          collection: null,
          serie: "Part 1",
          printed: "D-1",
          rarity: "Commune",
          name: "Goku",
          cost: null,
          characteristics: null,
          powerCost: null,
          power: null,
          pouvoirCache: null,
          nature: null,
          otherInfo: null,
          hdPath: null,
        },
      },
      {
        cardId: "499",
        printed: "D-431",
        rarityTile: "Commune",
        thumbPath: "",
        facePath: "",
        hdFacePath: "",
        name: null,
        otherInfo: null,
        detail: {
          cardId: "499",
          collection: null,
          serie: "Part 4",
          printed: "D-431",
          rarity: "Commune",
          name: "Buu",
          cost: null,
          characteristics: null,
          powerCost: null,
          power: null,
          pouvoirCache: "Monde de kaio",
          nature: null,
          otherInfo: null,
          hdPath: null,
        },
      },
      {
        cardId: "500",
        printed: "D-431 ",
        rarityTile: "Commune",
        thumbPath: "",
        facePath: "",
        hdFacePath: "",
        name: null,
        otherInfo: null,
        detail: {
          cardId: "500",
          collection: null,
          serie: "Part 4",
          printed: "D-431 ",
          rarity: "Commune",
          name: "Buu",
          cost: null,
          characteristics: null,
          powerCost: null,
          power: null,
          pouvoirCache: "Enfer",
          nature: null,
          otherInfo: null,
          hdPath: null,
        },
      },
    ];

    const groupings = assignCardGroupings(cards);
    expect(groupings.get("51")).toBeNull();
    expect(groupings.get("499")).toBe("kaio");
    expect(groupings.get("500")).toBe("enfer");
  });

  it("keeps pouvoir caché on singletons (Main / Monde de kaio)", () => {
    const cards = [
      {
        cardId: "562",
        printed: "D-153",
        rarityTile: "Commune",
        thumbPath: "",
        facePath: "",
        hdFacePath: "",
        name: null,
        otherInfo: null,
        detail: {
          cardId: "562",
          collection: null,
          serie: "Part 5",
          printed: "D-153",
          rarity: "Commune",
          name: "Roi cold",
          cost: null,
          characteristics: null,
          powerCost: null,
          power: null,
          pouvoirCache: "Main",
          nature: null,
          otherInfo: null,
          hdPath: null,
        },
      },
      {
        cardId: "439",
        printed: "D-250",
        rarityTile: "Commune",
        thumbPath: "",
        facePath: "",
        hdFacePath: "",
        name: null,
        otherInfo: null,
        detail: {
          cardId: "439",
          collection: null,
          serie: "Part 4",
          printed: "D-250",
          rarity: "Commune",
          name: "Piccolo",
          cost: null,
          characteristics: null,
          powerCost: null,
          power: null,
          pouvoirCache: "Monde de kaio",
          nature: null,
          otherInfo: null,
          hdPath: null,
        },
      },
    ];
    const groupings = assignCardGroupings(cards);
    expect(groupings.get("562")).toBe("main");
    expect(groupings.get("439")).toBe("kaio");
  });
});

describe("pinned dbzcollection groupings", () => {
  const superSs1 = (cardId: string, printed: string) => ({
    cardId,
    printed,
    rarityTile: "Prism",
    name: null,
    otherInfo: null,
    thumbPath: "",
    facePath: "",
    hdFacePath: "",
    detail: null,
  });

  it("keeps the Super groupings the 2v2 fiches had fixed", () => {
    const cards = [
      superSs1("29879", "DB-184"),
      superSs1("29884", "DB-189"),
      superSs1("29885", "DB-189"),
      superSs1("29890", "DB-189"),
    ];
    const groupings = assignCardGroupings(cards, dbzcPinnedGroupings("ss1"));
    expect(groupings.get("29879")).toBe("main");
    expect(groupings.get("29884")).toBe("holo");
    expect(groupings.get("29885")).toBe("holohommesupersaiyan");
    // Une carte non épinglée du même numéro ne reprend pas un slug épinglé.
    expect(groupings.get("29890")).toBe("prism");
    expect(dbzcPinnedGroupings("part1").size).toBe(0);
  });
});

describe("pairDbzcFaceBackPackWrites", () => {
  it("keeps the lower packId as face and the other as imageBackPath", () => {
    const paired = pairDbzcFaceBackPackWrites([
      {
        slug: "part6-box-1511",
        kind: "collector_box",
        category: "tin-box",
        name: "Série 6 — Box",
        setCode: "part6",
        lang: "fr",
        releaseDate: null,
        declaredCardCount: null,
        artPath: "/tmp/back.jpg",
      },
      {
        slug: "part6-box-1510",
        kind: "collector_box",
        category: "tin-box",
        name: "Série 6 — Box",
        setCode: "part6",
        lang: "fr",
        releaseDate: null,
        declaredCardCount: null,
        artPath: "/tmp/front.jpg",
      },
    ]);
    expect(paired).toHaveLength(1);
    expect(paired[0]?.slug).toBe("part6-box-1510");
    expect(paired[0]?.artPath).toBe("/tmp/front.jpg");
    expect(paired[0]?.imageBackPath).toBe("/tmp/back.jpg");
  });
});
