import { describe, expect, it } from "vitest";

import {
  MASK_FRAME,
  type PixelBox,
} from "@/providers/shared/cardFoilMask/foilMask";

import { communityFoilFinishes } from "../../communityFoils";
import {
  clipToWindow,
  combineMasks,
  maskAgreement,
  sheetCell,
  type SheetIndex,
  withFrame,
} from "./combineMasks";
import {
  catalogueNumber,
  cutoutSets,
  foilsSubject,
  frameOfCard,
  isRefused,
  patternOfCard,
  patternOfSet,
  prefersCutout,
} from "./communitySources";

const WINDOW: PixelBox = [100, 100, 200, 200];
const at = (x: number, y: number) => y * MASK_FRAME.width + x;

/** Foil partout, sauf un carré : le Pokémon. */
function around(x0: number, y0: number, x1: number, y1: number) {
  const mask = new Uint8Array(MASK_FRAME.width * MASK_FRAME.height).fill(255);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) mask[at(x, y)] = 0;
  }
  return mask;
}

describe("sheetCell", () => {
  const index: SheetIndex = {
    base1: {
      window: [63, 98, 537, 426],
      columns: 6,
      cards: Array.from({ length: 16 }, (_, i) => `base1-${i + 1}`),
      other_windows: { "base1-8": [55, 187, 556, 459] },
    },
  };
  it("range les cartes par lignes", () => {
    expect(sheetCell(index, "base1-8")).toEqual({
      cell: { left: 237, top: 164, width: 237, height: 164 },
      window: [55, 187, 556, 459],
    });
    expect(sheetCell(index, "base1-1")?.window).toEqual([63, 98, 537, 426]);
  });
  it("ignore une carte absente", () => {
    expect(sheetCell(index, "base1-17")).toBeNull();
    expect(sheetCell(index, "neo1-1")).toBeNull();
  });
});

describe("combineMasks", () => {
  it("croise deux masques d'accord", () => {
    const { mask, agreement, used } = combineMasks(
      around(140, 140, 160, 160),
      around(142, 140, 162, 160),
      WINDOW,
      false,
    );
    expect(agreement).toBeGreaterThan(0.98);
    expect(used).toEqual(["cutouts", "sheets"]);
    expect(mask[at(141, 150)]).toBe(0);
    expect(mask[at(161, 150)]).toBe(0);
    expect(mask[at(120, 120)]).toBe(255);
  });
  it("ne brille pas hors de la fenêtre", () => {
    const { mask } = combineMasks(
      around(140, 140, 160, 160),
      around(140, 140, 160, 160),
      WINDOW,
      false,
    );
    expect(mask[at(99, 150)]).toBe(0);
    expect(mask[at(150, 201)]).toBe(0);
  });
  it("n'en garde qu'un quand ils divergent", () => {
    const nothing = around(0, 0, 0, 0);
    const pokemon = around(110, 110, 190, 190);
    const sheet = combineMasks(nothing, pokemon, WINDOW, false);
    expect(sheet.used).toEqual(["sheets"]);
    expect(sheet.mask[at(150, 150)]).toBe(0);
    const cutout = combineMasks(nothing, pokemon, WINDOW, true);
    expect(cutout.used).toEqual(["cutouts"]);
    expect(cutout.mask[at(150, 150)]).toBe(255);
    expect(maskAgreement(nothing, pokemon, WINDOW)).toBeCloseTo(0.36);
  });
  it("laisse la pastille d'évolution mate", () => {
    const mask = clipToWindow(around(0, 0, 0, 0), WINDOW, [100, 100, 20, 10]);
    expect(mask[at(105, 102)]).toBe(0);
    expect(mask[at(130, 102)]).toBe(255);
  });
});

describe("withFrame", () => {
  it("allume le bord sans toucher à l'intérieur", () => {
    const empty = new Uint8Array(MASK_FRAME.width * MASK_FRAME.height);
    const mask = withFrame(empty, [15, 15, 15, 47]);
    expect(mask[at(14, 400)]).toBe(255);
    expect(mask[at(15, 400)]).toBe(0);
    expect(mask[at(300, 777)]).toBe(0);
    expect(mask[at(300, 778)]).toBe(255);
  });
  it("suit la taille de la face", () => {
    const mask = withFrame(new Uint8Array(300 * 413), [20, 20, 20, 24], {
      width: 300,
      height: 413,
    });
    expect(mask[200 * 300 + 9]).toBe(255);
    expect(mask[200 * 300 + 10]).toBe(0);
  });
});

describe("séries déclarées", () => {
  it("donne son propre motif à une carte qui diffère de sa série", () => {
    expect(patternOfCard("ex5-98")).toBe("CrackedIce");
    expect(patternOfCard("ex5-96")).toBe("Cosmos");
  });
  it("ne fait briller le bord que des Pokémon-ex", () => {
    expect(frameOfCard("ex1-96", "Chansey ex")).toEqual([15, 15, 15, 47]);
    expect(frameOfCard("ex5-98", "Regirock ex")).toEqual([14, 13, 13, 13]);
    expect(frameOfCard("ex1-1", "Aggron")).toBeNull();
  });
  it("fait briller le Pokémon et le bord des Espèces Delta, sauf Pikachu", () => {
    for (const cardId of ["ex11-3", "ex15-12"]) {
      expect(patternOfCard(cardId)).toBe("Refractor");
      expect(foilsSubject(cardId)).toBe(true);
      expect(frameOfCard(cardId, "Dragonite")).toEqual([14, 13, 13, 13]);
    }
    expect(patternOfCard("ex12-93")).toBe("Cosmos");
    expect(foilsSubject("ex12-93")).toBe(false);
  });
  it("donne le motif attesté, et rien aux autres séries", () => {
    expect(patternOfSet("base1")).toBe("Galaxy");
    expect(patternOfSet("neo1")).toBe("Cosmos");
    expect(patternOfSet("vs1")).toBeNull();
    for (const setId of cutoutSets()) expect(patternOfSet(setId)).toBeTruthy();
  });
  it("garde les masques dont la planche vise déjà le Pokémon", () => {
    expect(patternOfCard("neo4-107")).toBe("Shining");
    expect(frameOfCard("neo4-107", "Shining Charizard")).toBeNull();
    expect(patternOfCard("ex15-100")).toBe("Refractor");
    for (const cardId of ["neo4-107", "ex15-90", "ex15-100", "ex13-105"]) {
      expect(foilsSubject(cardId)).toBe(false);
      expect(isRefused(cardId)).toBe(false);
    }
    expect(isRefused("basep-18")).toBe(true);
    expect(isRefused("pop4-11")).toBe(true);
    expect(prefersCutout("ex6-14")).toBe(true);
  });
});

describe("catalogueNumber", () => {
  it("rend le zéro que les planches omettent", () => {
    expect(catalogueNumber("ecard2-H1")).toBe("H01");
    expect(catalogueNumber("ecard2-H10")).toBe("H10");
    expect(catalogueNumber("base1-4")).toBe("4");
    // Les autres sous-séries gardent leur numéro.
    expect(catalogueNumber("dp7-SH1")).toBe("SH1");
  });
});

describe("communityFoilFinishes", () => {
  it("fait briller la première édition d'une carte seulement brillante", () => {
    expect(communityFoilFinishes(["holo", "firstEdition"])).toEqual([
      "holo",
      "firstEdition",
    ]);
  });
  it("laisse de côté une première édition qui peut être mate", () => {
    expect(
      communityFoilFinishes(["normal", "holo", "reverse", "firstEdition"]),
    ).toEqual(["holo"]);
  });
});
