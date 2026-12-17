import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { loadMaterialSheets } from "@/lib/foilMetaLoad";
import "@/lib/foilMetaLoad.server";
import { readJsonFile } from "@/lib/fs/jsonFile";

import {
  foilManifestToShader,
  isPokemonPlainPrintLeaf,
  listPokemonEffectFoilNames,
  listPokemonFoilNames,
} from "./foilNames";

describe("foilManifestToShader", () => {
  it.each([
    ["Rainbow", "Rainbow"],
    ["HoloFoil_Rainbow_Amplify_J", "Rainbow"],
    ["Standard_NonFoil_J", "NonFoil"],
    ["HoloFoil_SvHolo_Something", "SvHolo"],
    ["TPCi/Cards3D/HoloFoil/SunLava", "SunLava"],
    ["Cards/Foil/HoloFoil_FlatSilver_X", "FlatSilver"],
    ["HoloFoil_SWSecret_J", "SwSecret"],
    ["swsecret", "SwSecret"],
    ["HoloFoil_Cracked_Ice_Amplify_J", "CrackedIce"],
    ["PikachuFoil", "PikachuFoil"],
    ["TPCi/Cards3D/HoloFoil/PikachuFoil", "PikachuFoil"],
    ["ClassicFoil", "ClassicFoil"],
    ["RGBFoil", "RGBFoil"],
    ["Celebrations", "Celebrations"],
    ["", null],
    ["UnknownFoil_XYZ", null],
  ] as const)("%s → %s", (input, expected) => {
    expect(foilManifestToShader(input)).toBe(expected);
  });
});

const CARDS_FILE = path.join(process.cwd(), "data/pokemon/cards.json");

it.skipIf(!existsSync(CARDS_FILE))(
  "chaque nom porté par une carte mène à un matériau du client, sans table",
  () => {
    const cards =
      readJsonFile<Record<string, Record<string, { foil: string }>>>(
        CARDS_FILE,
      );
    const foils = new Set(
      Object.values(cards).flatMap((variants) =>
        Object.values(variants).map(({ foil }) => foil),
      ),
    );
    const sheets = loadMaterialSheets();
    expect(foils.size).toBeGreaterThan(0);
    for (const foil of foils) {
      expect(sheets, foil).toHaveProperty([foilManifestToShader(foil) ?? ""]);
    }
  },
);

describe("NonFoil vs effect lists", () => {
  it("keeps NonFoil in inventory but hides it from effect pickers", () => {
    expect(listPokemonFoilNames()).toContain("NonFoil");
    expect(isPokemonPlainPrintLeaf("NonFoil")).toBe(true);
    expect(listPokemonEffectFoilNames()).not.toContain("NonFoil");
    expect(listPokemonEffectFoilNames().length).toBe(
      listPokemonFoilNames().length - 1,
    );
  });
});
