import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  classifyFoilInnerSelector,
  normalizeRecipeValue,
  overlaysFromViewerScripts,
  parseFoilInnerRulesFromCss,
  recipesFromSelectorRules,
  textureStemsFromRecipes,
} from "./webRecipes";
import { readJsonFile } from "@/lib/fs/jsonFile";

const FIXTURE = path.join(
  process.cwd(),
  "src/core/render/__fixtures__/lorcanaFoilCss.json",
);

describe("webRecipes", () => {
  it("rewrites hashed CDN urls to stable pack paths", () => {
    expect(
      normalizeRecipeValue(
        "url(/assets/lava2-CSqijIl2.jpg), repeating-linear-gradient(65deg, #0004 12.5%)",
      ),
    ).toContain("url(/assets/lorcana/web/lava2.jpg)");
  });

  it("rewrites colorX+colorY to --combined", () => {
    expect(
      normalizeRecipeValue(
        "calc(var(--colorX) * 1 + var(--colorY)) center, center",
      ),
    ).toBe("var(--combined) center, center");
  });

  it("classifies finish / varnish / shine selectors", () => {
    expect(classifyFoilInnerSelector(".Lava .foil-shine .foil-inner")).toEqual({
      lookId: "lava",
      finishes: ["Lava"],
    });
    expect(
      classifyFoilInnerSelector(".FreeForm1 .foil-shine .foil-inner"),
    ).toEqual({ lookId: "freeForm1", finishes: ["FreeForm1"] });
    expect(
      classifyFoilInnerSelector(
        ".foil-top-shine.ChromeRainbowHotFoil .foil-inner",
      ),
    ).toEqual({
      lookId: "chromeRainbowHotFoil",
      finishes: [],
      varnish: "ChromeRainbowHotFoil",
    });
    expect(
      classifyFoilInnerSelector(".foil-top-shine-2 .foil-inner"),
    ).toBeNull();
  });

  it("builds recipes from the committed foil-inner fixture", () => {
    const rules = readJsonFile<Record<string, Record<string, string>>>(FIXTURE);
    const recipes = recipesFromSelectorRules(rules);
    expect(recipes.finishMap.Lava).toBe("lava");
    expect(recipes.finishMap.FreeForm1).toBe("freeForm1");
    expect(recipes.finishMap.FreeForm2).toBe("freeForm2");
    expect(recipes.finishMap.Tinsel).toBe("tinsel");
    expect(recipes.looks.lava?.mixBlendMode).toBe("color-dodge");
    expect(recipes.looks.lava?.backgroundImage).toContain(
      "/assets/lorcana/web/lava2.jpg",
    );
    expect(recipes.looks.satin?.backgroundPosition).toContain(
      "var(--combined)",
    );
    expect(recipes.looks.hotFoil).toBeTruthy();
    expect(recipes.varnishMap.ChromeRainbowHotFoil).toBe(
      "chromeRainbowHotFoil",
    );
    expect(textureStemsFromRecipes(recipes).has("lava2")).toBe(true);
  });

  it("garde telle quelle une image écrite dans la feuille", () => {
    // SeaWave : sa couche mobile n'a pas de fichier sur le site. La nommer
    // `seawavec.jpg` la perdait, et l'effet restait figé.
    const inline = "url(data:image/jpeg;base64,/9j/4QAYRXhpZgAA+transparent==)";
    expect(
      normalizeRecipeValue(`${inline},url(/assets/seawave-BhktEfhE.jpg)`),
    ).toBe(`${inline}, url(/assets/lorcana/web/seawave.jpg)`);

    const rules = readJsonFile<Record<string, Record<string, string>>>(FIXTURE);
    const seaWave = recipesFromSelectorRules(rules).looks.seaWave!;
    expect(seaWave.backgroundImage).toMatch(/^url\(data:image\/jpeg;base64,\S/);
  });

  it("donne au vernis arc-en-ciel le filtre qu'il hérite de la cascade", () => {
    const rules = readJsonFile<Record<string, Record<string, string>>>(FIXTURE);
    const { looks } = recipesFromSelectorRules(rules);
    expect(looks.chromeRainbowHotFoil?.filter).toBe(looks.hotFoil?.filter);
    expect(looks.chromeRainbowHotFoil?.mixBlendMode).toBe("color");
  });

  it("lit dans le script quels finishes ont un second reflet", () => {
    const script =
      "x&&(0,H.jsx)(`div`,{className:`foil-shine`}),[`Satin`,`FreeForm2`].includes(_.foil_type)&&h&&u&&(0,H.jsx)(`div`,{className:`satin-shine`,children:1}),_.foil_type===`Lore`&&h&&(0,H.jsx)(`div`,{className:`lore-shine`})";
    const overlays = overlaysFromViewerScripts([script]);
    expect(overlays).toEqual({
      Satin: "satinShine",
      FreeForm2: "satinShine",
      Lore: "loreShine",
    });
    const rules = readJsonFile<Record<string, Record<string, string>>>(FIXTURE);
    const { looks } = recipesFromSelectorRules(rules, overlays);
    expect(looks.freeForm2?.overlay).toBe("satinShine");
    expect(looks.freeForm1?.overlay).toBeUndefined();
  });

  it("parses minified CSS foil-inner rules", () => {
    const css = `
.Silver .foil-shine .foil-inner{background-image:url(/assets/silverc-B7Q2CuyS.jpg),url(/assets/satin-BFAj3gek.jpg);mix-blend-mode:hard-light;opacity:.5}
.Lava .foil-shine .foil-inner{background-image:url(/assets/lava2-CSqijIl2.jpg);mix-blend-mode:color-dodge}
.foil-top-shine-2 .foil-inner{background-image:url(/assets/satind-D6ITxknP.png)}
`;
    const rules = parseFoilInnerRulesFromCss(css);
    expect(Object.keys(rules).sort()).toEqual(
      [
        ".Lava .foil-shine .foil-inner",
        ".Silver .foil-shine .foil-inner",
        ".foil-top-shine-2 .foil-inner",
      ].sort(),
    );
    const recipes = recipesFromSelectorRules(rules);
    expect(recipes.looks.silver?.opacity).toBe(0.5);
    expect(recipes.looks["foil-top-shine-2"]).toBeUndefined();
  });
});
