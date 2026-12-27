import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import { buildDbsCgRelations, dbsCgCardType } from "./cardRelations";
import type { DbsCgFactsEntry } from "./harvest/buildMastersFacts";
import {
  mergeCardlistSeries,
  type DbsCardlistSeries,
} from "./harvest/cardlistSeries";
import { dbsCitedNames } from "./parse/cardlist";

const LIST =
  "https://www.dbs-cardgame.com/us-en/cardlist/index.php?search=true";
const print = (
  setCode: string,
  number: string,
  grouping: string | null = null,
  cardType = "BATTLE",
) => ({
  printKey: `dbscg:${setCode}-${number}${grouping ? `-${grouping}` : ""}`,
  setCode,
  number,
  grouping,
  cardType,
  sourceUrl: LIST,
});
const title = (
  printKey: string,
  lang: string,
  fullName: string,
  character: string | null,
  color: string,
) => ({ printKey, lang, fullName, character, color });
const facts = (over: Partial<DbsCgFactsEntry>) =>
  ({
    name: "",
    color: null,
    character: [],
    era: [],
    traits: [],
    skill: null,
    back: null,
    ...over,
  }) as unknown as DbsCgFactsEntry;

const relations = buildDbsCgRelations({
  observed: "2026-12-25T00:00:00.000Z",
  prints: [
    print("bt1", "015", "spr"),
    print("bt1", "015", null, "COMBAT"),
    print("bt1", "016"),
    print("bt5", "001", null, "COMBAT Z"),
    print("bt30", "010"),
    print("bt30", "011", null, "EXTRA"),
  ],
  titles: [
    title(
      "dbscg:bt1-015-spr",
      "en",
      "Terror Assault Frost (SPR)",
      "Frost",
      "Red",
    ),
    title("dbscg:bt1-015", "en", "Terror Assault Frost", "Frost", "Red"),
    title("dbscg:bt1-015", "fr", "Frost, l’assaut", "Frost", "Rouge"),
    title(
      "dbscg:bt1-016",
      "en",
      "Fused Pair",
      "Raditz : Br/Nappa",
      "GreenYellow",
    ),
    title("dbscg:bt1-016", "fr", "Le duo", "Raditz (Br)/Nappa", "Vert/Jaune"),
    title("dbscg:bt5-001", "fr", "Raditz seul", "Raditz (Br)", "Vert"),
    title("dbscg:bt30-010", "en", "SS Trunks", "Trunks: Future", "Red"),
    title("dbscg:bt30-010", "fr", "Trunks SS", "Trunks (futur)", "Rouge"),
    title("dbscg:bt30-011", "en", "Spirit", null, "Red"),
  ],
  series: [
    {
      lang: "en",
      categoryId: "428030",
      url: "https://www.dbs-cardgame.com/us-en/cardlist/?search=true&category=428030",
      observed: "2026-12-26T00:00:00.000Z",
      cards: {
        "dbscg:bt30-010": {
          characters: ["Trunks: Future"],
          traits: ["Saiyan", "Earthling"],
          eras: ["Majin Buu Saga"],
          cited: ["{Spirit}", "<Trunks : Future>", "<Frost>", "{Absent}"],
        },
      },
    },
    {
      lang: "fr",
      categoryId: "461030",
      url: "https://www.dbs-cardgame.com/europe-fr/cartes/?search=true&category=461030",
      observed: "2026-12-26T00:00:00.000Z",
      cards: {
        "dbscg:bt30-010": {
          characters: ["Trunks (futur)"],
          traits: ["Saiyan", "Terrien"],
          eras: ["Majin Boo"],
          cited: [],
        },
      },
    },
  ],
  facts: {
    capturedAt: "2026-12-25T00:00:00.000Z",
    cards: {
      "BT1-015": facts({
        character: ["Frost"],
        traits: ["Alien"],
        era: ["Champa Saga"],
        skill: "[Evolve] <Frost> or <Raditz: Br>",
        back: {
          name: null,
          power: null,
          skill: null,
          character: ["Hit"],
          era: [],
          traits: [],
        },
      }),
    },
  },
});
const find = (kind: string, key: string) =>
  relations.groups.filter((group) => group.kind === kind && group.key === key);

