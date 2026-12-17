import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { compressedLevelSize } from "@/core/render/foil/capabilities";

import {
  LORCANA_MATERIAL_NAMES,
  lorcanaMaterial,
  lorcanaMaterialForPrint,
  secondTopLayerFragment,
} from "./manifest";

const SHADERS_DIR = path.join(
  process.cwd(),
  "data",
  "lorcana",
  "foil",
  "shaders",
);
const TEXTURES_DIR = path.join(
  process.cwd(),
  "data",
  "lorcana",
  "foil",
  "textures",
);

const KNOWN_ROLES = new Set([
  "art",
  "foilMask",
  "varnishMask",
  "secondVarnishMask",
  "normals",
]);

function fragmentUniforms(source: string): Set<string> {
  const names = new Set<string>();
  const pattern =
    /(?:UNITY_UNIFORM|uniform)\s+(?:mediump\s+|highp\s+|lowp\s+)?(?:vec[234]|float|int|sampler2D)\s+(_\w+)\s*;/g;
  for (const match of source.matchAll(pattern)) {
    if (!match[1].startsWith("Xhlslcc_UnusedX")) names.add(match[1]);
  }
  return names;
}

function fragmentSamplers(source: string): Set<string> {
  const names = new Set<string>();
  for (const match of source.matchAll(/sampler2D\s+(_\w+)\s*;/g)) {
    names.add(match[1]);
  }
  return names;
}

describe("manifest lorcana", () => {
  const hasDump = LORCANA_MATERIAL_NAMES.length > 0;

  it.skipIf(!hasDump)("couvre les 13 finitions du vocabulaire de l'app", () => {
    const corpus = LORCANA_MATERIAL_NAMES.join(" ");
    for (const finish of [
      "Silver",
      "Satin",
      "Lore",
      "Lava",
      "Magma",
      "Glitter",
      "VertWave",
      "SeaWave",
      "RainbowPillars",
      "FreeForm1",
      "FreeForm2",
      "Tempest",
      "CalendarWave",
    ]) {
      expect(corpus).toContain(finish);
    }
  });

  it.skipIf(!hasDump)(
    "expose un fragment Time pour chaque matériau (idle natif)",
    () => {
      for (const name of LORCANA_MATERIAL_NAMES) {
        const material = lorcanaMaterial(name)!;
        expect(material.fragmentTime, name).toBeTruthy();
        expect(
          existsSync(path.join(SHADERS_DIR, material.fragmentTime!)),
          material.fragmentTime,
        ).toBe(true);
        expect(material.fragmentTime).toContain("SCROLLMODE_TIME");
      }
    },
  );

  for (const name of LORCANA_MATERIAL_NAMES) {
    const material = lorcanaMaterial(name)!;

    describe.skipIf(!hasDump)(name, () => {
      const fragmentPath = path.join(SHADERS_DIR, material.fragment);
      const fragmentTimePath = material.fragmentTime
        ? path.join(SHADERS_DIR, material.fragmentTime)
        : null;

      it("nomme un fragment qui existe et parle WebGL2", () => {
        expect(existsSync(fragmentPath)).toBe(true);
        const source = readFileSync(fragmentPath, "utf8");
        expect(source.startsWith("#version 300 es")).toBe(true);
        expect(source).toContain("#define HLSLCC_ENABLE_UNIFORM_BUFFERS 0");
        expect(source).toContain("#define UNITY_SUPPORTS_UNIFORM_LOCATION 0");
        expect(source).toContain("SV_TARGET0");
      });

      it("remplit chaque sampler que ses fragments déclarent", () => {
        const sources = [readFileSync(fragmentPath, "utf8")];
        if (fragmentTimePath) {
          sources.push(readFileSync(fragmentTimePath, "utf8"));
        }
        const unbound = [
          ...new Set(
            sources.flatMap((source) => [...fragmentSamplers(source)]),
          ),
        ].filter((sampler) => !material.textures[sampler]);
        expect(unbound).toEqual([]);
      });

      it("lie des textures présentes sur disque, ou des rôles connus", () => {
        for (const binding of Object.values(material.textures)) {
          if (binding.file) {
            expect(
              existsSync(path.join(TEXTURES_DIR, binding.file)),
              binding.file,
            ).toBe(true);
            expect(binding.wrap).toBeTruthy();
            expect(binding.filter).toBeTruthy();
            expect(typeof binding.mipmaps).toBe("boolean");
            // La chaîne de mips du client est dans le fichier compressé.
            const { astc } = binding;
            if (astc) {
              expect((astc.levels ?? 1) > 1, astc.file).toBe(binding.mipmaps);
              const bytes = Array.from({ length: astc.levels ?? 1 }, (_, i) =>
                compressedLevelSize(
                  astc.format,
                  Math.max(1, astc.width >> i),
                  Math.max(1, astc.height >> i),
                ),
              ).reduce((sum, size) => sum + size, 0);
              expect(statSync(path.join(TEXTURES_DIR, astc.file)).size).toBe(
                bytes,
              );
            }
          } else {
            expect(KNOWN_ROLES.has(binding.role!), String(binding.role)).toBe(
              true,
            );
          }
        }
      });

      it("ne porte que des valeurs que l'un des fragments déclare", () => {
        // « ses fragments » inclut le sibling USESECONDTOPLAYER : c'est vers lui
        // que `lorcanaMaterialForPrint` bascule dès qu'une carte a un second
        // vernis, et `_SecondHotFoilColor` est la couleur que le matériau Unity
        // porte pour lui — pas une valeur orpheline.
        const sibling = secondTopLayerFragment(name);
        const declared = new Set<string>();
        for (const source of [
          readFileSync(fragmentPath, "utf8"),
          ...(fragmentTimePath ? [readFileSync(fragmentTimePath, "utf8")] : []),
          ...(sibling && existsSync(path.join(SHADERS_DIR, sibling))
            ? [readFileSync(path.join(SHADERS_DIR, sibling), "utf8")]
            : []),
        ]) {
          for (const uniform of fragmentUniforms(source)) declared.add(uniform);
        }
        const orphans = [
          ...Object.keys(material.floats),
          ...Object.keys(material.colors),
        ].filter((uniform) => !declared.has(uniform));
        // Dump may stamp `_SecondHotFoilColor` for the USESECONDTOPLAYER upgrade
        // path even when this fragment has no sibling compiled on disk yet.
        expect(
          orphans.filter((uniform) => uniform !== "_SecondHotFoilColor"),
        ).toEqual([]);
      });
    });
  }
});

