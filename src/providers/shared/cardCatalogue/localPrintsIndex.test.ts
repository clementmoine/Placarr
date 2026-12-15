import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createLocalPrintsIndex } from "./localPrintsIndex";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
  vi.unstubAllEnvs();
});

function tmpDataRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "local-prints-"));
  roots.push(root);
  vi.stubEnv("PLACARR_DATA_DIR", root);
  return root;
}

describe("createLocalPrintsIndex", () => {
  it("bootstraps an empty catalogue without inventing a card", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    const written = index.bootstrapEmpty();
    expect(written.cards).toBe(0);
    expect(fs.existsSync(index.dbPath())).toBe(true);
    expect(written.index).toMatchObject({
      version: 1,
      pack: "naruto/ninja-ranks",
      cards: {},
    });
    expect(index.searchRows("naruto")).toEqual([]);
    expect(index.lookupRow("naruto:ni-0001")).toBeNull();
    expect(index.listSets()).toEqual([]);
  });

  it("recounts the browse total after the catalogue is rewritten", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("dragonball/jcc");
    const print = (n: string) => ({
      printKey: `dbsjcc:part1-${n}`,
      setCode: "part1",
      number: n,
      cardType: "d",
      titles: [{ lang: "fr", fullName: `Carte ${n}` }],
    });
    const page = () =>
      index.listBrowsePage({ langs: ["fr"], offset: 0, limit: 10 });

    index.writePrints([print("d0001")]);
    expect(page().total).toBe(1);
    expect(page().total).toBe(1);

    index.writePrints([print("d0001"), print("d0002")]);
    expect(page().total).toBe(2);
  });

  it("does not treat an empty query as a question", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ultra-challenge");
    index.bootstrapEmpty();
    expect(index.searchRows("")).toEqual([]);
    expect(index.searchRows("   ")).toEqual([]);
  });

  it("lists a print under every print_sets membership", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("dragonball/jcc");
    index.writePrints([
      {
        printKey: "dbsjcc:part2-d0123b",
        setCode: "part2",
        setCodes: ["part2", "part3", "part4"],
        number: "d0123b",
        cardType: "d",
        titles: [{ lang: "fr", fullName: "Dragon ball" }],
      },
    ]);
    expect(
      index
        .searchRows("", { setId: "part4", language: "fr", limit: 5 })
        .map((row) => row.printKey),
    ).toEqual(["dbsjcc:part2-d0123b"]);
    expect(
      index
        .listSets()
        .map((row) => row.id)
        .sort(),
    ).toEqual(["part2", "part3", "part4"]);
  });

  it("expands a padded collector prefix (d-15 → d0150, not d0115)", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("dragonball/jcc");
    index.writePrints([
      {
        printKey: "dbsjcc:part1-d0015",
        setCode: "part1",
        number: "d0015",
        cardType: "d",
        titles: [{ lang: "fr", fullName: "Fifteen" }],
      },
      {
        printKey: "dbsjcc:part2-d0150",
        setCode: "part2",
        number: "d0150",
        cardType: "d",
        titles: [{ lang: "fr", fullName: "Hundred fifty" }],
      },
      {
        printKey: "dbsjcc:part1-d0115",
        setCode: "part1",
        number: "d0115",
        cardType: "d",
        titles: [{ lang: "fr", fullName: "Hundred fifteen" }],
      },
      {
        printKey: "dbsjcc:sp-sp0015",
        setCode: "sp",
        number: "sp0015",
        cardType: "sp",
        titles: [{ lang: "fr", fullName: "SP fifteen" }],
      },
    ]);

    const keys = index
      .searchRows("d0015", { language: "fr", limit: 20 })
      .map((row) => row.printKey);
    expect(keys).toEqual(
      expect.arrayContaining(["dbsjcc:part1-d0015", "dbsjcc:part2-d0150"]),
    );
    expect(keys).not.toContain("dbsjcc:part1-d0115");
    expect(keys).not.toContain("dbsjcc:sp-sp0015");
  });

  it("upserts attested titles without inventing art", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:nr-0001",
        setCode: "nr",
        number: "0001",
        cardType: "nr",
        titles: [{ lang: "en", fullName: "Title Card" }],
      },
    ]);
    expect(index.lookupRow("naruto:nr-0001")).toMatchObject({
      fullName: "Title Card",
      art: null,
      category: null,
    });
    expect(index.searchRows("title")).toHaveLength(1);
    expect(index.listSets().map((row) => row.id)).toEqual(["nr"]);
  });

  it("persists an optional category on the print", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("onepiece");
    index.writePrints([
      {
        printKey: "onepiece:op01-001",
        setCode: "op01",
        number: "001",
        cardType: "op01",
        category: "Leader",
        titles: [{ lang: "fr", fullName: "Luffy", rarity: "Leader" }],
      },
    ]);
    expect(index.lookupRow("onepiece:op01-001")).toMatchObject({
      category: "Leader",
      rarity: "Leader",
      fullName: "Luffy",
    });
  });

  it("records an attested face without inventing the others", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:sd-0001",
        setCode: "sd",
        number: "0001",
        cardType: "sd",
        titles: [{ lang: "en", fullName: "Naruto" }],
      },
    ]);
    index.writeAssets([
      { printKey: "naruto:sd-0001", lang: "en", art: "art.inkworks.jpg" },
    ]);
    expect(index.lookupRow("naruto:sd-0001")?.art).toBe("art.inkworks.jpg");
  });

  it("clearBacks retire un verso seulement s'il pointe encore sur ce fichier", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints(
      ["0301", "0302"].map((number) => ({
        printKey: `naruto:sd-${number}`,
        setCode: "sd",
        number,
        cardType: "sd",
        titles: [{ lang: "fr", fullName: number }],
      })),
    );
    index.writeAssets([
      {
        printKey: "naruto:sd-0301",
        lang: "fr",
        art: "art.jpg",
        back: "back.tcdb.jpg",
      },
      { printKey: "naruto:sd-0302", lang: "fr", back: "back.scan.jpg" },
    ]);
    expect(
      index.clearBacks([
        { printKey: "naruto:sd-0301", lang: "fr", back: "back.tcdb.jpg" },
        { printKey: "naruto:sd-0302", lang: "fr", back: "back.tcdb.jpg" },
      ]),
    ).toEqual({ cleared: 1 });
    const first = index.lookupRow("naruto:sd-0301", { language: "fr" });
    expect(first?.back).toBeNull();
    expect(first?.art).toBe("art.jpg");
    expect(index.lookupRow("naruto:sd-0302", { language: "fr" })?.back).toBe(
      "back.scan.jpg",
    );
  });

  it("drops gallery / list hub sourceUrls at write (keeps deep fiches)", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:sd-hub",
        setCode: "sd",
        number: "0099",
        cardType: "sd",
        sourceUrl: "https://narutocardguide.com/cards-list/",
        titles: [{ lang: "en", fullName: "Hub" }],
      },
      {
        printKey: "naruto:sd-deep",
        setCode: "sd",
        number: "0100",
        cardType: "sd",
        sourceUrl: "https://cardnexus.com/product/212092",
        titles: [{ lang: "en", fullName: "Deep" }],
      },
    ]);
    index.writeAssets([
      {
        printKey: "naruto:sd-hub",
        lang: "en",
        art: "art.jpg",
        sourceUrl: "https://www.scanflip.fr/fr/naruto-mythos/cards",
      },
      {
        printKey: "naruto:sd-deep",
        lang: "en",
        art: "art.jpg",
        sourceUrl: "https://cardnexus.com/product/212092",
      },
    ]);
    expect(
      index.lookupRow("naruto:sd-hub", { language: "en" })?.sourceUrl,
    ).toBeNull();
    expect(
      index.lookupRow("naruto:sd-deep", { language: "en" })?.sourceUrl,
    ).toBe("https://cardnexus.com/product/212092");
  });

  it("la provenance suit la face : changer d'art ne garde pas l'URL d'une autre source", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:sd-0200",
        setCode: "sd",
        number: "0200",
        cardType: "sd",
        titles: [{ lang: "en", fullName: "Prov" }],
      },
    ]);
    index.writeAssets([
      {
        printKey: "naruto:sd-0200",
        lang: "en",
        art: "art.ebay.jpg",
        sourceUrl: "https://www.ebay.fr/itm/237160946134?var=1",
      },
    ]);
    // Même face réécrite sans URL : on garde la citation existante.
    index.writeAssets([
      { printKey: "naruto:sd-0200", lang: "en", art: "art.ebay.jpg" },
    ]);
    expect(
      index.lookupRow("naruto:sd-0200", { language: "en" })?.sourceUrl,
    ).toBe("https://www.ebay.fr/itm/237160946134?var=1");
    // Autre face dont l'URL est refusée (image nue) : pas d'URL plutôt qu'eBay.
    index.writeAssets([
      {
        printKey: "naruto:sd-0200",
        lang: "en",
        art: "art.collex.webp",
        sourceUrl: "https://img.collexstash.com/u/items/x-001.webp",
      },
    ]);
    const row = index.lookupRow("naruto:sd-0200", { language: "en" });
    expect(row?.art).toBe("art.collex.webp");
    expect(row?.sourceUrl).toBeNull();
  });

  it("stamps art_kind / watermarked at write (basename fill + dig override)", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:sd-0002",
        setCode: "sd",
        number: "0002",
        cardType: "sd",
        titles: [{ lang: "en", fullName: "Sample" }],
      },
      {
        printKey: "naruto:sd-0003",
        setCode: "sd",
        number: "0003",
        cardType: "sd",
        titles: [{ lang: "en", fullName: "Override" }],
      },
    ]);
    index.writeAssets([
      { printKey: "naruto:sd-0002", lang: "en", art: "art.sample.jpg" },
      {
        printKey: "naruto:sd-0003",
        lang: "en",
        art: "art.coleka.webp",
        artKind: "sample",
        watermarked: true,
      },
    ]);
    expect(index.lookupRow("naruto:sd-0002", { language: "en" })).toMatchObject(
      {
        art: "art.sample.jpg",
        artKind: "sample",
        watermarked: 1,
      },
    );
    expect(index.lookupRow("naruto:sd-0003", { language: "en" })).toMatchObject(
      {
        art: "art.coleka.webp",
        artKind: "sample",
        watermarked: 1,
      },
    );
  });

  it("lookupAssets prefers the requested lang then any art", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:nr-0003",
        setCode: "nr",
        number: "0003",
        cardType: "nr",
        titles: [
          { lang: "fr", fullName: "FR" },
          { lang: "en", fullName: "EN" },
        ],
      },
    ]);
    index.writeAssets([
      { printKey: "naruto:nr-0003", lang: "en", art: "art.en.webp" },
      { printKey: "naruto:nr-0003", lang: "it", art: "art.it.webp" },
    ]);
    expect(
      index.lookupAssets("naruto:nr-0003", { preferLang: "fr" }),
    ).toMatchObject({
      lang: "en",
      art: "art.en.webp",
    });
    expect(
      index.lookupAssets("naruto:nr-0003", { preferLang: "it" }),
    ).toMatchObject({
      lang: "it",
      art: "art.it.webp",
    });
  });

  it("records an attested verso beside the recto", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:nr-0072",
        setCode: "nr",
        number: "0072",
        cardType: "nr",
        titles: [{ lang: "en", fullName: "Carte n°72" }],
      },
    ]);
    index.writeAssets([
      {
        printKey: "naruto:nr-0072",
        lang: "fr",
        art: "art.coleka.webp",
        back: "back.coleka.webp",
      },
    ]);
    const written = index.exportIndex();
    const entry = written!.index.cards["naruto:nr-0072"];
    expect(entry?.langs.fr?.art).toBe("art.coleka.webp");
    expect(entry?.langs.fr?.back).toBe("back.coleka.webp");
  });

  it("exporte card avec grouping (mythos 0141-l)", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/mythos");
    index.writePrints([
      {
        printKey: "mythos:ss2-0141-l",
        setCode: "ss2",
        number: "0141",
        cardType: "ss2",
        grouping: "l",
        titles: [{ lang: "en", fullName: "Tsunade" }],
      },
    ]);
    index.writeAssets([
      { printKey: "mythos:ss2-0141-l", lang: "en", art: "art.lorenzone.webp" },
    ]);
    const written = index.exportIndex();
    const entry = written!.index.cards["mythos:ss2-0141-l"];
    expect(entry?.card).toBe("0141-l");
  });
});

