import { describe, expect, it } from "vitest";
import {
  colekaLeclercDealsTargets,
  colekaLeclercRefToNumber,
} from "./colekaPrices";
import { buildLeclercFixeezLookup } from "./parseColekaLeclerc";

describe("colekaLeclercRefToNumber", () => {
  it("pads checklist refs and Fixeez F-numbers", () => {
    expect(colekaLeclercRefToNumber("9")).toBe("009");
    expect(colekaLeclercRefToNumber("009")).toBe("009");
    expect(colekaLeclercRefToNumber("F14")).toBe("f14");
    expect(colekaLeclercRefToNumber("f 3")).toBe("f03");
    expect(colekaLeclercRefToNumber(null)).toBeNull();
    expect(colekaLeclercRefToNumber("album")).toBeNull();
  });
});

describe("colekaLeclercDealsTargets", () => {
  it("covers Cosmic / Maîtriser / Deviens + supermarché Coleka rubriques", () => {
    const targets = colekaLeclercDealsTargets();
    expect(targets.map((t) => t.rubriqueId)).toEqual([
      "35",
      "343",
      "2836",
      "4483",
      "11922",
      "15811",
      "22334",
      "28635",
      "35559",
      "41370",
      "46879",
      "51712",
    ]);
    expect(targets[0]!.resolvePrintKey({ refItem: "009" } as never)).toBe(
      "leclerc:sw15-009",
    );
    expect(targets[6]!.resolvePrintKey({ refItem: "009" } as never)).toBe(
      "leclerc:marvel21-009",
    );
  });

  it("Fixeez : l'offre suit le nom de l'album, pas le « Ref. F » du site", () => {
    const lookup = buildLeclercFixeezLookup([
      { number: "f06", name: "Flash McQueen" },
      { number: "f13", name: "Panpan" },
    ]);
    const target = colekaLeclercDealsTargets((setCode) =>
      setCode === "disney26" ? lookup : new Map(),
    ).find((t) => t.rubriqueId === "51712")!;
    const flash = { refItem: "F13", title: "Fixeez Flash Mcqueen" } as never;
    expect(target.resolvePrintKey(flash)).toBe("leclerc:disney26-f06");
    expect(target.resolvePrinted!(flash)).toBe("f06");
    // Nom inconnu de l'album : le numéro du site reste.
    expect(
      target.resolvePrintKey({ refItem: "F20", title: "Fixeez Olaf" } as never),
    ).toBe("leclerc:disney26-f20");
    expect(
      target.resolvePrintKey({
        refItem: "008",
        title: "Rouleau Pote",
      } as never),
    ).toBe("leclerc:disney26-008");
  });
});
