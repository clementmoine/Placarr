import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { materialManifestsFromTypeTrees } from "@/lib/unity/materialManifest";
import { repoRoot } from "@/providers/shared/foilPaths";

import { mergeLaminates, withLaminates } from "./cardLaminates";
import type { MaterialManifestRow } from "./extractCardTextures";

function row(extra: Partial<MaterialManifestRow>): MaterialManifestRow {
  return {
    bundle: "rsv10-5_en_001",
    variant: "std",
    shaderPath: "",
    foil: "FlatSilver",
    cardTex: "",
    maskTex: "",
    matPath: "",
    coldFoil: "",
    etch: "",
    ...extra,
  };
}

describe("champ _cc du manifeste", () => {
  it("est lu, et vaut null quand le client ne l'écrit pas", () => {
    const read = materialManifestsFromTypeTrees([
      { m_Name: "MaterialManifest_sph", _cc: "TEX_SVPokeBall" },
      { m_Name: "MaterialManifest", _cc: "" },
      { m_Name: "MaterialManifest_ph" },
    ] as never);
    expect(read.map((m) => m._cc)).toEqual(["TEX_SVPokeBall", null, null]);
  });
});

describe("mergeLaminates", () => {
  it("range la plaque par carte et variante, rien pour une carte sans laminé", () => {
    const file = mergeLaminates(null, [
      row({ manifest: "MaterialManifest", laminate: "" }),
      row({ manifest: "MaterialManifest_sph", laminate: "TEX_SVPokeBall" }),
      row({ manifest: "MaterialManifest_mph", laminate: "TEX_SVMasterBall" }),
    ]);
    expect(file.cards).toEqual({
      "rsv10-5_en_001::mph": { foil: "FlatSilver", plate: "TEX_SVMasterBall" },
      "rsv10-5_en_001::sph": { foil: "FlatSilver", plate: "TEX_SVPokeBall" },
    });
    expect(file.source).toContain("_cc");
    expect(file.read).toEqual(["rsv10-5_en"]);
  });

  it("garde une carte non relue, retire un laminé que la carte n'a plus", () => {
    const previous = {
      cards: {
        "a_en_001::std": { foil: "SunPillar", plate: "TEX_SouthernCross" },
        "rsv10-5_en_001::std": {
          foil: "SunPillar",
          plate: "TEX_SouthernCross",
        },
      },
    };
    const file = mergeLaminates(previous, [
      row({ manifest: "MaterialManifest", laminate: "" }),
    ]);
    expect(Object.keys(file.cards)).toEqual(["a_en_001::std"]);
  });

  it("une carte qui n'a qu'une illustration alternative est sa version standard", () => {
    const alt = row({
      bundle: "svalt_en_206",
      manifest: "MaterialManifest_alt",
      laminate: "TEX_SouthernCross",
    });
    expect(Object.keys(mergeLaminates(null, [alt]).cards)).toEqual([
      "svalt_en_206::std",
    ]);
    const both = mergeLaminates(null, [
      alt,
      row({ ...alt, manifest: "MaterialManifest", laminate: "" }),
    ]);
    expect(Object.keys(both.cards)).toEqual(["svalt_en_206::alt"]);
  });

  it("un relevé d'avant ce champ ne dit rien, pas même l'absence de laminé", () => {
    const file = mergeLaminates(null, [row({})]);
    expect(file.cards).toEqual({});
    expect(file.read).toEqual([]);
  });
});

describe("withLaminates", () => {
  const bundle = path.join(
    repoRoot(),
    "data/pokemon/staging/cdn-bundles/rsv10-5_en_001",
  );

  it("ne relit pas un relevé complet", () => {
    expect(withLaminates([row({ laminate: "" })], "/absent")).toBeNull();
  });

  it.skipIf(!existsSync(bundle))("complète un ancien relevé", () => {
    const rows = withLaminates([row({}), row({}), row({}), row({})], bundle);
    expect(
      rows
        ?.map((r) => r.laminate)
        .filter(Boolean)
        .sort(),
    ).toEqual(["TEX_SVMasterBall", "TEX_SVPokeBall"]);
  });
});