describe("USESECONDTOPLAYER", () => {
  const hasDump = LORCANA_MATERIAL_NAMES.length > 0;

  it.skipIf(!hasDump)(
    "bascule MagmaMetallicHotFoil vers le sibling qui sample le 2e masque",
    () => {
      const upgraded = lorcanaMaterialForPrint("CardMagmaMetallicHotFoil", {
        secondVarnishMaskUrl: "/uploads/second.png",
      });
      expect(upgraded?.fragment).toContain("USESECONDTOPLAYER");
      expect(upgraded?.textures._SecondTopLayerMask).toEqual({
        role: "secondVarnishMask",
      });
      expect(upgraded?.colors._SecondHotFoilColor).toBeDefined();
      expect(existsSync(path.join(SHADERS_DIR, upgraded!.fragment))).toBe(true);
      expect(
        readFileSync(path.join(SHADERS_DIR, upgraded!.fragment), "utf8"),
      ).toContain("sampler2D _SecondTopLayerMask");
    },
  );

  it.skipIf(!hasDump)(
    "lie le DistortionTex du 2e CalculateVarnishLayers (sinon sampler noir)",
    () => {
      for (const name of [
        "CardMagmaSnowHotFoil",
        "CardMagmaMetallicHotFoil",
        "CardMagmaChromeRainbowHotFoilMaterial",
        "CardLoreMetallicHotFoil",
        "CardSeaWaveMatteHotFoil",
      ]) {
        const upgraded = lorcanaMaterialForPrint(name, {
          secondVarnishMaskUrl: "/uploads/second.png",
        });
        expect(upgraded, name).toBeTruthy();
        if (!upgraded?.fragment.includes("USESECONDTOPLAYER")) continue;
        const source = readFileSync(
          path.join(SHADERS_DIR, upgraded.fragment),
          "utf8",
        );
        const unbound = [...fragmentSamplers(source)].filter(
          (sampler) => !upgraded.textures[sampler],
        );
        expect(unbound, name).toEqual([]);
        const secondDistortion = Object.keys(upgraded.textures).find((key) =>
          key.includes("b94d50f356ab4aa9980ffc008846a1cd"),
        );
        expect(secondDistortion, name).toBeTruthy();
        expect(upgraded.textures[secondDistortion!]?.file, name).toBeTruthy();
      }
    },
  );

  it.skipIf(!hasDump)(
    "bascule exactement les matériaux dont le frère lit le 2e masque",
    () => {
      const sampling = LORCANA_MATERIAL_NAMES.filter((name) => {
        const sibling = lorcanaMaterial(name)!.fragment.replace(
          "___VARNISHTYPE_",
          "___USESECONDTOPLAYER___VARNISHTYPE_",
        );
        const file = path.join(SHADERS_DIR, sibling);
        return (
          sibling.includes("USESECONDTOPLAYER") &&
          existsSync(file) &&
          readFileSync(file, "utf8").includes("texture(_SecondTopLayerMask")
        );
      });
      const upgraded = LORCANA_MATERIAL_NAMES.filter((name) => {
        const print = lorcanaMaterialForPrint(name, {
          secondVarnishMaskUrl: "/uploads/second.png",
        })!;
        return (
          print.fragment.includes("USESECONDTOPLAYER") &&
          Boolean(print.fragmentTime?.includes("USESECONDTOPLAYER"))
        );
      });
      expect(upgraded).toEqual(sampling);
      expect(upgraded).toContain("CardTinselChromeRainbowHotFoilMaterial");
    },
  );

  it.skipIf(!hasDump)("ne change rien sans second masque", () => {
    const base = lorcanaMaterial("CardMagmaMetallicHotFoil")!;
    const same = lorcanaMaterialForPrint("CardMagmaMetallicHotFoil", {});
    expect(same?.fragment).toBe(base.fragment);
    // Phantom dump role stripped — WebGL must not wait on a 2e masque absent.
    expect(base.textures._SecondTopLayerMask).toBeUndefined();
    expect(same?.textures._SecondTopLayerMask).toBeUndefined();
  });

  it.skipIf(!hasDump)(
    "n'exige pas de 2e masque sur les HotFoil de base (sampler compilé out)",
    () => {
      for (const name of [
        "CardMagmaSnowHotFoil",
        "CardMagmaMetallicHotFoil",
        "CardMagmaChromeRainbowHotFoilMaterial",
        "CardLoreMetallicHotFoil",
        "CardSeaWaveMatteHotFoil",
      ]) {
        const material = lorcanaMaterial(name)!;
        expect(material.fragment.includes("USESECONDTOPLAYER"), name).toBe(
          false,
        );
        expect(material.textures._SecondTopLayerMask, name).toBeUndefined();
      }
    },
  );

  it("ne invente pas de sibling pour Silver (pas de variante HotFoil)", () => {
    expect(secondTopLayerFragment("CardFoilSilver")).toBeNull();
    if (!hasDump) return;
    const same = lorcanaMaterialForPrint("CardFoilSilver", {
      secondVarnishMaskUrl: "/uploads/second.png",
    });
    expect(same?.fragment).toBe("CardFoilSilver.frag");
  });
});

