import { describe, expect, it } from "vitest";

import { ALIASED_FOILS, foilAliases } from "./foilAliases";
import { pokemonPaperEffectPack } from "./index";

describe("noms de collectionneurs", () => {
  it("ne nomme que des foils du catalogue", () => {
    const names = new Set(pokemonPaperEffectPack.listMaterials());
    expect(ALIASED_FOILS.filter((name) => !names.has(name))).toEqual([]);
  });

  it("ouvre la vidéo au bon motif", () => {
    expect(pokemonPaperEffectPack.foilAliases?.("Thatch")).toEqual([
      {
        name: "Crosshatch",
        url: "https://www.youtube.com/watch?v=wQ2TvnHVdys&t=1388s",
      },
    ]);
  });

  it("n'invente rien pour les autres", () => {
    expect(foilAliases("Cosmos")).toEqual([]);
    expect(foilAliases("toString")).toEqual([]);
  });
});
