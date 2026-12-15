import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  catalogueDiskCard,
  catalogueAvailableLocales,
  entryHasFoil,
  langFilesHaveFoil,
  listCatalogueCards,
  matchesCatalogueAuditFilter,
  matchesCataloguePreferredLang,
  catalogueBackLangFromTierSlug,
  packFaceAssetUrl,
  resetCatalogueCardsCache,
  restrictRowsToCatalogueLocales,
} from "@/lib/admin/catalogueCards";
import {
  buildCatalogueCardRows,
  catalogueCollectorKey,
  mergeNarutoCatalogueFaces,
} from "@/providers/naruto/narutocarddass/catalogueRows";
import {
  narutoCatalogueLineForCard,
  narutoCatalogueLineForSealed,
} from "@/providers/naruto/narutocarddass/packs";
import { matchesNarutoPreferredLocaleAxis } from "@/providers/naruto/narutocarddass/preferredLocaleAxis";
import {
  listNarutoPrintSets,
  listNarutoSetPrints,
} from "@/providers/naruto/narutocarddass/search";
import {
  adminCatalogueHref,
  adminCatalogueHrefForExtractTarget,
  applyCataloguePackParams,
  CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  cataloguePacks,
  catalogueCorpusPack,
  catalogueFranchises,
  catalogueFranchiseForPack,
  catalogueLineFamilies,
  cataloguePackForExtractTarget,
  foilExtractNeedsApk,
  resolveCataloguePackId,
  resolveCatalogueScope,
  cataloguePackInfo,
} from "@/lib/admin/cataloguePacks";
import {
  buildCarddassCatalogueBrowseRows,
  clearCarddassCatalogueBrowseCache,
} from "@/providers/naruto/narutocarddass/catalogueBrowse";
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";

