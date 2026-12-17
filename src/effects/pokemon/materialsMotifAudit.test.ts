import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { timeGlobals } from "@/core/render/foil/scene";
import { unsetFragmentUniforms } from "@/core/render/foil/unsetUniforms";
import { packMaterialSheetsPath, packShadersDir } from "@/lib/packPaths";

import {
  listPokemonMaterialNames,
  paperMaterial,
  sharedMotifStems,
} from "./materials";
import { readJsonFile } from "@/lib/fs/jsonFile";

const SHARED_MOTIFS_PATH = path.join(
  path.dirname(packMaterialSheetsPath("pokemon")),
  "shared-motifs.json",
);

function loadDumpMotifs(): Record<string, Record<string, string>> {
  return readJsonFile<Record<string, Record<string, string>>>(
    SHARED_MOTIFS_PATH,
  );
}

/** Spectrum-ish slots — an override that disagrees with dump is almost always wrong. */
const SPECTRUM_SLOTS = [
  "_SpectrumTexture",
  "_SpectrumTex",
  "_Spectrum_Tex",
  "_Spectrum",
  "_SpectrumBright",
  "_HolofoilSpectrumTexture",
  "_speccyspect",
];

describe("Pokémon foil motif audit", () => {
  it("override never replaces a dump spectrum plate with a different stem", () => {
    const dump = loadDumpMotifs();
    const conflicts: string[] = [];
    for (const [leaf, dumpSlots] of Object.entries(dump)) {
      const merged = sharedMotifStems(leaf);
      for (const slot of SPECTRUM_SLOTS) {
        const dumped = dumpSlots[slot];
        const live = merged[slot];
        if (dumped && live && dumped !== live) {
          conflicts.push(`${leaf}.${slot}: dump=${dumped} live=${live}`);
        }
      }
    }
    expect(conflicts).toEqual([]);
  });

  it("dump spectrum leaves stay vivid (no DesaturateOneSide wash)", () => {
    for (const leaf of [
      "CrackedIce",
      "SolidColor",
      "Celebrations",
      "Rainbow",
    ]) {
      const m = paperMaterial(leaf);
      expect(m, leaf).toBeTruthy();
      const files = Object.values(m!.textures)
        .map((t) => (typeof t === "string" ? t : t?.file))
        .filter(Boolean)
        .join(" ");
      expect(files, leaf).not.toMatch(/DesaturateOneSide/);
      expect(files, leaf).not.toMatch(/FX_T_Spectrum_Celebration/);
    }
  });

  it("AceFoil binds dump shine + spectrum slots the frag samples", () => {
    const m = paperMaterial("AceFoil")!;
    expect(m.textures._CrossTexture?.file).toContain(
      "T_Holofoil_Mask_RadiantHolo_RG_X_Grad_5",
    );
    expect(m.textures._Foil_Shine_Thin?.file).toContain(
      "T_Holofoil_Mask_Bar_Wide_Single",
    );
    expect(m.textures._Foil_Fake_Shine_Tex?.file).toContain(
      "T_Holofoil_Shine_Wide",
    );
    expect(m.textures._SpectrumTexture?.file).toContain(
      "FX_T_Spectrum_Squares_Hue",
    );
    // Dead override slots must stay unbound.
    expect(m.textures._FoilShineTexture).toBeUndefined();
    expect(m.textures._speccyspect).toBeUndefined();
  });

  it("aucun fragment du dump ne lit le temps du foil sans le recevoir", () => {
    const readers: string[] = [];
    for (const name of listPokemonMaterialNames()) {
      const material = paperMaterial(name)!;
      const source = readFileSync(
        path.join(packShadersDir("pokemon"), material.fragment!),
        "utf8",
      );
      if (!source.includes("_GlobalHolofoilAnimTime")) continue;
      readers.push(name);
      expect(unsetFragmentUniforms(source, material), name).toEqual([]);
    }
    expect(readers.length).toBeGreaterThan(0);
  });

  it("aucun finish servi ne multiplie deux temps (il accélérerait sans fin)", () => {
    const faulty: string[] = [];
    for (const name of listPokemonMaterialNames()) {
      const material = paperMaterial(name)!;
      const source = readFileSync(
        path.join(packShadersDir("pokemon"), material.fragment!),
        "utf8",
      );
      const times = timeGlobals(material.scene).map((global) => global.name);
      if (
        times.some((time) =>
          new RegExp(`_Time\\.\\w+ \\* ${time}\\b`).test(source),
        )
      ) {
        faulty.push(name);
      }
    }
    // Né dans la version qui a le défaut : aucune version à vitesse constante.
    // Aucune carte ne le porte.
    expect(faulty.filter((name) => name !== "DoubleRainbow")).toEqual([]);
  });

  it("aucun finish servi ne lit le facteur de vitesse sans le recevoir", () => {
    for (const name of listPokemonMaterialNames()) {
      const material = paperMaterial(name)!;
      const source = readFileSync(
        path.join(packShadersDir("pokemon"), material.fragment!),
        "utf8",
      );
      if (!source.includes("_GlobalReducedMotionSetting")) continue;
      expect(unsetFragmentUniforms(source, material), name).toEqual([]);
    }
  });
});