describe("faces sans titre dans leur langue", () => {
  it("les fait entrer dans l'index, avec l'image et un nom sibling (nameSource)", () => {
    // Le cas réel : un scan de l'édition française sous des titres anglais.
    // Avant, la jointure par langue le faisait disparaître — 262 faces du
    // Carddass étaient ainsi perdues, présentes en base et nulle part visibles.
    // Sans titre FR attesté, on montre le titre EN avec nameSource (pas
    // nameLocaleFrom : le catalogue doit rester lisible).
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:nr-0040",
        setCode: "nr",
        number: "0040",
        cardType: "nr",
        titles: [{ lang: "en", fullName: "Rock Lee", rarity: null }],
      },
    ]);
    index.writeAssets([
      { printKey: "naruto:nr-0040", lang: "fr", art: "art.coleka.webp" },
    ]);

    const written = index.exportIndex();
    expect(written).not.toBeNull();
    const entry = written!.index.cards["naruto:nr-0040"];
    expect(entry?.langs.en?.name).toBe("Rock Lee");
    expect(entry?.langs.fr?.art).toBe("art.coleka.webp");
    expect(entry?.langs.fr?.name).toBe("Rock Lee");
    expect(entry?.langs.fr?.nameSource).toBe("en");
  });

  it("copie les titres EN vers les autres langues sans écraser l'attesté", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:nw-0001",
        setCode: "nw",
        number: "0001",
        cardType: "nw",
        titles: [{ lang: "en", fullName: "Naruto" }],
      },
      {
        printKey: "naruto:nr-0001",
        setCode: "nr",
        number: "0001",
        cardType: "nr",
        titles: [
          { lang: "en", fullName: "Title Card" },
          { lang: "fr", fullName: "Et voici les ninjas !" },
        ],
      },
    ]);

    expect(index.fillMissingTitlesFromEnglish(["fr", "it", "en"])).toEqual({
      copied: 3,
    });
    expect(
      index.lookupRow("naruto:nw-0001", { language: "fr" })?.fullName,
    ).toBe("Naruto");
    expect(
      index.lookupRow("naruto:nw-0001", { language: "it" })?.fullName,
    ).toBe("Naruto");
    expect(
      index.lookupRow("naruto:nr-0001", { language: "fr" })?.fullName,
    ).toBe("Et voici les ninjas !");
    expect(
      index.lookupRow("naruto:nr-0001", { language: "it" })?.fullName,
    ).toBe("Title Card");
    // Seconde passe : rien à ajouter.
    expect(index.fillMissingTitlesFromEnglish(["fr", "it"])).toEqual({
      copied: 0,
    });
  });

  it("laisse cohabiter plusieurs éditions sur un même tirage", () => {
    // Un scan français et un scan italien de la même carte, sous un titre
    // anglais : trois faits indépendants, et aucun n'écrase les autres.
    tmpDataRoot();
    const index = createLocalPrintsIndex("naruto/ninja-ranks");
    index.writePrints([
      {
        printKey: "naruto:nr-0044",
        setCode: "nr",
        number: "0044",
        cardType: "nr",
        titles: [{ lang: "en", fullName: "Guy", rarity: null }],
      },
    ]);
    index.writeAssets([
      { printKey: "naruto:nr-0044", lang: "fr", art: "art.coleka.webp" },
      { printKey: "naruto:nr-0044", lang: "it", art: "art.imadoki.jpg" },
    ]);

    const written = index.exportIndex();
    const entry = written!.index.cards["naruto:nr-0044"];
    expect(entry?.langs.en?.name).toBe("Guy");
    expect(entry?.langs.fr?.art).toBe("art.coleka.webp");
    expect(entry?.langs.fr?.name).toBe("Guy");
    expect(entry?.langs.fr?.nameSource).toBe("en");
    expect(entry?.langs.it?.art).toBe("art.imadoki.jpg");
    expect(entry.langs.it?.name).toBe("Guy");
    expect(entry.langs.it?.nameSource).toBe("en");
  });

  it("prunePrintsExcept drops renamed/removed collector numbers", () => {
    tmpDataRoot();
    const index = createLocalPrintsIndex("mtg");
    index.writePrints([
      {
        printKey: "mtg:plst-cmm40",
        setCode: "plst",
        number: "cmm40",
        cardType: "plst",
        titles: [{ lang: "en", fullName: "Clue" }],
      },
      {
        printKey: "mtg:plst-tcmm40",
        setCode: "plst",
        number: "tcmm40",
        cardType: "plst",
        titles: [{ lang: "en", fullName: "Clue" }],
      },
    ]);
    expect(index.lookupRow("mtg:plst-cmm40")?.fullName).toBe("Clue");

    expect(index.prunePrintsExcept(new Set(["mtg:plst-tcmm40"]))).toEqual({
      removed: 1,
    });
    expect(index.lookupRow("mtg:plst-cmm40")).toBeNull();
    expect(index.lookupRow("mtg:plst-tcmm40")?.fullName).toBe("Clue");
  });
});
