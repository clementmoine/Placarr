/**
 * Finish → CSS id + Unity frag stem matrix (Pokémon Live + Lorcana).
 * Locks the audit gap: every known finish resolves to a CSS look, and every
 * WebGL leaf has a dumped `.frag` when the shader tree is present.
 */
import { existsSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { HOUSE_FOIL_FALLBACK_CSS_ID } from "@/core/render/foil/backend";
import { HOLO_SHADER_IDS } from "@/core/render/holoShaderIds";
import {
  finishCssMap,
  resolveCssRecipe as resolveLorcanaCss,
} from "@/effects/lorcana/cssRecipes";
import { houseFoil } from "@/effects/pokemon/houseFoils";
import { POKEMON_MATERIAL_NAMES } from "@/effects/pokemon/materials";
import { packShadersDir } from "@/lib/packPaths";

const CSS_LOOK_IDS = new Set<string>([
  ...(HOLO_SHADER_IDS as readonly string[]),
  HOUSE_FOIL_FALLBACK_CSS_ID,
]);

const POKEMON_SHADERS = packShadersDir("pokemon");
const LORCANA_SHADERS = packShadersDir("lorcana");

function listFragStems(dir: string): Set<string> {
  if (!existsSync(dir)) return new Set();
  return new Set(
    readdirSync(dir)
      .filter((name) => name.endsWith(".frag"))
      .map((name) => name.replace(/\.frag$/i, "")),
  );
}

describe("leaf → shader matrix (Pokémon Live)", () => {
  it.skipIf(!existsSync(POKEMON_SHADERS))(
    "every pack material leaf has a dumped .frag",
    () => {
      const stems = listFragStems(POKEMON_SHADERS);
      expect(stems.size).toBeGreaterThan(0);
      for (const name of POKEMON_MATERIAL_NAMES) {
        // Une finition maison répond du shader client qu'elle reprend.
        const leaf = houseFoil(name)?.base ?? name;
        expect(stems.has(leaf), `missing frag ${name}`).toBe(true);
      }
    },
  );
});

describe("finish → CSS matrix (Lorcana)", () => {
  it("finishCssMap values resolve to a known CSS look or house flare", () => {
    for (const [finish, cssId] of Object.entries(finishCssMap())) {
      const resolved = resolveLorcanaCss(finish, null).finishShaderId;
      expect(resolved, finish).toBeTruthy();
      expect(
        CSS_LOOK_IDS.has(resolved!) ||
          resolved === cssId ||
          resolved === HOUSE_FOIL_FALLBACK_CSS_ID,
        `${finish} → map=${cssId} resolved=${resolved}`,
      ).toBe(true);
    }
  });

  it.skipIf(!existsSync(LORCANA_SHADERS))(
    "Lorcana shader dump is non-empty (tilt/time siblings audited elsewhere)",
    () => {
      expect(listFragStems(LORCANA_SHADERS).size).toBeGreaterThan(0);
    },
  );
});