describe("CardMagmaSnowHotFoil APK fidelity", () => {
  const hasDump = LORCANA_MATERIAL_NAMES.includes("CardMagmaSnowHotFoil");

  it.skipIf(!hasDump)(
    "garde les reglages Snow de l'APK (pas de HotFoilColor)",
    () => {
      const material = lorcanaMaterial("CardMagmaSnowHotFoil")!;
      // Snow ne lit pas _HotFoilColor : sa plaque garde la teinte du matériau.
      expect(material.colors._HotFoilColor).toBeUndefined();
      expect(material.colors._VarnishLightColor).toEqual([
        0.858824, 0.937255, 0.952941, 1.0,
      ]);
      expect(material.keywords).toContain("_HOTFOILSURFACE_SNOW");
      expect(material.fragment).toContain("HOTFOILSURFACE_SNOW");
    },
  );

  it.skipIf(!hasDump)(
    "Metallic stamp via HotFoilColor, lighting via VarnishLight",
    () => {
      const material = lorcanaMaterial("CardMagmaMetallicHotFoil")!;
      expect(material.colors._HotFoilColor).toBeDefined();
      expect(material.colors._VarnishLightColor).toBeDefined();
    },
  );

  it.skipIf(!hasDump)("bind chaque sampler Snow (tilt + time)", () => {
    const material = lorcanaMaterial("CardMagmaSnowHotFoil")!;
    for (const frag of [material.fragment, material.fragmentTime]) {
      expect(frag).toBeTruthy();
      const source = readFileSync(path.join(SHADERS_DIR, frag!), "utf8");
      const unbound = [...fragmentSamplers(source)].filter(
        (sampler) => !material.textures[sampler],
      );
      expect(unbound, frag).toEqual([]);
    }
  });

  it.skipIf(!hasDump)("garde l'anisotropie réglée dans le client", () => {
    const pattern = Object.values(
      lorcanaMaterial("CardFoilGlitter")!.textures,
    ).find((binding) => binding.file === "glitterpattern.webp");
    expect(pattern).toMatchObject({ wrap: "repeat", aniso: 8 });
  });

  it.skipIf(!hasDump)("chaque matériau porte les défauts de son graphe", () => {
    for (const name of LORCANA_MATERIAL_NAMES) {
      const material = lorcanaMaterial(name)!;
      expect(material.shaderDefaults?.source, name).toContain(material.graph);
      expect(lorcanaMaterial(name)).toBe(material);
    }
  });
});
