import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { foilTextureFile } from "@/effects/foilTextureFile";

import { POKEMON_FOIL_NAMES } from "./foilNames";
import {
  listPokemonMaterialNames,
  mergeMaterialFloats,
  paperMaterial,
  parsePaperMaterialName,
  POKEMON_MAT_ALIASES,
  sharedMotifStems,
} from "./materials";

const SHARED_DIR = path.join(
  process.cwd(),
  "data",
  "pokemon",
  "foil",
  "textures",
);

const SCENE_FILE = path.join(
  process.cwd(),
  "data",
  "pokemon",
  "foil",
  "scene.json",
);

const SHADER_PROPS_FILE = path.join(
  path.dirname(SCENE_FILE),
  "shaderProps.json",
);
const LAMINATES_FILE = path.join(path.dirname(SCENE_FILE), "laminates.json");

describe("pokemon materials shared motifs", () => {
  it("binds dump-aligned textures/ files for every foil with motifs", () => {
    let slots = 0;
    for (const name of POKEMON_FOIL_NAMES) {
      const stems = sharedMotifStems(name);
      const material = paperMaterial(name);
      expect(material).toBeTruthy();
      for (const [slot, stem] of Object.entries(stems)) {
        slots += 1;
        expect(material!.textures[slot]?.file).toBe(foilTextureFile(stem));
        const webp = path.join(SHARED_DIR, foilTextureFile(stem));
        const png = path.join(SHARED_DIR, `${stem}.png`);
        expect(
          existsSync(webp) || existsSync(png),
          `${name}.${slot} → ${stem}`,
        ).toBe(true);
      }
    }
    expect(slots).toBeGreaterThan(40);
  });

  it("keeps art + foilMask + etch/cold roles on every leaf", () => {
    for (const name of POKEMON_FOIL_NAMES) {
      const m = paperMaterial(name)!;
      expect(m.textures._CardColorDiffuse?.role).toBe("art");
      if (name !== "NonFoil") {
        expect(m.textures._CardWhitePlateMask?.role).toBe("foilMask");
        expect(m.textures._CardEtch?.role).toBe("varnishMask");
        expect(m.textures._CardColdFoilMask?.role).toBe("secondVarnishMask");
        expect(m.webgl).not.toBe(false);
        // Live Linear: sRGB decode + OETF (Gamma×17.5 neon-clamped SunLava).
        expect(m.linearOutput).toBe(true);
        expect(m.textures._CardColorDiffuse?.srgb).toBe(true);
      }
    }
  });

  it.skipIf(!existsSync(SCENE_FILE))(
    "chaque matériau porte les UV du mesh lus dans scene.json",
    () => {
      const onDisk = JSON.parse(readFileSync(SCENE_FILE, "utf8")) as {
        mesh: { uvRect: { value: Record<string, number>; source: string } };
      };
      expect(onDisk.mesh.uvRect.source).toBeTruthy();
      for (const name of listPokemonMaterialNames()) {
        expect(paperMaterial(name)!.scene?.mesh.uvRect, name).toEqual(
          onDisk.mesh.uvRect,
        );
      }
    },
  );

  it("NonFoil stays CSS-only — no fake Unity↔web foil gap", () => {
    const m = paperMaterial("NonFoil")!;
    expect(m.webgl).toBe(false);
    expect(m.textures._CardWhitePlateMask).toBeUndefined();
    expect(m.textures._CardEtch).toBeUndefined();
    expect(parsePaperMaterialName("NonFoil")).toEqual({
      finish: "NonFoil",
      varnish: null,
    });
    expect(listPokemonMaterialNames()).not.toContain("NonFoil");
  });

  it("SolidColor: spectre de la fiche, slots vides au défaut du shader", () => {
    const m = paperMaterial("SolidColor")!;
    expect(m.textures._SpectrumTexture?.file).toContain(
      "FX_T_Spectrum_Bands_Vertical",
    );
    expect(m.textures._SpectrumTexture?.file).not.toContain(
      "DesaturateOneSide",
    );
    // La fiche laisse ces deux slots vides : défaut du shader, pas une plaque
    // attribuée par ressemblance.
    expect(m.textures._barstexture).toBeUndefined();
    expect(m.textures._TextureLightSheen).toBeUndefined();
    expect(m.shaderDefaults?.textures._barstexture).toBe("white");
  });

  it.skipIf(!existsSync(SHADER_PROPS_FILE))(
    "chaque texture partagée garde les réglages d'import du client",
    () => {
      // Lu dans le bundle : les étoiles sont bilinéaires, le bruit ne l'est pas.
      expect(paperMaterial("Galaxy")!.textures._StarsTexture).toMatchObject({
        file: "T_Holofoil_Galaxy_Stars.webp",
        filter: "bilinear",
        mipmaps: false,
        aniso: 1,
      });
      expect(paperMaterial("Thatch")!.textures._SparklesTexture?.filter).toBe(
        "point",
      );
      expect(paperMaterial("Stamped")!.textures._Highlight?.mipmaps).toBe(true);
    },
  );

  it.skipIf(!existsSync(SHADER_PROPS_FILE))(
    "chaque matériau porte les défauts de son shader, alias compris",
    () => {
      for (const name of listPokemonMaterialNames()) {
        expect(paperMaterial(name)!.shaderDefaults?.source, name).toContain(
          paperMaterial(name)!.fragment.replace(".frag", ""),
        );
      }
    },
  );

  it("CrackedIce: dump spectrum Bands_Vertical (not DesaturateOneSide wash)", () => {
    /*
      shared-motifs binds FX_T_Spectrum_Bands_Vertical. An override to
      DesaturateOneSide made the ice gray/fade vs Live — keep dump plate.
    */
    const m = paperMaterial("CrackedIce")!;
    expect(m.textures._HolofoilSpectrumTexture?.file).toContain(
      "FX_T_Spectrum_Bands_Vertical",
    );
    expect(m.textures._HolofoilSpectrumTexture?.file).not.toContain(
      "DesaturateOneSide",
    );
    expect(m.textures._Texture_Shine?.file).toContain(
      "FX_T_Spectrum_Sunpillar3",
    );
    expect(m.textures._StarsTexture?.file).toContain(
      "T_Holofoil_Mask_Cracked_Ice_RGB",
    );
  });

  it("SwHolo lit la distorsion de sa fiche, pas celle d'un autre finish", () => {
    expect(paperMaterial("SwHolo")!.textures._DirectionTexture?.file).toContain(
      "T_Holofoil_Distortion_SWHolo",
    );
  });

  it("laminé : la plaque de la carte, sinon rien", () => {
    const plain = paperMaterial("SunPillar")!;
    expect(plain.textures._CCPatternTex).toBeUndefined();
    expect(plain.floats._UseCCFoil).toBe(0);
    const laminated = paperMaterial("SunPillar", {
      laminate: "TEX_SouthernCross",
    })!;
    expect(laminated.textures._CCPatternTex?.file).toBe(
      "TEX_SouthernCross.webp",
    );
    expect(laminated.floats._UseCCFoil).toBe(1);
  });

  it("même référence de matériau pour la même plaque (pas de remontage WebGL)", () => {
    const opts = { laminate: "TEX_SouthernCross" };
    expect(paperMaterial("SunPillar", opts)).toBe(
      paperMaterial("SunPillar", opts),
    );
  });

  it.skipIf(!existsSync(LAMINATES_FILE))(
    "un état de laminé désigne la plaque que portent les cartes du finish",
    () => {
      const plate = (name: string, foilMask: string) =>
        paperMaterial(name, { foilMask })!.textures._CCPatternTex?.file;
      expect(plate("SunPillar", "CastAndCure")).toBe("TEX_SouthernCross.webp");
      expect(plate("PikachuFoil", "CastAndCure")).toBe(
        "TEX_StitchedRings.webp",
      );
      expect(plate("FlatSilver", "ReverseLaminatePokeBall")).toBe(
        "TEX_SVPokeBall.webp",
      );
      expect(plate("FlatSilver", "ReverseLaminateMasterBall")).toBe(
        "TEX_SVMasterBall.webp",
      );
      expect(plate("SunPillar", "Holo")).toBeUndefined();
    },
  );

  it.skipIf(!existsSync(SCENE_FILE))(
    "le bloc de propriétés et le temps du foil viennent de la scène du client",
    () => {
      for (const name of ["FlatSilver", "Stamped", "DoubleRainbow"]) {
        const material = paperMaterial(name)!;
        const { propertyBlock, globals } = material.scene!;
        expect(propertyBlock._CardLighting_On?.value, name).toBe(0);
        expect(propertyBlock._ShadowDarknessLimit?.value).toBeCloseTo(0.7, 6);
        expect(globals._GlobalHolofoilAnimTime?.value).toEqual({
          speed: 1,
          wrap: 800,
        });
        for (const entry of [
          ...Object.values(propertyBlock),
          ...Object.values(globals),
        ]) {
          expect(entry.value === null).toBe(entry.source === null);
        }
        // Une valeur figée dans la fiche gèlerait le défilement.
        expect(material.floats._GlobalHolofoilAnimTime).toBeUndefined();
      }
    },
  );

  it("n'invente ni luminosité, ni ombrage, ni limite d'ombre", () => {
    const floats = mergeMaterialFloats(undefined);
    expect(floats._OverallBrightness).toBeUndefined();
    expect(floats._CardLighting_On).toBeUndefined();
    expect(floats._ShadowDarknessLimit).toBeUndefined();
  });

  it("ne pose l'ancien global d'animation qu'au finish qui le lit encore", () => {
    const value = (name: string) =>
      paperMaterial(name)!.floats._GlobalReducedMotionSetting;
    expect(value("SvHolo")).toBeUndefined();
    expect(value("SwSecret")).toBe(1);
    expect(value("SwSecreT02")).toBe(1);
  });

  it("FlatSilver_CC / Rainbow02 / SwSecreT02: sheet alias → frag parent", () => {
    for (const [alias, frag] of Object.entries(POKEMON_MAT_ALIASES)) {
      const m = paperMaterial(alias)!;
      expect(m.fragment).toBe(`${frag}.frag`);
    }
    expect(paperMaterial("FlatSilver")!.floats._UseCCFoil).toBe(0);
  });

  it("ClassicFoil: dump motifs bind without override (me5-5c)", () => {
    expect(sharedMotifStems("ClassicFoil")).toMatchObject({
      _Tex_Starry: "T_Holofoil_Star_Classic",
      _Tex_Spectrum: "FX_T_Spectrum_Rainbow",
      _Tex_Glitter: "T_Holofoil_Noise_Pixel",
      _Tex_Shine: "T_Holofoil_Mask_Bar_Wide_Single",
    });
    const m = paperMaterial("ClassicFoil")!;
    expect(m.fragment).toBe("ClassicFoil.frag");
    expect(m.floats._UseCCFoil).toBe(0);
    expect(m.textures._Tex_Starry?.file).toContain("T_Holofoil_Star_Classic");
    expect(m.textures._Tex_Glitter?.file).toContain("T_Holofoil_Noise_Pixel");
  });

  it("Stamped: dump lighting floats + +Z sheet light (no WebGL float hack)", () => {
    expect(sharedMotifStems("Stamped")._Sampler5868).toBe("FX_T_Noise_Dim");
    const m = paperMaterial("Stamped")!;
    expect(m.fragment).toBe("Stamped.frag");
    expect(m.textures._Sampler5868?.file).toContain("FX_T_Noise_Dim");
    expect(m.textures._Highlight?.file).toContain("T_Stamped_HighlightPan");
    // MAT dump — UseVertexNomal remaps lit N to +Z; light rest must match.
    expect(m.floats._ShadowDarknessLimit).toBe(0.3);
    expect(m.floats._UseVertexNomal_On).toBe(1);
    expect(m.colors._LightDirection?.slice(0, 3)).toEqual([0, 0, 1]);
  });

  it("SunLava binds GLES SpectrumBright + DirectionTexture (not legacy _Spectrum)", () => {
    // Wrong override names left `_SpectrumBright` unbound → transparent
    // spectrum × art → muddy/dark foil despite white etch + correct light.
    // Dump frag hardcodes spectrum × 17.538 + N·L floor ~0.959 — no SDL uniforms.
    const stems = sharedMotifStems("SunLava");
    expect(stems._SpectrumBright).toBe("FX_T_Spectrum_SunLava");
    expect(stems._DirectionTexture).toBe("T_SunLava_Distortion_1");
    const m = paperMaterial("SunLava")!;
    expect(m.textures._SpectrumBright?.file).toContain("FX_T_Spectrum_SunLava");
    expect(m.textures._DirectionTexture?.file).toContain(
      "T_SunLava_Distortion_1",
    );
    expect(m.textures._Spectrum).toBeUndefined();
    // No etch TexEnv — unbound varnishMask must stay Unity-white (not black).
    expect(m.textures._CardEtch?.role).toBe("varnishMask");
    expect(m.textures._CardEtch?.file).toBeUndefined();
    expect(m.linearOutput).toBe(true);
    expect(m.textures._SpectrumBright?.srgb).toBe(true);
    // Dump flags Direction sRGB — Linear decode softens UV (avoids burnt chroma).
    expect(m.textures._DirectionTexture?.srgb).toBe(true);
    expect(m.floats._OverallBrightness).toBe(1);
    expect(m.floats._CardLighting_On).toBe(1);
    expect(m.floats._UseVertexNomal_On).toBe(1);
    expect(m.colors._LightDirection?.slice(0, 3)).toEqual([0, 0, 1]);
  });

  it("ne lie à la main que des échantillonneurs que le shader ne déclare pas", () => {
    expect(paperMaterial("SvHolo")!.textures._Sampler51071).toBeUndefined();
    const ice = paperMaterial("CrackedIce")!;
    expect(ice.textures._Sampler5779?.file).toContain("FX_T_Noise_Dim");
    expect(ice.shaderDefaults?.textures._Sampler5779).toBeUndefined();
  });
});

describe("mergeMaterialFloats", () => {
  it("réveille FoilAnimation quand FoilScrollingOn est allumé", () => {
    expect(
      mergeMaterialFloats({
        _FoilAnimation: 0,
        _FoilScrollingOn: 1,
      })._FoilAnimation,
    ).toBe(1);
  });

  it("ne touche pas une FoilAnimation déjà non nulle", () => {
    expect(
      mergeMaterialFloats({
        _FoilAnimation: 0.3,
        _FoilScrollingOn: 1,
      })._FoilAnimation,
    ).toBe(0.3);
  });
});