describe("cataloguePacks", () => {
  it("resolves pack ids and aliases", () => {
    expect(resolveCataloguePackId("pokemon")).toBe("pokemon");
    expect(resolveCataloguePackId("carddass")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("naruto")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("cacg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("naruto/ccg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("naruto/en-ccg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("ccg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("bandaiccg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("enccg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("shippuden")).toBe("naruto/shippuden");
    expect(resolveCataloguePackId("ninjaranks")).toBe("naruto/ninja-ranks");
    expect(resolveCataloguePackId("ultrachallenge")).toBe(
      "naruto/ultra-challenge",
    );
    expect(resolveCataloguePackId("lamincards")).toBe("naruto/ultra-challenge");
    expect(resolveCataloguePackId("dragonball")).toBe("dragonball/cg");
    expect(resolveCataloguePackId("masters")).toBe("dragonball/cg");
    expect(resolveCataloguePackId("fusionworld")).toBe("dragonball/fw");
    expect(resolveCataloguePackId("edibas")).toBe("dragonball/lamincards");
    expect(resolveCataloguePackId("dbzlamincards")).toBe(
      "dragonball/lamincards",
    );
    expect(resolveCataloguePackId("jcc")).toBe("dragonball/jcc");
    expect(resolveCataloguePackId("cjc")).toBe("dragonball/jcc");
    expect(resolveCataloguePackId("dbzjcc")).toBe("dragonball/jcc");
    expect(resolveCataloguePackId("optcg")).toBe("onepiece");
    expect(resolveCataloguePackId("ygo")).toBe("yugioh");
    expect(resolveCataloguePackId("magic")).toBe("mtg");
    expect(resolveCataloguePackId("scryfall")).toBe("mtg");
    expect(resolveCataloguePackId("leclerc")).toBe("leclerc/marvel21");
    expect(resolveCataloguePackId("leclercmarvel")).toBe("leclerc/marvel21");
    expect(resolveCataloguePackId("leclercmarvel24")).toBe("leclerc/marvel24");
    expect(resolveCataloguePackId("leclercdisney")).toBe("leclerc/disney25");
    expect(resolveCataloguePackId("leclercdisney25")).toBe("leclerc/disney25");
    expect(resolveCataloguePackId("leclercdisney26")).toBe("leclerc/disney26");
    expect(resolveCataloguePackId("leclercsw19")).toBe("leclerc/sw19");
    expect(resolveCataloguePackId("leclercsw19sb")).toBe("leclerc/sw19");
    expect(resolveCataloguePackId("leclercmarvel20sb")).toBe(
      "leclerc/marvel20",
    );
    expect(resolveCataloguePackId("nope")).toBeNull();
  });

  it("marks arcade as no retail sealed; Leclerc ops expose album/pochette sealed", () => {
    expect(cataloguePackInfo("naruto/data-carddass")?.hasSealedProducts).toBe(
      false,
    );
    expect(cataloguePackInfo("leclerc/marvel21")?.hasSealedProducts).toBe(true);
    expect(cataloguePackInfo("leclerc/marvel23")?.hasSealedProducts).toBe(true);
    expect(cataloguePackInfo("leclerc/disney25")?.hasSealedProducts).toBe(true);
    expect(cataloguePackInfo("leclerc/disney26")?.hasSealedProducts).toBe(true);
    expect(cataloguePackInfo("leclerc/sw19")?.hasSealedProducts).toBe(true);
    expect(cataloguePackInfo("leclerc/sw15")?.lineFamily?.id).toBe("starwars");
    expect(cataloguePackInfo("dragonball/heroes")?.hasSealedProducts).not.toBe(
      false,
    );
    expect(cataloguePackInfo("onepiece")?.hasSealedProducts).not.toBe(false);
  });

  /*
    Naruto a plusieurs lignes, et une seule raison de les avoir : ce sont
    **des jeux distincts** — Carddass, 疾風伝, Ninja Ranks, Ultra Challenge.

    Ce que ce test protège n'a pas changé : le **CCG anglais** ne doit pas
    devenir une ligne. Il partage la numérotation et le verso du Carddass, dont
    il est la localisation ; lui donner un onglet séparerait ce qui est un même
    jeu. D'où les deux assertions sur `naruto/en-ccg`, restées intactes.
  */
  it("donne à Naruto ses lignes de jeux distincts, sans en faire une pour le CCG anglais", () => {
    const franchises = catalogueFranchises();
    expect(franchises.map((row) => row.id)).toEqual([
      "pokemon",
      "lorcana",
      "naruto",
      "dragonball",
      "bleach",
      "onepiece",
      "leclerc",
      "yugioh",
      "mtg",
    ]);
    const naruto = franchises.find((row) => row.id === "naruto");
    expect(naruto?.lines.map((line) => line.id)).toEqual([
      "naruto/carddass",
      "naruto/shippuden",
      "naruto/ninja-ranks",
      "naruto/ultra-challenge",
      "naruto/mythos",
      "naruto/cardgame",
      "naruto/kayou",
      "naruto/data-carddass",
    ]);
    const dbs = catalogueFranchiseForPack("dragonball/fw");
    expect(dbs?.id).toBe("dragonball");
    expect(dbs?.lines.map((line) => line.id)).toEqual([
      "dragonball/cg",
      "dragonball/fw",
      "dragonball/lamincards",
      "dragonball/jcc",
      "dragonball/heroes",
    ]);
    const leclerc = catalogueFranchises().find((row) => row.id === "leclerc");
    expect(leclerc?.lines.map((line) => line.id)).toEqual([
      "leclerc/sw15",
      "leclerc/sw16",
      "leclerc/sw17",
      "leclerc/sw18",
      "leclerc/sw19",
      "leclerc/marvel20",
      "leclerc/marvel21",
      "leclerc/marvel22",
      "leclerc/marvel23",
      "leclerc/marvel24",
      "leclerc/disney25",
      "leclerc/disney26",
    ]);
    expect(
      catalogueLineFamilies(leclerc!.lines).map((family) => ({
        id: family.id,
        lines: family.lines.map((line) => line.id),
      })),
    ).toEqual([
      {
        id: "starwars",
        lines: [
          "leclerc/sw15",
          "leclerc/sw16",
          "leclerc/sw17",
          "leclerc/sw18",
          "leclerc/sw19",
        ],
      },
      {
        id: "marvel",
        lines: [
          "leclerc/marvel20",
          "leclerc/marvel21",
          "leclerc/marvel22",
          "leclerc/marvel23",
          "leclerc/marvel24",
        ],
      },
      { id: "disney", lines: ["leclerc/disney25", "leclerc/disney26"] },
    ]);
    expect(catalogueCorpusPack("naruto/en-ccg")).toBe("naruto/carddass");
    expect(cataloguePackInfo("naruto/en-ccg")).toBeNull();
    expect(cataloguePackInfo("naruto/carddass")?.blurbFr).toContain("voisins");
    expect(foilExtractNeedsApk("naruto")).toBe(false);
    expect(foilExtractNeedsApk("dbs-cg")).toBe(false);
    expect(foilExtractNeedsApk("pokemon")).toBe(true);
  });

  it("range les lignes Naruto et Dragon Ball par éditeur pour le select Catalogue", () => {
    const naruto = catalogueFranchises().find((row) => row.id === "naruto")!;
    const dbs = catalogueFranchises().find((row) => row.id === "dragonball")!;
    expect(
      catalogueLineFamilies(naruto.lines).map((family) => ({
        id: family.id,
        lines: family.lines.map((line) => line.id),
      })),
    ).toEqual([
      {
        id: "bandai",
        lines: [
          "naruto/carddass",
          "naruto/shippuden",
          "naruto/cardgame",
          "naruto/data-carddass",
        ],
      },
      {
        id: "panini",
        lines: ["naruto/ninja-ranks", "naruto/ultra-challenge"],
      },
      { id: "cicaboom", lines: ["naruto/mythos"] },
      { id: "kayou", lines: ["naruto/kayou"] },
    ]);
    expect(
      catalogueLineFamilies(dbs.lines).map((family) => ({
        id: family.id,
        lines: family.lines.map((line) => line.id),
      })),
    ).toEqual([
      {
        id: "bandai",
        lines: [
          "dragonball/cg",
          "dragonball/fw",
          "dragonball/jcc",
          "dragonball/heroes",
        ],
      },
      { id: "edibas", lines: ["dragonball/lamincards"] },
    ]);
  });

  it("registers Bleach Soul Card Battle franchise", () => {
    const bleach = catalogueFranchises().find((row) => row.id === "bleach");
    expect(bleach?.lines.map((line) => line.id)).toEqual(["bleach/scb"]);
    expect(resolveCataloguePackId("bleach")).toBe("bleach/scb");
    expect(resolveCataloguePackId("heroes")).toBe("dragonball/heroes");
    expect(resolveCataloguePackId("soulcardbattle")).toBe("bleach/scb");
    // JA + FR only — Score US Bleach TCG is a different game, not EN SCB.
    expect(cataloguePackInfo("bleach/scb")?.catalogueLocales).toEqual([
      "ja",
      "fr",
    ]);
  });

  it("keeps every pack self-describing: markers, empty probes, extract timeouts", () => {
    for (const pack of cataloguePacks()) {
      expect(pack.extractMarkers.length, pack.id).toBeGreaterThan(0);
      expect(pack.emptyUnless.length, pack.id).toBeGreaterThan(0);
      // Registry paths stay relative — foilStatus / foilCatalogSync root them.
      for (const rel of [...pack.extractMarkers, ...pack.emptyUnless]) {
        expect(path.isAbsolute(rel), `${pack.id}:${rel}`).toBe(false);
        expect(rel, `${pack.id}:${rel}`).not.toMatch(/^\.{2}([/\\]|$)/);
      }
      expect(pack.extract.timeoutMs, pack.id).toBeGreaterThan(0);
      expect(
        cataloguePackForExtractTarget(pack.extractTarget)?.id,
        pack.extractTarget,
      ).toBe(pack.id);
    }
  });

  it("declares the Pokémon-specific extract bits on the pack, not the runner", () => {
    const pokemon = cataloguePackInfo("pokemon")!;
    expect(pokemon.extract.timeoutMs).toBe(CATALOGUE_EXTRACT_TIMEOUT_MS);
    expect(pokemon.extract.timeoutMsByScope?.catalogue).toBe(
      CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
    );
    // L'après-extraction (cache des noms de foil) est un crochet du pack.
    expect(cataloguePackServerHooks("pokemon").afterExtract).toBeTypeOf(
      "function",
    );

    const masters = cataloguePackInfo("dragonball/cg")!;
    expect(masters.extract.timeoutMs).toBe(
      CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
    );
    // Static preludes live on the descriptor; dynamic packs keep none.
    expect(masters.extract.prelude?.some((l) => /TCG Arena/i.test(l))).toBe(
      true,
    );
    expect(
      cataloguePackInfo("naruto/carddass")!.extract.prelude?.some((l) =>
        /Storm 3/i.test(l),
      ),
    ).toBe(true);
    expect(pokemon.extract.prelude).toBeUndefined();
    expect(cataloguePackInfo("lorcana")!.extract.prelude).toBeUndefined();
  });

  it("limits foil meta / APK lab to Pokémon and Lorcana", () => {
    expect(
      cataloguePacks()
        .filter((pack) => pack.hasFoilMeta)
        .map((pack) => pack.id),
    ).toEqual(["pokemon", "lorcana"]);
  });

  it("resolves legacy extract-target aliases through the pack resolver", () => {
    expect(resolveCataloguePackId("naruto-cacg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("naruto-en-ccg")).toBe("naruto/carddass");
    expect(resolveCataloguePackId("masters")).toBe("dragonball/cg");
    expect(resolveCataloguePackId("fusion-world")).toBe("dragonball/fw");
    expect(resolveCataloguePackId("ninja-ranks")).toBe("naruto/ninja-ranks");
    expect(resolveCataloguePackId("ultra-challenge")).toBe(
      "naruto/ultra-challenge",
    );
  });

  it("splits Carddass NI/TE from EN CCG N/J/M — s1 is not enough", () => {
    expect(narutoCatalogueLineForCard("ni001", "s1")).toBe("carddass-fr");
    expect(narutoCatalogueLineForCard("n001", "s1")).toBe("en-ccg");
    expect(narutoCatalogueLineForCard("n1621", "s28")).toBe("en-ccg");
    expect(narutoCatalogueLineForCard("j1002", "s28")).toBe("en-ccg");
    expect(narutoCatalogueLineForCard("jus0088", "s6")).toBe("en-ccg");
    expect(
      narutoCatalogueLineForSealed({
        slug: "booster-s1",
        setCode: "s1",
        lang: "FR",
      }),
    ).toBe("carddass-fr");
    expect(
      narutoCatalogueLineForSealed({
        slug: "display-s28",
        setCode: "s28",
        lang: "EN",
      }),
    ).toBe("en-ccg");
    expect(
      narutoCatalogueLineForSealed({ slug: "display-s13", setCode: "s13" }),
    ).toBe("en-ccg");
    expect(
      narutoCatalogueLineForSealed({
        slug: "display-s1-it",
        setCode: "s1",
        lang: "IT",
      }),
    ).toBe("carddass-fr");
    expect(
      narutoCatalogueLineForSealed({
        slug: "booster-vol5-jp",
        setCode: "maki5",
        lang: "JA",
      }),
    ).toBe("carddass-fr");
  });

  it("keeps Catalogue pack helpers free of node: (admin client bundle)", () => {
    const files = [
      "src/lib/admin/cataloguePacks.ts",
      "src/providers/naruto/narutocarddass/packs.ts",
    ];
    for (const rel of files) {
      const src = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(`${rel}\n${src}`).not.toMatch(/from ["']node:/);
    }
  });

  it("forces all scope when pack has no foil effects", () => {
    const ranks = cataloguePackInfo("naruto/ninja-ranks")!;
    expect(ranks.hasFoilEffects).toBe(false);
    expect(resolveCatalogueScope("sealed", ranks)).toBe("sealed");
    expect(resolveCatalogueScope("foils", ranks)).toBe("all");
    expect(resolveCatalogueScope(null, ranks)).toBe("all");
  });

  it("offers a render playroom on Carddass (house foil + sealed bags)", () => {
    const carddass = cataloguePackInfo("naruto/carddass")!;
    expect(carddass.hasFoilEffects).toBe(true);
    expect(resolveCatalogueScope(null, carddass)).toBe("foils");
    expect(resolveCatalogueScope("rendu", carddass)).toBe("foils");
    expect(resolveCatalogueScope("render", carddass)).toBe("foils");
    expect(resolveCatalogueScope("all", carddass)).toBe("all");
    expect(resolveCatalogueScope("sealed", carddass)).toBe("sealed");
    expect(resolveCatalogueScope("documents", carddass)).toBe("documents");
    expect(resolveCatalogueScope("docs", carddass)).toBe("documents");
    expect(resolveCatalogueScope("stories", carddass)).toBe("stories");
    expect(resolveCatalogueScope("saviez", carddass)).toBe("stories");
  });

  it("carddass refuses cross-lang face borrow (FR≠EN≠JA)", () => {
    const naruto = cataloguePackInfo("naruto/carddass")!;
    expect(naruto.localeArt?.bestFaceAcrossLocales).toBe(false);
    // Inventing fr/en/ja/it shells made EN-only CCG cards look « sans nom ».
    expect(naruto.catalogueLocales).toBeUndefined();
    expect(naruto.browseLocales).toEqual(
      expect.arrayContaining(["fr", "en", "it", "ja"]),
    );
    expect(naruto.expandLocales).toBe(true);
    expect(naruto.foilAwareBrowse).toBe(true);
    expect(naruto.unifiedCatalogueBacks).toBe(true);
    expect(naruto.cardboardPrintedRules).toBe("naruto-carddass");
    expect(naruto.gatePromoLocaleTiles).toBe(true);
  });

  it("CCG S11 FR garde Coleka — pas de Drive EN ; Carddass NI-100 garde carddass.fr", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s11-n0100": {
          set: "ninja",
          card: "n0100",
          langs: {
            fr: {
              name: "Hayate Gekkô",
              art: "art.coleka.webp",
              artW: 1073,
              artH: 1500,
            },
            en: {
              name: "Hayate Gekko",
              art: "art.drive.webp",
              artW: 750,
              artH: 1050,
            },
          },
        },
        "naruto:s2-ni0100": {
          set: "ninja",
          card: "ni0100",
          langs: {
            fr: { name: "Hayate Gekko", art: "art.carddass.jpg" },
            ja: { name: "月光ハヤテ", art: "art.chitoroshop.jpg" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index, "fr");
    const ccg = rows.find(
      (r) => r.printKey === "naruto:s11-n0100" && r.lang === "fr",
    );
    const carddass = rows.find(
      (r) => r.printKey === "naruto:s2-ni0100" && r.lang === "fr",
    );
    // Admin browse prefers concrete /cards/…/art.* (Affiche SSOT).
    expect(ccg?.artUrl).toMatch(/\/cards\/fr\/s11\/n0100\/art\./);
    expect(ccg?.artLocaleFrom).toBeUndefined();
    expect(carddass?.artUrl).toMatch(/\/cards\/fr\/s2\/ni0100\/art\./);
    expect(carddass?.artLocaleFrom).toBeUndefined();
  });

  it("ne colle pas art.suruga JA sur une tuile FR titrée sans scan (TA-090)", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s2-ta0090": {
          set: "mission",
          card: "ta0090",
          langs: {
            fr: { name: "Le don de la copie" },
            ja: { name: "コピー能力", art: "art.suruga.jpg" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index, "fr");
    const fr = rows.find(
      (r) => r.printKey === "naruto:s2-ta0090" && r.lang === "fr",
    );
    expect(fr?.languageSpecific).toBe(true);
    expect(fr?.artLocaleFrom).toBeUndefined();
    expect(fr?.artUrl ?? "").not.toContain("/ja/");
    expect(fr?.missingArt).toBe(true);
    // Preferred FR must still list the official titled card (awaiting scan).
    expect(
      matchesCataloguePreferredLang(fr!, "fr", {
        expandLocales: true,
        localeAxis: matchesNarutoPreferredLocaleAxis,
      }),
    ).toBe(true);
  });

  it("defaults pokemon/lorcana/kayou to foils", () => {
    const pokemon = cataloguePackInfo("pokemon")!;
    expect(resolveCatalogueScope(null, pokemon)).toBe("foils");
    expect(resolveCatalogueScope("all", pokemon)).toBe("all");
    expect(resolveCatalogueScope("sealed", pokemon)).toBe("sealed");
    expect(
      resolveCatalogueScope(null, cataloguePackInfo("naruto/kayou")!),
    ).toBe("foils");
  });

  it("keeps the sealed tab when switching packs", () => {
    const sealed = new URLSearchParams("pack=pokemon&scope=sealed");
    applyCataloguePackParams(sealed, "naruto/carddass");
    expect(sealed.get("pack")).toBe("naruto/carddass");
    expect(sealed.get("scope")).toBe("sealed");

    const foilsToNaruto = new URLSearchParams("pack=pokemon");
    applyCataloguePackParams(foilsToNaruto, "naruto/carddass");
    // Both packs default to foils — omit scope so the UI keeps that default.
    expect(foilsToNaruto.get("scope")).toBeNull();

    const sealedToPokemon = new URLSearchParams(
      "pack=dragonball/cg&scope=sealed",
    );
    applyCataloguePackParams(sealedToPokemon, "pokemon");
    expect(sealedToPokemon.get("scope")).toBe("sealed");
  });

  it("drops sealed scope on arcade lines with no retail SKUs", () => {
    const dataCarddass = cataloguePackInfo("naruto/data-carddass")!;
    expect(dataCarddass.hasSealedProducts).toBe(false);
    expect(resolveCatalogueScope("sealed", dataCarddass)).toBe("all");

    const params = new URLSearchParams("pack=pokemon&scope=sealed");
    applyCataloguePackParams(params, "naruto/data-carddass");
    expect(params.get("pack")).toBe("naruto/data-carddass");
    expect(params.get("scope")).toBe("all");
  });

  it("deep-links Catalogue jobs onto the pack / extract line", () => {
    expect(adminCatalogueHref("dragonball/cg")).toBe(
      "/admin?tab=catalogue&pack=dragonball%2Fcg&scope=all",
    );
    expect(adminCatalogueHrefForExtractTarget("dbs-cg")).toBe(
      "/admin?tab=catalogue&pack=dragonball%2Fcg&scope=all",
    );
    expect(adminCatalogueHrefForExtractTarget("pokemon")).toContain(
      "pack=pokemon",
    );
    expect(adminCatalogueHrefForExtractTarget("nope")).toBeNull();
  });
});

describe("catalogueCards foil detection", () => {
  it("detects mask / etch / variant foil assets", () => {
    expect(langFilesHaveFoil({ art: "art.webp" })).toBe(false);
    expect(langFilesHaveFoil({ art: "art.webp", mask: "mask.webp" })).toBe(
      true,
    );
    expect(
      langFilesHaveFoil({
        art: "art.webp",
        variants: { ph: { mask: "mask-ph.webp" } },
      }),
    ).toBe(true);
    expect(
      entryHasFoil({
        set: "s1",
        card: "001",
        langs: {
          fr: { art: "art.jpg" },
          en: { art: "a.webp", etch: "e.webp" },
        },
      }),
    ).toBe(true);
  });
});

describe("Naruto catalogue lines", () => {
  it("puts NI and N in the same Carddass grid, one tile per locale", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s1-ni001": {
          set: "s1",
          card: "ni001",
          name: "Naruto Uzumaki",
          langs: {
            fr: { art: "art.jpg", name: "Naruto Uzumaki" },
            ja: { name: "うずまきナルト" },
          },
        },
        "naruto:s1-n001": {
          set: "s1",
          card: "n001",
          name: "Naruto Uzumaki",
          langs: { en: { art: "art.jpg" } },
        },
        "naruto:s28-n1621": {
          set: "s28",
          card: "n1621",
          name: "Kisame",
          langs: {
            en: { art: "art.jpg", name: "Kisame Hoshigaki" },
            fr: { art: "art.jpg", name: "Kisame Hoshigaki" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    // Expand = langs present on the print; JA never pastes a FR retail face.
    expect(
      rows
        .filter((row) => row.card === "ni001")
        .map((row) => `${row.card}:${row.lang}`),
    ).toEqual(["ni001:fr", "ni001:ja"]);
    expect(
      rows.find((row) => row.card === "ni001" && row.lang === "ja")?.name,
    ).toBe("うずまきナルト");
    const jaNi = rows.find((row) => row.card === "ni001" && row.lang === "ja");
    // Disk resolve may mint a JA-scoped URL; never paste FR art onto the JA tile.
    expect(jaNi?.artLocaleFrom).toBeUndefined();
    expect(jaNi?.artFallbackFrom).toBeUndefined();
    if (jaNi?.artUrl) {
      expect(jaNi.artUrl).toMatch(/\/cards\/ja\//);
      expect(jaNi.artUrl).not.toMatch(/\/cards\/fr\//);
    } else {
      expect(jaNi?.missingArt).toBe(true);
    }
    expect(
      rows.find((row) => row.card === "n1621" && row.lang === "en")?.artUrl,
    ).toMatch(/\/cards\/en\/s28\/n1621\/art\./);
    expect(rows.some((row) => row.card === "n001" && row.lang === "en")).toBe(
      true,
    );
  });

  it("keeps each CCG membership tile — no S8/S15 label concat", () => {
    /*
      N-261 / C-032 reprints across S8/S11/S15 stay set-scoped. Admin must not
      collapse onto a `ccg` band or rewrite labels as `S8/S15 · …`.
    */
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s8-n0261": {
          set: "ninja",
          card: "n0261",
          name: "Mikoto Uchiha",
          langs: {
            en: { name: "Mikoto Uchiha", art: "art.en.webp" },
            fr: { art: "art.fr.webp" },
          },
        },
        "naruto:s11-n0261": {
          set: "ninja",
          card: "n0261",
          name: "Mikoto Uchiwa",
          langs: {
            en: { name: "Mikoto Uchiha", art: "art.en.webp" },
            fr: { name: "Mikoto Uchiwa", art: "art.fr.webp" },
          },
        },
        "naruto:s15-n0261": {
          set: "ninja",
          card: "n0261",
          name: "Mikoto Uchiha",
          langs: {
            en: { name: "Mikoto Uchiha", art: "art.en.webp" },
            fr: { art: "art.fr.webp" },
          },
        },
        "naruto:s8-c0032": {
          set: "client",
          card: "c0032",
          langs: { en: { name: "Teyaki Uchiha", art: "art.webp" } },
        },
        "naruto:s15-c0032": {
          set: "client",
          card: "c0032",
          langs: { en: { name: "Teyaki Uchiha", art: "art.webp" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const fr = rows.filter(
      (row) => /n0261/i.test(row.card) && row.lang === "fr",
    );
    expect(fr.map((row) => row.printKey).sort()).toEqual([
      "naruto:s11-n0261",
      "naruto:s15-n0261",
      "naruto:s8-n0261",
    ]);
    expect(fr.find((row) => row.printKey === "naruto:s11-n0261")?.name).toBe(
      "Mikoto Uchiwa",
    );
    expect(fr.every((row) => !row.label.includes("/"))).toBe(true);

    const enC = rows.filter(
      (row) => /c0032/i.test(row.card) && row.lang === "en",
    );
    expect(enC.map((row) => row.printKey).sort()).toEqual([
      "naruto:s15-c0032",
      "naruto:s8-c0032",
    ]);
    expect(enC.map((row) => row.label).sort()).toEqual([
      "S15 · C-032 — Teyaki Uchiha",
      "S8 · C-032 — Teyaki Uchiha",
    ]);
  });

  it("keeps each FR series membership; collapses JA onto 巻", () => {
    /*
      Set-scoped minting lists NI-009 on s1+s3+s4+maki1. FR checklist needs
      every series slot; JA stays one 巻ノ tile.
    */
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:maki1-ni0009": {
          set: "ninja",
          card: "ni0009",
          langs: { fr: { art: "art.jpg" }, ja: { name: "ミズキ" } },
        },
        "naruto:s1-ni0009": {
          set: "ninja",
          card: "ni0009",
          name: "Mizuki",
          langs: {
            fr: { art: "art.jpg", name: "Mizuki" },
            ja: { name: "ミズキ" },
          },
        },
        "naruto:s3-ni0009": {
          set: "ninja",
          card: "ni0009",
          name: "Mizuki",
          langs: { fr: { art: "art.jpg", name: "Mizuki" } },
        },
        "naruto:s4-ni0009": {
          set: "ninja",
          card: "ni0009",
          name: "Mizuki",
          langs: { fr: { art: "art.jpg", name: "Mizuki" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const fr = rows.filter(
      (row) => /ni0*009/i.test(row.card) && row.lang === "fr",
    );
    expect(fr.map((row) => row.printKey).sort()).toEqual([
      "naruto:s1-ni0009",
      "naruto:s3-ni0009",
      "naruto:s4-ni0009",
    ]);
    expect(
      fr.find((row) => row.printKey === "naruto:s1-ni0009")?.appearanceSets,
    ).toEqual(["s1"]);
    expect(
      fr.find((row) => row.printKey === "naruto:s3-ni0009")?.appearanceSets,
    ).toEqual(["s3"]);
    expect(
      fr.find((row) => row.printKey === "naruto:s4-ni0009")?.appearanceSets,
    ).toEqual(["s4"]);
    const ja = rows.filter(
      (row) => /ni0*009/i.test(row.card) && row.lang === "ja",
    );
    expect(ja).toHaveLength(1);
    expect(ja[0]?.printKey).toBe("naruto:maki1-ni0009");
    expect(ja[0]?.label).toBe("巻1 · 忍-9 — ミズキ");
    expect(ja[0]?.appearanceSets).toEqual(["maki1", "s1"]);

    // Same model for CL-001 (S1 + 巻3): FR keeps the EU face, JA the 巻ノ.
    const clIndex = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:maki3-cl0001": {
          set: "character",
          card: "cl0001",
          langs: { ja: { name: "イナリ" }, fr: { art: "art.jpg" } },
        },
        "naruto:s1-cl0001": {
          set: "character",
          card: "cl0001",
          name: "Inari",
          langs: {
            fr: { art: "art.jpg", name: "Inari" },
            ja: { name: "イナリ" },
          },
        },
      },
    };
    const clRows = buildCatalogueCardRows("naruto/carddass", clIndex);
    const clFr = clRows.find((r) => r.card === "cl0001" && r.lang === "fr");
    const clJa = clRows.find((r) => r.card === "cl0001" && r.lang === "ja");
    expect(clFr?.printKey).toBe("naruto:s1-cl0001");
    expect(clFr?.label).toMatch(/^S1 · CL-001/);
    expect(clJa?.printKey).toBe("naruto:maki3-cl0001");
    expect(clJa?.label).toMatch(/^巻3 ·/);
    expect(clFr?.appearanceSets).toEqual(["s1"]);
    expect(clJa?.appearanceSets).toEqual(["maki3", "s1"]);
  });

  it("does not invent FR browse tiles from Japanese volume printKeys alone", () => {
    /*
      Shared FR disk art often lands on maki* assets. Without an EU sN sibling,
      that must not create a preferred-lang FR tile (JA catalogue contamination).
    */
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:maki5-ni0999": {
          set: "ninja",
          card: "ni0999",
          langs: {
            ja: { name: "テスト", art: "art.suruga.jpg" },
            fr: { art: "art.carddass.jpg" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    expect(rows.filter((row) => row.lang === "fr")).toHaveLength(0);
    const ja = rows.filter((row) => row.lang === "ja");
    expect(ja).toHaveLength(1);
    expect(ja[0]?.printKey).toBe("naruto:maki5-ni0999");
    expect(ja[0]?.name).toBe("テスト");
  });

  it("keeps EN-only CCG series out of preferred FR", () => {
    const row = {
      printKey: "naruto:s10-n0361",
      set: "ninja",
      card: "n0361",
      lang: "fr",
      artUrl: "/x.jpg",
      label: "S10 · N-361",
      languageSpecific: false,
      appearanceSets: ["s10"],
      hasFoil: false,
    };
    expect(
      matchesCataloguePreferredLang(row, "fr", {
        expandLocales: true,
        localeAxis: matchesNarutoPreferredLocaleAxis,
      }),
    ).toBe(false);
    expect(
      matchesCataloguePreferredLang(
        {
          ...row,
          printKey: "naruto:s1-ni0001",
          appearanceSets: ["s1"],
          card: "ni0001",
        },
        "fr",
        { expandLocales: true, localeAxis: matchesNarutoPreferredLocaleAxis },
      ),
    ).toBe(true);
  });

  it("preferred FR: Carddass NI-013 oui, CCG N-013 S1 non (pas de double Hokage)", () => {
    const opts = {
      expandLocales: true,
      localeAxis: matchesNarutoPreferredLocaleAxis,
    } as const;
    expect(
      matchesCataloguePreferredLang(
        {
          printKey: "naruto:s1-ni0013",
          set: "s1",
          card: "ni0013",
          lang: "fr",
          artUrl: "/fr/ni0013.jpg",
          label: "S1 · NI-013 — Hokage le 3e",
          languageSpecific: true,
          appearanceSets: ["s1"],
          hasFoil: false,
        },
        "fr",
        opts,
      ),
    ).toBe(true);
    expect(
      matchesCataloguePreferredLang(
        {
          printKey: "naruto:s1-n0013",
          set: "s1",
          card: "n0013",
          lang: "fr",
          artUrl: "/fr/n0013.webp",
          label: "S1 · N-013 — 3e Hokage",
          languageSpecific: true,
          appearanceSets: ["s1"],
          hasFoil: false,
        },
        "fr",
        opts,
      ),
    ).toBe(false);
    // Late CCG with Coleka FR may stay under preferred FR.
    expect(
      matchesCataloguePreferredLang(
        {
          printKey: "naruto:s11-n0013",
          set: "s11",
          card: "n0013",
          lang: "fr",
          artUrl: "/fr/n0013.webp",
          label: "S11 · N-013 — 3e Hokage",
          languageSpecific: true,
          appearanceSets: ["s11"],
          hasFoil: false,
        },
        "fr",
        opts,
      ),
    ).toBe(true);
  });

  it("does not contaminate preferred JA with EU-only FR/EN shells", async () => {
    /*
      Hung JA shop art on an sN key (no 巻ノ membership) must not appear in the
      preferred-lang JA grid — mirror of FR-on-maki contamination.
    */
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s1-ni0200": {
          set: "ninja",
          card: "ni0200",
          langs: {
            fr: { name: "Shikamaru", art: "art.jpg" },
            en: { name: "Shikamaru", art: "art.jpg" },
            ja: { art: "art.suruga.jpg" },
          },
        },
        "naruto:maki1-ni0009": {
          set: "ninja",
          card: "ni0009",
          langs: { ja: { name: "ミズキ", art: "art.suruga.jpg" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    expect(
      matchesCataloguePreferredLang(
        rows.find((r) => r.card === "ni0200" && r.lang === "ja")!,
        "ja",
        { expandLocales: true, localeAxis: matchesNarutoPreferredLocaleAxis },
      ),
    ).toBe(false);
    expect(
      matchesCataloguePreferredLang(
        rows.find((r) => r.card === "ni0009" && r.lang === "ja")!,
        "ja",
        { expandLocales: true, localeAxis: matchesNarutoPreferredLocaleAxis },
      ),
    ).toBe(true);
  });

  it("does not show a borrowed sibling name on a locale tile", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ni-0020": {
          set: "ninja",
          card: "ni0020",
          name: "Sasuke Uchiwa",
          langs: {
            fr: { art: "art.jpg", name: "Sasuke Uchiwa" },
            ja: { name: "うちはサスケ" },
            it: {
              art: "art.jpg",
              name: "うちはサスケ",
              nameLocaleFrom: "ja",
            },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const it = rows.find((row) => row.card === "ni0020" && row.lang === "it");
    expect(it?.name).toBeUndefined();
    expect(it?.nameLocaleFrom).toBeUndefined();
    expect(it?.label).toBe("NI-020");
  });

  it("keeps unprinted S6 FR in the catalogue and marks it", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s6-ni0255": {
          set: "s6",
          card: "ni0255",
          name: "Pré-prod S6",
          langs: { fr: { art: "art.jpg", printed: false } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.printed).toBe(false);
    // Synthetic index art without disk bytes → honest missingArt (no 404 URL).
    if (rows[0]?.artUrl) {
      expect(rows[0].artUrl).toMatch(/\/(cards|prints)\//);
    } else {
      expect(rows[0]?.missingArt).toBe(true);
    }
  });

  it("lists PS1 bonus prints in JA only — no FR tile", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s1-ni0001-ps": {
          set: "s1",
          card: "ni0001-ps",
          name: "うずまきナルト",
          langs: {
            fr: { name: "Naruto Uzumaki" },
            it: { name: "Naruto Uzumaki" },
            ja: {
              name: "うずまきナルト",
              art: "art.reconstructed.webp",
              thumb: "thumb.jpg",
            },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    expect(rows.map((r) => r.lang)).toEqual(["ja"]);
    if (rows[0]?.artUrl) {
      // Disk art under JA card folder (ps grouping on disk id when present).
      expect(rows[0].artUrl).toMatch(/\/cards\/ja\//);
      expect(rows[0].artUrl).toMatch(/ni0001/);
    } else {
      expect(rows[0]?.missingArt).toBe(true);
    }
    expect(rows[0]?.artLocaleFrom).toBeUndefined();
  });

  it("hides bare JA when both -a and -b exist (巻ノ doubles), keeps FR bare", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:te-0259": {
          set: "s6",
          card: "te0259",
          name: "Les mille oiseaux",
          langs: {
            fr: { art: "art.carddass.jpg", name: "Les mille oiseaux" },
            ja: { art: "art.suruga.jpg", name: "千鳥" },
          },
        },
        "naruto:te-0259-a": {
          set: "maki13",
          card: "te0259-a",
          langs: { ja: { art: "art.suruga.jpg", name: "千鳥" } },
        },
        "naruto:te-0259-b": {
          set: "maki13",
          card: "te0259-b",
          langs: { ja: { art: "art.suruga.jpg", name: "千鳥" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const te259 = rows.filter((row) => row.card.startsWith("te0259"));
    expect(te259.map((row) => `${row.card}:${row.lang}`).sort()).toEqual([
      "te0259-a:ja",
      "te0259-b:ja",
      "te0259:fr",
    ]);
  });

  it("keeps bare + -a when there is no -b (雪姫), and keeps bare JA", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ni-0001": {
          set: "s1",
          card: "ni0001",
          langs: {
            fr: { art: "art.jpg", name: "Naruto Uzumaki" },
            ja: { art: "art.suruga.jpg", name: "うずまきナルト" },
          },
        },
        "naruto:ni-0001-a": {
          set: "promo",
          card: "ni0001-a",
          langs: { ja: { art: "art.suruga.jpg", name: "うずまきナルト" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const ni1 = rows.filter((row) => row.card.startsWith("ni0001"));
    expect(ni1.map((row) => `${row.card}:${row.lang}`).sort()).toEqual([
      "ni0001-a:ja",
      "ni0001:fr",
      "ni0001:ja",
    ]);
  });

  it("keeps S6 FR unprinted as its own printKey; borrows S5→S1 face until owned", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s1-ni0064": {
          set: "s1",
          card: "ni0064",
          name: "Kakashi Hatake",
          langs: {
            fr: { name: "Kakashi Hatake", art: "art.jpg" },
            it: { name: "Kakashi Hatake" },
          },
        },
        "naruto:s6-ni0064": {
          set: "s6",
          card: "ni0064",
          name: "qui",
          langs: { fr: { name: "qui", printed: false } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const fr = rows.filter((row) => row.lang === "fr");
    const retail = fr.find((row) => row.printKey.includes("s1"));
    const s6 = fr.find((row) => row.printKey.includes("s6"));
    expect(retail?.name).toBe("Kakashi Hatake");
    expect(retail?.artFallbackFrom).toBeUndefined();
    expect(s6?.printed).toBe(false);
    expect(s6?.printKey).not.toBe(retail?.printKey);
    // Live disk may supply S5→S1 borrow; donor tracked, bytes under cards/.
    if (s6?.artUrl) {
      expect(s6.artUrl).toMatch(/\/cards\/fr\/.+\/ni0*64/);
      expect(s6.artFallbackFrom).toMatch(/s[1-5]-ni0*64/);
    } else {
      expect(s6?.missingArt).toBe(true);
    }
  });

  it("keeps distinct S1/S3 printKeys; S3 soft-borrows S1 for browse only", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s1-ni0009": {
          set: "s1",
          card: "ni0009",
          name: "Mizuki",
          langs: { fr: { art: "art.jpg", name: "Mizuki" } },
        },
        "naruto:s3-ni0009": {
          set: "s3",
          card: "ni0009",
          langs: { fr: {} },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const fr = rows.filter((row) => row.lang === "fr");
    expect(fr).toHaveLength(2);
    const s1 = fr.find((row) => row.printKey === "naruto:s1-ni0009");
    const s3 = fr.find((row) => row.printKey === "naruto:s3-ni0009");
    expect(s1?.artFallbackFrom).toBeUndefined();
    expect(s3?.artFallbackFrom).toBe("naruto:s1-ni0009");
    expect(s3?.missingArt).toBeFalsy();
  });

  it("allows S2–S5 soft-borrow among peers before materialize", () => {
    // Live disk: ni0063 has FR art under s3 only (Carddass resolve is disk-scoped).
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s3-ni0063": {
          set: "s3",
          card: "ni0063",
          name: "PeerBorrow",
          langs: { fr: { art: "art.jpg", name: "PeerBorrow" } },
        },
        "naruto:s4-ni0063": {
          set: "s4",
          card: "ni0063",
          langs: { fr: {} },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const fr = rows.filter((row) => row.lang === "fr");
    const s4 = fr.find((row) => row.printKey === "naruto:s4-ni0063");
    expect(s4?.artFallbackFrom).toBe("naruto:s3-ni0063");
  });

  it("live S2 starter reprints soft-borrow S1 faces for browse", () => {
    clearCarddassCatalogueBrowseCache();
    const rows = buildCarddassCatalogueBrowseRows() ?? [];
    const fr = rows.filter((row) => row.lang === "fr");
    const s1 = fr.find((row) => row.printKey === "naruto:s1-ni0008");
    const s2 = fr.find((row) => row.printKey === "naruto:s2-ni0008");
    expect(s1?.artFallbackFrom).toBeUndefined();
    expect(s1?.artUrl).toBeTruthy();
    expect(s2).toBeTruthy();
    // Role URLs are printKey-scoped (no `/fr/s2/` path). Soft-borrow is
    // signalled only via `artFallbackFrom` when the resolver used a donor.
    if (s2?.artFallbackFrom) {
      expect(s2.artFallbackFrom).toMatch(/s1-ni0*8/);
    } else {
      expect(s2?.artUrl).toBeTruthy();
    }
  }, 120_000);

  it("live FR admin covers every FR checklist printKey", async () => {
    clearCarddassCatalogueBrowseCache();
    resetCatalogueCardsCache();
    const adminKeys = new Set<string>();
    for (let offset = 0; ; offset += 1000) {
      const page = await listCatalogueCards({
        pack: "naruto/carddass",
        preferLang: "fr",
        locales: "preferred",
        offset,
        limit: 1000,
      });
      for (const card of page.cards) {
        if (card.kind === "pack-back" || card.kind === "set-back") continue;
        adminKeys.add(card.printKey);
      }
      if (
        page.cards.length < 1000 ||
        offset + page.cards.length >= page.total
      ) {
        break;
      }
    }
    const missing: string[] = [];
    for (const set of listNarutoPrintSets("fr")) {
      if (!/^(s\d+|promo)$/.test(set.id)) continue;
      for (const row of listNarutoSetPrints({
        setId: set.id,
        language: "fr",
      })) {
        if (!adminKeys.has(row.printKey)) missing.push(row.printKey);
      }
    }
    expect(missing).toEqual([]);
  }, 120_000);
});

describe("same-number art fallback (Naruto)", () => {
  it("normalizes collector keys", () => {
    expect(catalogueCollectorKey("ni024")).toBe("ni:0024");
    expect(catalogueCollectorKey("n024")).toBe("n:0024");
    expect(catalogueCollectorKey("TE-030-cdf")).toBe("te:0030");
    expect(catalogueCollectorKey("te030-cdf")).toBe("te:0030");
    expect(catalogueCollectorKey("j001")).toBe("j:0001");
    expect(catalogueCollectorKey("ta081")).toBe("ta:0081");
    expect(catalogueCollectorKey("M-081")).toBe("m:0081");
    expect(catalogueCollectorKey("n1621")).toBe("n:1621");
    expect(catalogueCollectorKey("j1002")).toBe("j:1002");
  });

  it("lines FR / EN printings of the same number, ignoring series", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s7-n001": {
          set: "s7",
          card: "n001",
          name: "Naruto Uzumaki",
          langs: { en: { art: "art.jpg" } },
        },
        "naruto:s1-ni001": {
          set: "s1",
          card: "ni001",
          name: "Naruto Uzumaki",
          langs: { fr: { art: "art.jpg" } },
        },
        "naruto:s1-te001": {
          set: "s1",
          card: "te001",
          name: "Kunai",
          langs: { fr: { art: "art.jpg" } },
        },
        "naruto:s7-j001": {
          set: "s7",
          card: "j001",
          name: "Kunai",
          langs: { en: { art: "art.jpg" } },
        },
        "naruto:s2-ta081": {
          set: "s2",
          card: "ta081",
          name: "Livre de la Terre",
          langs: { fr: { art: "art.jpg" } },
        },
        "naruto:s2-m081": {
          set: "s2",
          card: "m081",
          name: "Earth Scroll",
          langs: { en: { art: "art.jpg" } },
        },
      },
    };
    const rows = mergeNarutoCatalogueFaces(
      buildCatalogueCardRows("naruto/carddass", index),
    ).filter((row) => row.lang === "fr" || row.lang === "en");
    // Prefer the locale that holds the name/art for each print (dedupe shells).
    const byCard = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const prev = byCard.get(row.card);
      if (!prev || (row.name && !prev.name) || (row.artUrl && !prev.artUrl)) {
        byCard.set(row.card, row);
      }
    }
    expect([...byCard.keys()]).toEqual([
      "ni001",
      "n001",
      "te001",
      "j001",
      "ta081",
      "m081",
    ]);
    expect(byCard.get("ni001")?.label).toMatch(/^S1 · NI-001/);
    expect(byCard.get("n001")?.label).toMatch(/^S7 · N-001/);
  });

  it("does not paint a retail tile with promo art (TE-107 ≠ PR術-107)", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s3-te0107": {
          set: "jutsu",
          card: "te0107",
          name: "L'assassinat silencieux",
          langs: {
            fr: { name: "L'assassinat silencieux", art: "art.carddass.jpg" },
            ja: { name: "無音殺人者" },
          },
        },
        "naruto:promo-te0107": {
          set: "jutsu",
          card: "te0107-promo",
          name: "L'assassinat silencieux",
          langs: {
            fr: { name: "L'assassinat silencieux" },
            ja: {
              name: "無音殺人術 （サイレントキリング）",
              art: "art.ebay.webp",
            },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const retailJa = rows.find(
      (r) => r.printKey === "naruto:s3-te0107" && r.lang === "ja",
    );
    const promoJa = rows.find(
      (r) => r.printKey === "naruto:promo-te0107" && r.lang === "ja",
    );
    const promoFr = rows.find(
      (r) => r.printKey === "naruto:promo-te0107" && r.lang === "fr",
    );
    // Index has no JA art on retail; live disk may still own / borrow a face.
    if (!retailJa?.artUrl) {
      expect(retailJa?.missingArt).toBe(true);
    }
    // Must not borrow *from* the promo stub onto retail.
    expect(retailJa?.artFallbackFrom ?? "").not.toMatch(/promo/i);
    if (promoJa?.artUrl) {
      expect(promoJa.artUrl).toMatch(/\/cards\/ja\/promo\/te0107/);
    }
    // JA-only tourney reprint — not on FR Promo checklist; no invent FR tile.
    expect(promoFr).toBeUndefined();
  });

  it("gives each set-scoped print its own face URL", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s1-cl0005": {
          set: "s1",
          card: "cl0005",
          name: "Zôri",
          langs: { fr: { art: "art.carddass.jpg", name: "Zôri" } },
        },
        "naruto:s2-cl0005": {
          set: "s2",
          card: "cl0005",
          name: "Zôri",
          langs: { fr: { art: "art.carddass.jpg", name: "Zôri" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const s1 = rows.find(
      (r) => r.printKey === "naruto:s1-cl0005" && r.lang === "fr",
    );
    const s2 = rows.find(
      (r) => r.printKey === "naruto:s2-cl0005" && r.lang === "fr",
    );
    // Disk art URLs when bytes resolve; each set folder stays distinct.
    if (s2?.artUrl) {
      expect(s2.artUrl).toMatch(/\/cards\/fr\/s2\/cl0005\/art\./);
    } else {
      expect(s2?.missingArt).toBe(true);
    }
    if (s1?.artUrl) {
      expect(s1.artUrl).toMatch(/\/cards\/fr\/s1\/cl0005\/art\./);
      if (s2?.artUrl) expect(s1.artUrl).not.toBe(s2.artUrl);
    } else {
      expect(s1?.missingArt).toBe(true);
    }
  });

  it("inherits retail face onto promo stub until official art exists", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s1-ni0024": {
          set: "s1",
          card: "ni0024",
          name: "Zabuza Momochi",
          langs: { fr: { art: "art.jpg", thumb: "thumb.jpg" } },
        },
        "naruto:promo-ni0024": {
          set: "promo",
          card: "ni0024-promo",
          name: "Zabuza Momochi",
          rarity: "promo",
          langs: {},
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const promo = rows.find((r) => /promo-ni0*24/i.test(r.printKey));
    const retail = rows.find((r) => /s1-ni0*24/i.test(r.printKey));
    expect(retail?.artUrl).toMatch(/\/cards\/fr\/.+\/ni0*24/);
    expect(promo?.missingArt).toBeUndefined();
    expect(promo?.artFallbackFrom).toMatch(/s1-ni0*24/);
    // Borrowed bytes → same /cards/…/art.* path as retail (Affiche SSOT).
    expect(promo?.artUrl).toBe(retail?.artUrl);
  });

  it("prefers S1 FR retail over JA scan hung on a manga prerelease stub", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ni-0019": {
          set: "ninja",
          card: "ni0019",
          name: "Naruto Uzumaki",
          langs: {
            fr: { name: "Naruto Uzumaki", art: "art.carddass.jpg" },
            ja: { name: "うずまきナルト", art: "art.suruga.jpg" },
          },
        },
        "naruto:ni-0019-prerelease": {
          set: "prerelease",
          card: "ni0019-prerelease",
          name: "Naruto Uzumaki",
          rarity: "prerelease",
          langs: {
            fr: { name: "Naruto Uzumaki" },
            ja: { name: "うずまきナルト", art: "art.suruga.jpg" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index, "fr");
    const retail = rows.find(
      (r) =>
        (r.printKey === "naruto:ni-0019" || /s1-ni0*19$/i.test(r.printKey)) &&
        r.lang === "fr",
    );
    const pre = rows.find(
      (r) =>
        r.printKey.includes("prerelease") &&
        /ni0*19/i.test(r.card) &&
        r.lang === "fr",
    );
    if (retail?.artUrl) {
      expect(retail.artUrl).toMatch(/\/cards\/fr\/.+\/ni0*19/);
    } else {
      expect(retail?.missingArt).toBe(true);
    }
    if (pre?.artUrl) {
      expect(pre.artUrl).toMatch(/\/cards\/fr\//);
      if (retail?.artUrl) expect(pre.artUrl).not.toBe(retail.artUrl);
      if (pre.artFallbackFrom) {
        expect(pre.artFallbackFrom).toMatch(/ni-0*19|s1-ni0*19/);
      }
    } else {
      expect(pre?.missingArt).toBe(true);
    }
    expect(pre?.artLocaleFrom).toBeUndefined();
  });

  it("does not emit JA (or non-FR) tiles for S1 manga prerelease", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:te-0003": {
          set: "jutsu",
          card: "te0003",
          name: "Jutsu de séduction",
          langs: {
            fr: { name: "Jutsu de séduction", art: "art.jpg" },
            ja: { name: "お色気の術", art: "art.ja.jpg" },
          },
        },
        "naruto:te-0003-prerelease": {
          set: "prerelease",
          card: "te0003-prerelease",
          name: "Jutsu de séduction",
          rarity: "prerelease",
          langs: {
            fr: { name: "Jutsu de séduction" },
            ja: { name: "お色気の術" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const pre = rows.filter(
      (r) => r.printKey.includes("prerelease") && /te0*3/i.test(r.card),
    );
    expect(pre.map((r) => r.lang)).toEqual(["fr"]);
    expect(pre[0]?.artUrl).toMatch(/\/(cards|prints)\//);
    if (pre[0]?.artFallbackFrom) {
      expect(pre[0].artFallbackFrom).toMatch(/te-0*3/);
    }
  });

  it("does not pair a tourney reprint with its booster number in the grid", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ni-0063": {
          set: "ninja",
          card: "ni0063",
          name: "Iruka",
          langs: { fr: { art: "art.jpg" } },
        },
        "naruto:ni-0063-promo": {
          set: "ninja",
          card: "ni0063-promo",
          name: "Iruka",
          rarity: "promo",
          langs: { fr: {} },
        },
        "naruto:te-0085": {
          set: "jutsu",
          card: "te0085",
          name: "Naruto furie",
          langs: { fr: { art: "art.jpg" } },
        },
        "naruto:pr-0011": {
          set: "promo",
          card: "pr0011",
          name: "Orochimaru",
          langs: { fr: { art: "art.jpg" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index, "fr")
      .filter((row) => !row.kind || row.kind === "face")
      .filter((row) => row.lang === "fr");
    expect(rows.map((row) => row.label.replace(/ — .*$/, ""))).toEqual([
      "NI-063",
      "TE-085",
      "NI-063 · promo",
      "PR-011",
    ]);
  });

  it("does not inherit across Pokémon set numbers", () => {
    const index = {
      version: 1 as const,
      pack: "pokemon",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "pokemon:sv1-001": {
          set: "sv1",
          card: "001",
          langs: { fr: { art: "art.webp" } },
        },
        "pokemon:sv2-001": {
          set: "sv2",
          card: "001",
          langs: {},
        },
      },
    };
    const rows = buildCatalogueCardRows("pokemon", index);
    const stub = rows.find((r) => r.printKey === "pokemon:sv2-001");
    expect(stub).toBeUndefined();
    expect(
      rows.find((r) => r.printKey === "pokemon:sv1-001")?.artFallbackFrom,
    ).toBeUndefined();
  });

  it("does not invent FR incompletes for Pokémon Live stems without a lang slot", () => {
    const index = {
      version: 1 as const,
      pack: "pokemon",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        bw1_fr_001: {
          set: "bw1",
          card: "001",
          name: "Serpifeu",
          langs: { fr: { art: "art.webp", name: "Serpifeu" } },
        },
        bw1_de_001: {
          set: "bw1",
          card: "001",
          name: "Serpifeu",
          langs: {},
        },
      },
    };
    const rows = buildCatalogueCardRows("pokemon", index, "fr");
    expect(rows.map((r) => r.printKey)).toEqual(["bw1_fr_001"]);
    const incomplete = rows.filter((row) =>
      matchesCatalogueAuditFilter(row, { incompleteOnly: true }),
    );
    expect(incomplete).toEqual([]);
  });

  it("does not double printKey grouping on Lorcana promo disk ids", () => {
    // Export writes card: "1-c1"; appending grouping again 404'd /1-c1-c1/.
    expect(
      catalogueDiskCard("lorcana", "lorcana:1-1-c1", { card: "1-c1" }),
    ).toBe("1-c1");
    expect(
      catalogueDiskCard("lorcana", "lorcana:1-20-p1", { card: "20-p1" }),
    ).toBe("20-p1");
    // 疾風伝: index folder embeds the family (`gaku0038`); printKey alone is `0038`.
    expect(
      catalogueDiskCard("naruto/shippuden", "naruto:gaku-0038", {
        card: "gaku0038",
      }),
    ).toBe("gaku0038");
    const index = {
      version: 1 as const,
      pack: "lorcana",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "lorcana:1-1-c1": {
          set: "1",
          card: "1-c1",
          langs: { en: { art: "art.jpg", name: "Dragon Fire" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("lorcana", index, "en");
    expect(rows[0]?.label).toBe("1 · 1-c1 — Dragon Fire");
    expect(rows[0]?.artUrl).toBe("/assets/lorcana/cards/en/1/1-c1/art.jpg");
  });

  it("Lorcana expandLocales: FR+EN side by side; filter options stay stable", () => {
    expect(cataloguePackInfo("lorcana")?.expandLocales).toBe(true);
    const index = {
      version: 1 as const,
      pack: "lorcana",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "lorcana:1-1": {
          set: "1",
          card: "1",
          langs: {
            fr: { name: "Feu du dragon", art: "art.jpg" },
            en: { name: "Dragon Fire", art: "art.jpg" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("lorcana", index, "en");
    expect(rows.map((row) => row.lang).sort()).toEqual(["en", "fr"]);
    // listCatalogueCards measures locales before preferred-lang filter.
    expect(catalogueAvailableLocales("lorcana", rows)).toEqual(["en", "fr"]);
    const preferredEn = rows.filter((row) =>
      matchesCataloguePreferredLang(row, "en", { expandLocales: true }),
    );
    expect(preferredEn).toHaveLength(1);
    expect(preferredEn[0]?.lang).toBe("en");
    expect(preferredEn[0]?.name).toBe("Dragon Fire");
    // Even after filtering to EN, availableLocales still come from full rows.
    expect(catalogueAvailableLocales("lorcana", rows)).toEqual(["en", "fr"]);
  });

  it("prefers local art over a remote Bandai artUrl", () => {
    const index = {
      version: 1 as const,
      pack: "dragonball/cg",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "dbscg:bt1-001": {
          set: "bt1",
          card: "001",
          name: "Champa",
          langs: {
            fr: {
              art: "art.webp",
              artUrl:
                "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
            },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("dragonball/cg", index);
    expect(rows[0]?.artUrl).toBe(
      "/assets/dragonball/cg/cards/fr/bt1/001/art.webp",
    );
  });

  it("shows the English name when preferLang is en, and keeps FR searchable", () => {
    const index = {
      version: 1 as const,
      pack: "dragonball/cg",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "dbscg:bt1-005": {
          set: "bt1",
          card: "005",
          name: "Champa, Dieu de la destruction",
          langs: {
            fr: {
              name: "Champa, Dieu de la destruction",
              art: "art.webp",
            },
            en: {
              name: "God of Destruction Champa",
              art: "art.webp",
            },
          },
        },
      },
    };
    const en = buildCatalogueCardRows("dragonball/cg", index, "en");
    expect(en[0]?.name).toBe("God of Destruction Champa");
    expect(en[0]?.label).toContain("God of Destruction Champa");
    expect(en[0]?.aka).toContain("Champa, Dieu de la destruction");
    const fr = buildCatalogueCardRows("dragonball/cg", index, "fr");
    expect(fr[0]?.name).toBe("Champa, Dieu de la destruction");
    expect(fr[0]?.aka).toContain("God of Destruction Champa");
  });

  it("uses a remote artUrl when the pack stores Bandai faces, not local files", () => {
    const index = {
      version: 1 as const,
      pack: "dragonball/cg",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "dbscg:bt1-001": {
          set: "bt1",
          card: "001",
          name: "Champa",
          langs: {
            fr: {
              artUrl:
                "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
            },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("dragonball/cg", index);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.missingArt).toBeUndefined();
    expect(rows[0]?.artUrl).toBe(
      "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
    );
  });

  it("prefers non-promo donor and matches cdf grouping to base number", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:s3-te030": {
          set: "s3",
          card: "te030",
          langs: { fr: { art: "art.jpg" } },
        },
        "naruto:promo-te030": {
          set: "promo",
          card: "te030",
          langs: { fr: { art: "art.jpg" } },
        },
        "naruto:promo-te030-cdf": {
          set: "promo",
          card: "te030-cdf",
          name: "L'éclair pourfendeur",
          langs: {},
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index);
    const cdf = rows.find(
      (r) => r.printKey.includes("cdf") || /te0*30-cdf/i.test(r.card),
    );
    expect(cdf?.artUrl).toMatch(/\/(cards|prints)\//);
    if (cdf?.artFallbackFrom) {
      expect(cdf.artFallbackFrom).toMatch(/s3-te0*30/);
    }
  });

  it("expands every locale for Ninja Ranks instead of hiding FR behind EN titles", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:nr-0001": {
          set: "nr",
          card: "0001",
          name: "Title Card",
          langs: {
            en: { name: "Title Card", art: "art.inkworks.jpg" },
            fr: { name: "Et voici les ninjas !", art: "art.coleka.webp" },
            it: { art: "art.imadoki.jpg" },
          },
        },
        "naruto:nr-0003": {
          set: "nr",
          card: "0003",
          name: "Group 7 puzzle",
          langs: {
            en: { name: "Group 7 puzzle" },
            fr: {
              name: "Groupe 7 puzzle",
              art: "art.reconstructed.webp",
              artW: 1043,
              artH: 1500,
            },
            it: { art: "art.imadoki.jpg" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "en");
    expect(rows).toHaveLength(6);
    const one = rows.filter((r) => r.printKey === "naruto:nr-0001");
    expect(one.map((r) => r.lang).sort()).toEqual(["en", "fr", "it"]);
    expect(one.find((r) => r.lang === "fr")?.artUrl).toContain("/fr/nr/0001/");
    const threeFr = rows.find(
      (r) => r.printKey === "naruto:nr-0003" && r.lang === "fr",
    );
    expect(threeFr?.missingArt).toBeUndefined();
    expect(threeFr?.artUrl).toContain("/fr/nr/0003/art.reconstructed.webp");
  });

  it("shows every Ninja Ranks locale even when the index has no lang slot yet", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ff-0004": {
          set: "ff",
          card: "0004",
          name: "Sasuke - Naruto",
          langs: {
            en: { name: "Sasuke - Naruto" },
            fr: { art: "art.coleka.webp" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "it");
    const ff4 = rows.filter((r) => r.printKey === "naruto:ff-0004");
    expect(ff4.map((r) => r.lang).sort()).toEqual(["en", "fr", "it"]);
    expect(ff4.find((r) => r.lang === "it")?.artUrl).toContain("/fr/ff/0004/");
    expect(ff4.find((r) => r.lang === "it")?.artLocaleFrom).toBe("fr");
  });

  it("filtre les fiches incomplètes (sans art, sans nom ou verso seul)", () => {
    const index = {
      version: 1 as const,
      pack: "dragonball/cg",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "dbscg:ok": {
          set: "bt1",
          card: "001",
          name: "Champa",
          langs: { fr: { name: "Champa", art: "art.webp" } },
        },
        "dbscg:stub": {
          set: "bt1",
          card: "002",
          name: "Stub",
          langs: { fr: { name: "Stub" } },
        },
        "dbscg:noname": {
          set: "bt1",
          card: "003",
          langs: { fr: { art: "art.webp" } },
        },
      },
    };
    const rows = buildCatalogueCardRows("dragonball/cg", index, "fr");
    const incomplete = rows.filter((row) =>
      matchesCatalogueAuditFilter(row, { incompleteOnly: true }),
    );
    expect(incomplete.map((row) => row.printKey).sort()).toEqual([
      "dbscg:noname",
      "dbscg:stub",
    ]);
    expect(incomplete.every((row) => row.missingArt || !row.name)).toBe(true);

    const missingArt = rows.filter((row) =>
      matchesCatalogueAuditFilter(row, { missingArtOnly: true }),
    );
    expect(missingArt.map((row) => row.printKey)).toEqual(["dbscg:stub"]);

    const missingName = rows.filter((row) =>
      matchesCatalogueAuditFilter(row, { missingNameOnly: true }),
    );
    expect(missingName.map((row) => row.printKey)).toEqual(["dbscg:noname"]);
  });

  it("expose les locales du pack pour le sélecteur admin", async () => {
    expect(cataloguePackInfo("naruto/ninja-ranks")?.catalogueLocales).toEqual([
      "en",
      "fr",
      "it",
    ]);
    expect(
      cataloguePackInfo("dragonball/fw")?.localeArt?.auditAfterLocalResolve,
    ).toBe(true);
    expect(
      cataloguePackInfo("dragonball/cg")?.localeArt?.auditAfterLocalResolve,
    ).toBe(true);
    expect(
      cataloguePackInfo("dragonball/fw")?.localeArt?.bestFaceAcrossLocales,
    ).toBe(false);
    expect(cataloguePackInfo("dragonball/fw")?.catalogueLocales).toEqual([
      "en",
      "ja",
    ]);
    expect(cataloguePackInfo("dragonball/fw")?.hasFoilEffects).toBe(true);
    expect(cataloguePackInfo("onepiece")?.catalogueLocales).toEqual([
      "ja",
      "fr",
      "en",
    ]);
    expect(cataloguePackInfo("naruto/cardgame")?.catalogueLocales).toEqual([
      "ja",
      "fr",
      "en",
    ]);
    expect(
      cataloguePackInfo("naruto/cardgame")?.localeArt?.bestFaceAcrossLocales,
    ).toBe(true);
    expect(cataloguePackInfo("pokemon")?.catalogueLocales).toEqual([
      "ja",
      "fr",
      "en",
    ]);
    expect(cataloguePackInfo("lorcana")?.catalogueLocales).toEqual([
      "en",
      "fr",
    ]);
    expect(cataloguePackInfo("mtg")?.catalogueLocales).toEqual(["en", "fr"]);
    expect(cataloguePackInfo("dragonball/cg")?.catalogueLocales).toEqual([
      "fr",
      "en",
    ]);
    expect(
      cataloguePackInfo("dragonball/lamincards")?.catalogueLocales,
    ).toEqual(["it", "fr"]);
    expect(
      cataloguePackInfo("onepiece")?.localeArt?.bestFaceAcrossLocales,
    ).toBe(true);
    expect(
      cataloguePackInfo("yugioh")?.localeArt?.bestFaceAcrossLocales,
    ).not.toBe(true);
    const listed = await listCatalogueCards({
      pack: "naruto/ninja-ranks",
      limit: 1,
    });
    expect(listed.availableLocales).toEqual(["en", "fr", "it"]);
  });

  it("Pokémon « toutes locales » ignores Live DE/IT/ES/ptbr outside catalogueLocales", () => {
    /*
      Live indexes six langs as separate printKeys. The admin surface is
      ja/fr/en — « Toutes locales » must not count the other CDN langs (they
      inflated « sans prix » while the language dropdown never offered them).
    */
    const base = {
      printKey: "x",
      set: "me5",
      card: "001",
      label: "Tropius",
      name: "Tropius",
      artUrl: "",
      missingArt: false,
      hasFoil: false,
      kind: "face" as const,
    };
    const rows = [
      { ...base, printKey: "me5_fr_001", lang: "fr" },
      { ...base, printKey: "me5_en_001", lang: "en" },
      { ...base, printKey: "me5_de_001", lang: "de" },
      { ...base, printKey: "me5_it_001", lang: "it" },
      { ...base, printKey: "back", lang: "—" },
    ];
    const filtered = restrictRowsToCatalogueLocales(rows, ["ja", "fr", "en"]);
    expect(filtered.map((r) => r.lang)).toEqual(["fr", "en", "—"]);
    expect(cataloguePackInfo("pokemon")?.catalogueLocales).toEqual([
      "ja",
      "fr",
      "en",
    ]);
  });

  it("filtre aussi les dos language-specific (back.ja via packBackUrl)", async () => {
    expect(catalogueBackLangFromTierSlug("ja")).toBe("ja");
    expect(catalogueBackLangFromTierSlug("zh")).toBe("zh");
    expect(catalogueBackLangFromTierSlug("ko")).toBe("ko");
    expect(catalogueBackLangFromTierSlug("hr")).toBe("—");
    const jaBack = {
      printKey: "naruto/shippuden:__pack-back-ja__",
      set: "",
      card: "back",
      lang: "ja",
      artUrl: "/assets/naruto/shippuden/backs/ja",
      hasFoil: false,
      label: "Dos · pack · JA",
      kind: "pack-back" as const,
    };
    const shared = { ...jaBack, lang: "—", kind: "pack-back" as const };
    expect(matchesCataloguePreferredLang(jaBack, "ja")).toBe(true);
    expect(matchesCataloguePreferredLang(jaBack, "fr")).toBe(false);
    expect(matchesCataloguePreferredLang(shared, "fr")).toBe(true);

    const listed = await listCatalogueCards({
      pack: "naruto/shippuden",
      locales: "preferred",
      preferLang: "ja",
      limit: 20,
    });
    const backs = listed.cards.filter((row) => row.kind === "pack-back");
    expect(backs.every((row) => row.lang === "—" || row.lang === "ja")).toBe(
      true,
    );
    // Locale sleeve once — not also as `__pack-back-tier-ja__`.
    expect(
      backs.filter((row) => row.printKey.includes("pack-back")).length,
    ).toBeLessThanOrEqual(1);
    expect(
      backs.some((row) => row.printKey.includes("__pack-back-tier-ja__")),
    ).toBe(false);
  });

  it("ne duplique pas Dos · pack quand back.webp est partagé entre locales", async () => {
    const { resolvePackBackPath } = await import("@/lib/packPaths");
    for (const pack of ["onepiece", "naruto/kayou", "lorcana"] as const) {
      const shared = resolvePackBackPath(pack);
      const en = resolvePackBackPath(pack, "en");
      const ja = resolvePackBackPath(pack, "ja");
      if (!shared) continue;
      // Only assert when EN/JA fall back to the same shared file.
      if (en && en !== shared) continue;
      if (ja && ja !== shared) continue;

      const listed = await listCatalogueCards({
        pack,
        locales: "preferred",
        preferLang: "en",
        limit: 24,
      });
      const localePackBacks = listed.cards.filter(
        (row) =>
          row.kind === "pack-back" &&
          !row.printKey.includes("-tier-") &&
          (row.label === "Dos · pack" ||
            /^Dos · pack · (FR|EN|JA|IT|DE|ES)$/.test(row.label)),
      );
      expect(
        localePackBacks,
        `${pack}: shared back.webp must yield one locale pack-back tile`,
      ).toHaveLength(1);
      expect(localePackBacks[0]?.lang).toBe("—");
      expect(localePackBacks[0]?.label).toBe("Dos · pack");
    }
  });

  it("Mythos missions keep set/lang/card disk paths (not Carddass M-001)", () => {
    expect(cataloguePackInfo("naruto/mythos")?.collectorCardFolder).toBeFalsy();
    expect(
      packFaceAssetUrl(
        "naruto/mythos",
        { set: "ks1", lang: "fr", card: "m1" },
        "art.lorenzone.webp",
      ),
    ).toBe("/assets/naruto/mythos/cards/fr/ks1/m1/art.lorenzone.webp");
    const rows = buildCatalogueCardRows(
      "naruto/mythos",
      {
        version: 1,
        pack: "naruto/mythos",
        generatedAt: "2026-01-01T00:00:00.000Z",
        cards: {
          "mythos:ks1-m1": {
            set: "ks1",
            card: "m1",
            langs: {
              fr: { name: "APPEL DE SOUTIEN", art: "art.lorenzone.webp" },
            },
            name: "APPEL DE SOUTIEN",
            rarity: "Mission",
          },
        },
      },
      "fr",
    );
    expect(rows[0]?.label).toBe("ks1 · m1 — APPEL DE SOUTIEN");
    expect(rows[0]?.artUrl).toContain("/cards/fr/ks1/m1/");
    expect(rows[0]?.missingArt).toBeUndefined();
  });

  it("Mythos distingue 0120 / 0120-a et n'invente pas de coquille EN", () => {
    const rows = buildCatalogueCardRows(
      "naruto/mythos",
      {
        version: 1,
        pack: "naruto/mythos",
        generatedAt: "2026-01-01T00:00:00.000Z",
        cards: {
          "mythos:ks1-0120": {
            set: "ks1",
            card: "0120",
            langs: {
              fr: {
                name: "GAARA – Le Sarcophage de Sable",
                art: "art.lorenzone.webp",
              },
            },
            name: "GAARA – Le Sarcophage de Sable",
            rarity: "R",
          },
          "mythos:ks1-0120-a": {
            set: "ks1",
            card: "0120",
            langs: {
              fr: {
                name: "GAARA – Le Sarcophage de Sable",
                art: "art.lorenzone.webp",
              },
            },
            name: "GAARA – Le Sarcophage de Sable",
            rarity: "R-A",
          },
        },
      },
      "en",
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.lang === "fr")).toBe(true);
    expect(rows.map((row) => row.label)).toEqual([
      "ks1 · 0120 — GAARA – Le Sarcophage de Sable",
      "ks1 · 0120-a — GAARA – Le Sarcophage de Sable",
    ]);
    expect(rows[0]?.artUrl).toContain("/fr/ks1/0120/");
    expect(rows[1]?.artUrl).toContain("/fr/ks1/0120-a/");
  });

  it("Mythos preferred FR liste aussi Shinobi Shiren (SAMPLE EN)", async () => {
    expect(cataloguePackInfo("naruto/mythos")?.catalogueLocales).toEqual([
      "fr",
      "en",
    ]);
    const listed = await listCatalogueCards({
      pack: "naruto/mythos",
      locales: "preferred",
      preferLang: "fr",
      limit: 2000,
    });
    // KS1 (fr) + SS2 (en titles) + pack back — filter used to hide all SS2.
    expect(listed.total).toBeGreaterThan(300);
    expect(
      listed.cards.some((row) => row.printKey.startsWith("mythos:ss2-")),
    ).toBe(true);
    expect(
      listed.cards.some((row) => row.printKey.startsWith("mythos:ks1-")),
    ).toBe(true);
  });

  it("疾風伝 n'expose pas de locale FR (japonais seul)", async () => {
    expect(cataloguePackInfo("naruto/shippuden")?.catalogueLocales).toEqual([
      "ja",
    ]);
    const listed = await listCatalogueCards({
      pack: "naruto/shippuden",
      locales: "preferred",
      preferLang: "fr",
      limit: 5,
    });
    expect(listed.availableLocales).toEqual(["ja"]);
    expect(listed.cards.every((row) => row.lang !== "fr")).toBe(true);
    // UI defaults to FR — coerced to ja via catalogueLocales.
    expect(listed.total).toBeGreaterThan(2);
    expect(listed.cards.some((row) => row.lang === "ja")).toBe(true);
  });

  it("preferred FR n'efface pas les faces neutres ; FW sans localeArt = lang-specific", async () => {
    const fr = await listCatalogueCards({
      pack: "dragonball/fw",
      locales: "preferred",
      preferLang: "fr",
      limit: 5,
    });
    /*
      FW declares en+ja. preferLang `fr` is coerced to `en` (first Latin
      available), so we still see English tiles — not an empty FR invent.
    */
    expect(fr.availableLocales).toEqual(["en", "ja"]);
    expect(fr.total).toBeGreaterThan(100);
    expect(fr.cards.every((row) => row.lang !== "fr")).toBe(true);

    const en = await listCatalogueCards({
      pack: "dragonball/fw",
      locales: "preferred",
      preferLang: "en",
      limit: 1000,
    });
    expect(en.total).toBeGreaterThan(100);
    expect(en.availableLocales).toEqual(["en", "ja"]);
    expect(en.cards.some((row) => row.kind !== "pack-back")).toBe(true);
    /*
      Identity browse emits EN+JA tiles; without languageSpecific the
      preferred filter was a no-op and mixed JA into English.
    */
    const enFaces = en.cards.filter(
      (row) => row.kind !== "pack-back" && row.kind !== "set-back",
    );
    expect(enFaces.length).toBeGreaterThan(0);
    expect(enFaces.every((row) => row.lang === "en")).toBe(true);
    expect(enFaces.every((row) => row.languageSpecific === true)).toBe(true);

    const ja = await listCatalogueCards({
      pack: "dragonball/fw",
      locales: "preferred",
      preferLang: "ja",
      limit: 1000,
    });
    const jaFaces = ja.cards.filter(
      (row) => row.kind !== "pack-back" && row.kind !== "set-back",
    );
    expect(jaFaces.length).toBeGreaterThan(0);
    expect(jaFaces.every((row) => row.lang === "ja")).toBe(true);

    const allLocales = await listCatalogueCards({
      pack: "dragonball/fw",
      locales: "all",
      preferLang: "en",
      limit: 1,
    });
    expect(en.total).toBeLessThan(allLocales.total);
    expect(ja.total).toBeLessThan(allLocales.total);
  });

  it("mesure les locales depuis l'index quand le pack ne les déclare pas", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/carddass",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ni-0001": {
          set: "ni",
          card: "0001",
          name: "Naruto",
          langs: {
            fr: { name: "Naruto", art: "art.webp" },
            en: { name: "Naruto", art: "art.webp" },
            ja: { name: "うずまきナルト", art: "art.webp" },
            it: { art: "art.webp" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/carddass", index, "fr");
    expect(catalogueAvailableLocales("naruto/carddass", rows)).toEqual([
      "en",
      "fr",
      "it",
      "ja",
    ]);
  });

  it("filtre sur la locale préférée pour Ninja Ranks (évite 3× le même libellé)", async () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:sd-0006": {
          set: "sd",
          card: "0006",
          name: "Shikamaru",
          langs: {
            en: { name: "Shikamaru" },
            fr: { art: "art.coleka.webp" },
            it: { art: "art.imadoki.jpg" },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "fr");
    expect(rows).toHaveLength(3);
    const frOnly = rows.filter((r) => r.lang === "fr");
    expect(frOnly).toHaveLength(1);
    expect(frOnly[0]?.printKey).toBe("naruto:sd-0006");
    const listed = await listCatalogueCards({
      pack: "naruto/ninja-ranks",
      locales: "preferred",
      preferLang: "fr",
      limit: 500,
    });
    expect(
      listed.cards.every((r) => r.lang === "fr" || r.kind?.endsWith("-back")),
    ).toBe(true);
  });

  it("emprunte la meilleure face neutre pour une autre locale du même tirage", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:nr-0010": {
          set: "nr",
          card: "0010",
          name: "Ten",
          langs: {
            en: { art: "art.arcadegamecards.jpg", artW: 600, artH: 840 },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "fr");
    const fr = rows.find(
      (r) => r.printKey === "naruto:nr-0010" && r.lang === "fr",
    );
    expect(fr?.artUrl).toContain("/en/nr/0010/");
    expect(fr?.artLocaleFrom).toBe("en");
  });

  it("ne vole pas la face IT d'un tirage language-specific", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:nr-0068": {
          set: "nr",
          card: "0068",
          name: "Second Exam Survivors",
          langs: {
            fr: { name: "Second Examen des survivants" },
            it: { art: "art.imadoki.jpg", artW: 1500, artH: 1068 },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "fr");
    const fr = rows.find(
      (r) => r.printKey === "naruto:nr-0068" && r.lang === "fr",
    );
    expect(fr?.missingArt).toBe(true);
    expect(fr?.artLocaleFrom).toBeUndefined();
    expect(fr?.languageSpecific).toBe(true);
    // Preferred FR must not show the empty FR shell — only IT has the face.
    expect(
      matchesCataloguePreferredLang(fr!, "fr", {
        expandLocales: true,
        hideLanguageSpecificMissingArt: true,
      }),
    ).toBe(false);
    // Carddass-style: titled FR checklist without scan stays visible.
    expect(
      matchesCataloguePreferredLang(fr!, "fr", { expandLocales: true }),
    ).toBe(true);
    const it = rows.find(
      (r) => r.printKey === "naruto:nr-0068" && r.lang === "it",
    )!;
    expect(
      matchesCataloguePreferredLang(it, "it", { expandLocales: true }),
    ).toBe(true);
    expect(
      matchesCataloguePreferredLang(it, "fr", { expandLocales: true }),
    ).toBe(false);
  });

  it("garde une face neutre visible sous chaque langue (preferred)", () => {
    const neutral = {
      printKey: "naruto:nr-0010",
      set: "nr",
      card: "0010",
      lang: "en",
      artUrl: "/x.webp",
      hasFoil: false,
      label: "Ten",
      languageSpecific: false,
    };
    expect(
      matchesCataloguePreferredLang(neutral, "fr", { expandLocales: false }),
    ).toBe(true);
    expect(
      matchesCataloguePreferredLang(
        { ...neutral, lang: "fr", artLocaleFrom: "en" },
        "fr",
        { expandLocales: true },
      ),
    ).toBe(true);
  });

  it("préfère arcade à Coleka pour nr-0044 Gaï FR (reflet)", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:nr-0044": {
          set: "nr",
          card: "0044",
          name: "Guy",
          langs: {
            en: {
              art: "art.arcadegamecards.jpg",
              artW: 748,
              artH: 1032,
              coverProvenance: "catalog",
            },
            fr: {
              name: "Gaï",
              art: "art.coleka.webp",
              artW: 750,
              artH: 1098,
              coverProvenance: "listing_photo",
            },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "fr");
    const fr = rows.find(
      (r) => r.printKey === "naruto:nr-0044" && r.lang === "fr",
    );
    expect(fr?.artUrl).toContain("/en/nr/0044/");
    expect(fr?.artLocaleFrom).toBe("en");
  });

  it("préfère arcade à Coleka pour ff-0006 FR (reflet)", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ff-0006": {
          set: "ff",
          card: "0006",
          name: "Itachi - Sasuke",
          langs: {
            en: {
              art: "art.arcadegamecards.jpg",
              artW: 740,
              artH: 1032,
              coverProvenance: "catalog",
            },
            fr: {
              art: "art.coleka.webp",
              artW: 750,
              artH: 1096,
              coverProvenance: "listing_photo",
            },
            it: { art: "art.imadoki.jpg", artW: 244, artH: 342 },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "fr");
    const fr = rows.find(
      (r) => r.printKey === "naruto:ff-0006" && r.lang === "fr",
    );
    expect(fr?.artUrl).toContain("/en/ff/0006/");
    expect(fr?.artLocaleFrom).toBe("en");
  });

  it("marque paysage depuis les dimensions indexées", () => {
    const index = {
      version: 1 as const,
      pack: "naruto/ninja-ranks",
      generatedAt: "2026-01-01T00:00:00.000Z",
      cards: {
        "naruto:ns-0001": {
          set: "ns",
          card: "0001",
          name: "Kakashi",
          landscapePrint: true,
          langs: {
            fr: {
              name: "Kakashi",
              art: "art.coleka.webp",
              artW: 1500,
              artH: 1068,
            },
          },
        },
        "naruto:nr-0010": {
          set: "nr",
          card: "0010",
          name: "Ten",
          langs: {
            en: { art: "art.arcadegamecards.jpg", artW: 600, artH: 840 },
          },
        },
      },
    };
    const rows = buildCatalogueCardRows("naruto/ninja-ranks", index, "fr");
    expect(
      rows.find((r) => r.printKey === "naruto:ns-0001")?.landscapeFace,
    ).toBe(true);
    expect(
      rows.find((r) => r.printKey === "naruto:nr-0010")?.landscapeFace,
    ).toBeUndefined();
  });
});

describe("mergeCatalogueBackRows", () => {
  it("puts pack back first and set backs ahead of each set", async () => {
    const { mergeCatalogueBackRows } =
      await import("@/lib/admin/catalogueCards");
    const faces = [
      {
        printKey: "naruto:promo-ni001",
        set: "promo",
        card: "ni001",
        lang: "fr",
        artUrl: "/a",
        hasFoil: false,
        label: "promo · ni001",
      },
      {
        printKey: "naruto:s1-ni001",
        set: "s1",
        card: "ni001",
        lang: "fr",
        artUrl: "/b",
        hasFoil: false,
        label: "s1 · ni001",
      },
      {
        printKey: "naruto:s1-ni002",
        set: "s1",
        card: "ni002",
        lang: "fr",
        artUrl: "/c",
        hasFoil: false,
        label: "s1 · ni002",
      },
      {
        printKey: "naruto:s2-ni001",
        set: "s2",
        card: "ni001",
        lang: "fr",
        artUrl: "/d",
        hasFoil: false,
        label: "s2 · ni001",
      },
    ];
    const rows = mergeCatalogueBackRows({
      pack: "naruto/carddass",
      faceRows: faces,
      packBackUrl: "/assets/naruto/carddass/backs/fr",
      setBackUrls: {
        s1: "/assets/naruto/carddass/backs/fr/sets/s1",
        // s2 intentionally missing
      },
    });
    expect(rows.map((r) => r.printKey)).toEqual([
      "naruto/carddass:__pack-back__",
      "naruto:promo-ni001",
      "naruto/carddass:__set-back-s1__",
      "naruto:s1-ni001",
      "naruto:s1-ni002",
      "naruto:s2-ni001",
    ]);
    expect(rows[0]?.kind).toBe("pack-back");
    expect(rows[0]?.label).toBe("Dos · pack");
    expect(rows[2]?.kind).toBe("set-back");
    expect(rows[2]?.label).toBe("Dos · s1");
  });

  it("leaves face order unchanged when no backs exist", async () => {
    const { mergeCatalogueBackRows } =
      await import("@/lib/admin/catalogueCards");
    const faces = [
      {
        printKey: "naruto:s1-ni001",
        set: "s1",
        card: "ni001",
        lang: "fr",
        artUrl: "/b",
        hasFoil: false,
        label: "s1 · ni001",
      },
    ];
    expect(
      mergeCatalogueBackRows({
        pack: "naruto/carddass",
        faceRows: faces,
        packBackUrl: null,
        setBackUrls: {},
      }),
    ).toEqual(faces);
  });
});

describe("hub annoncé par les providers (ADR-050)", () => {
  it("reste identique à la table écrite à la main qu'il remplace", () => {
    // Garde de migration : `cataloguePacks.equivalence.json` est la table
    // d'avant, figée le jour du déplacement. À retirer une fois la migration
    // close — un nouveau pack ne doit pas avoir à s'y inscrire.
    const before = JSON.parse(
      readFileSync(
        path.join(__dirname, "cataloguePacks.equivalence.json"),
        "utf8",
      ),
    ) as Array<Record<string, unknown>>;
    // `extract.postExtract` nommait une fonction du pack : devenu le crochet
    // `afterExtract`, il n'est plus une donnée du descripteur.
    for (const pack of before) {
      const extract = pack.extract as Record<string, unknown> | undefined;
      if (extract) delete extract.postExtract;
    }
    const announced = JSON.parse(JSON.stringify(cataloguePacks())) as Array<
      Record<string, unknown>
    >;
    const withoutAnnounceFields = announced.map((pack) => {
      const {
        hubOrder: _hubOrder,
        aliases: _aliases,
        legacyIds: _legacyIds,
        ...rest
      } = pack;
      return rest;
    });
    expect(withoutAnnounceFields).toEqual(before);
  });
});