describe("buildDbsCgRelations", () => {
  it("rend un contrat valide", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
  });

  it("réunit les versions d'un même numéro sous le nom de la carte de base", () => {
    const [card] = find("card", "bt1-015");
    expect(card!.prints).toEqual(["dbscg:bt1-015-spr", "dbscg:bt1-015"]);
    expect(card!.label).toEqual({
      fr: "Frost, l’assaut",
      en: "Terror Assault Frost",
    });
  });

  it("donne une clé au personnage quelle que soit la langue ou l'espace", () => {
    expect(
      find("character", "raditz-br").flatMap((group) => group.prints),
    ).toEqual(["dbscg:bt1-016", "dbscg:bt5-001"]);
    expect(find("character", "raditz-br")[0]!.label).toEqual({
      fr: "Raditz (Br)",
      en: "Raditz: Br",
    });
    expect(find("character", "nappa")).toHaveLength(1);
  });

  it("ajoute le personnage du verso, avec la preuve qui le porte", () => {
    const [hit] = find("character", "hit");
    expect(hit!.proof.url).toMatch(/masters_superset\.json$/);
    expect(find("character", "frost")).toHaveLength(1);
  });

  it("préfère le cardlist, puis le dépôt Masters, pour traits et sagas", () => {
    expect(find("trait", "earthling")[0]).toMatchObject({
      label: { fr: "Terrien", en: "Earthling" },
      prints: ["dbscg:bt30-010"],
    });
    expect(find("trait", "earthling")[0]!.proof.url).toMatch(/428030$/);
    // La SPR reprend les faits de son numéro.
    expect(find("trait", "alien")[0]!.prints).toEqual([
      "dbscg:bt1-015-spr",
      "dbscg:bt1-015",
    ]);
  });

  it("sépare les deux couleurs même sans barre", () => {
    expect(find("color", "green")[0]!.label.fr).toBe("Vert");
    expect(find("color", "yellow")[0]!.prints).toEqual(["dbscg:bt1-016"]);
  });

  it("relie les noms cités, sauf le personnage de la carte et les inconnus", () => {
    expect(
      relations.links!.map((link) => `${link.from.key} ${link.to.key}`),
    ).toEqual(["bt1-015 raditz-br", "bt30-010 bt30-011", "bt30-010 frost"]);
  });
});

describe("dbsCgCardType", () => {
  it.each([
    ["COMBAT", "battle"],
    ["BATTLE", "battle"],
    ["COMBAT Z", "z-battle"],
    ["Z-UNISON", "z-unison"],
    ["UNISSON Z", "z-unison"],
  ])("%s → %s", (raw, key) => {
    expect(dbsCgCardType(raw)?.key).toBe(key);
  });
  it("ne devine pas un type inconnu", () => {
    expect(dbsCgCardType("ACTION")).toBeNull();
  });
});

describe("relevé du cardlist", () => {
  it("lit les noms cités avec leurs signes", () => {
    expect(
      dbsCitedNames("Add {Spirit} then <Son Goku : GT>, {Spirit} 《Saiyan》"),
    ).toEqual(["{Spirit}", "<Son Goku : GT>"]);
  });

  it("garde une série qu'on n'a pas pu relire", () => {
    const series = (
      categoryId: string,
      cards: DbsCardlistSeries["cards"],
      observed: string,
    ): DbsCardlistSeries => ({
      lang: "en",
      categoryId,
      url: LIST,
      observed,
      cards,
    });
    const one = {
      "dbscg:bt1-001": { characters: [], traits: [], eras: [], cited: [] },
    };
    expect(
      mergeCardlistSeries(
        [series("1", one, "a"), series("2", one, "a")],
        [series("1", one, "b"), series("2", {}, "b")],
      ).map((entry) => entry.observed),
    ).toEqual(["b", "a"]);
  });
});
