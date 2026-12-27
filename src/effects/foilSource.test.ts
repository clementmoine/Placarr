import { describe, expect, it } from "vitest";

import "@/effects";
import { foilSourceOf, HOUSE_FOIL_SOURCE } from "@/core/render/foil/foilSource";
import type { FoilSheetStyle } from "@/core/render/foil/types";
import { getEffectPack, listEffectPacks } from "@/core/render/foil/backend";

const sourceOf = (
  packId: string,
  materialName: string,
  backend: "css" | "webgl",
  sheet: FoilSheetStyle | null = null,
) =>
  foilSourceOf(getEffectPack(packId)!, {
    materialName,
    backend,
    sheet,
  });

describe("source d'un foil", () => {
  it("tout foil de tout pack a une source : un nom, et une page ou rien", () => {
    let seen = 0;
    for (const pack of listEffectPacks()) {
      for (const materialName of pack.listMaterials()) {
        for (const backend of ["css", "webgl"] as const) {
          const source = foilSourceOf(pack, {
            materialName,
            backend,
            sheet: null,
          });
          const where = `${pack.id} ${materialName} ${backend}`;
          expect(source.name.trim(), where).toBeTruthy();
          if (source === HOUSE_FOIL_SOURCE) expect(source.url).toBeNull();
          else expect(source.url, where).toMatch(/^https:\/\/[^/]+\/.+/);
          seen += 1;
        }
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  it("le balayage par défaut est maison, quel que soit le jeu", () => {
    for (const [packId, name] of [
      ["pokemon", "Celebrations"],
      ["naruto-mythos", "holo"],
      ["naruto-kayou", "holo"],
      ["lorcana", "CardFoilInconnu"],
    ] as const) {
      expect(sourceOf(packId, name, "css"), packId).toBe(HOUSE_FOIL_SOURCE);
    }
  });

  it("le lenticulaire Kayou est maison", () => {
    expect(sourceOf("naruto-kayou", "hr-2x2", "css")).toBe(HOUSE_FOIL_SOURCE);
  });

  it("le WebGL vient de l'application du jeu", () => {
    expect(sourceOf("pokemon", "Celebrations", "webgl").name).toMatch(
      /TCG Live/,
    );
    expect(sourceOf("lorcana", "CardFoilLava", "webgl").name).toMatch(
      /Lorcana/,
    );
    expect(sourceOf("dbs-fw", "foil-holo", "webgl").name).toMatch(
      /Fusion World/,
    );
  });

  it("un foil composé ici est maison même s'il reprend un shader du client", () => {
    expect(sourceOf("pokemon", "SquareConfetti", "webgl")).toBe(
      HOUSE_FOIL_SOURCE,
    );
  });

  it("une feuille de style jointe à la carte garde son auteur", () => {
    expect(
      sourceOf("pokemon", "Celebrations", "css", {
        href: "/assets/pokemon/web/poke-151.css",
        scope: "sheet-poke-151",
        layers: [],
        attributes: {},
        maskMode: "luminance",
        engraving: "asIs",
      }),
    ).toEqual({
      name: "Simey",
      url: "https://github.com/simeydotme/pokemon-cards-151",
    });
  });
});
