/**
 * Regression audit: Live foil_effect / MAT / frag / SHARED layers stay in sync.
 * Runs against local dump + liveFoilMasks.json when present (skip otherwise).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { restoreOpaqueFoilOutput } from "@/core/render/foil/webgl/renderer";
import {
  defaultTexture,
  slotFallback,
} from "@/core/render/foil/shaderDefaults";
import { foilTextureFile } from "@/effects/foilTextureFile";
import "@/lib/foilMetaLoad.server";
import { packLiveFoilMasksPath, packMaterialSheetsPath } from "@/lib/packPaths";

import { listPokemonEffectFoilNames } from "./foilNames";
import { houseFoil } from "./houseFoils";
import { liveFoilMaskForBundle } from "./liveFoilMasks";
import {
  POKEMON_MATERIAL_NAMES,
  paperMaterial,
  sharedMotifStems,
} from "./materials";
import { readJsonFile } from "@/lib/fs/jsonFile";

const SHARED_DIR = path.join(
  process.cwd(),
  "data",
  "pokemon",
  "foil",
  "textures",
);
const SHADERS_DIR = path.join(
  process.cwd(),
  "data",
  "pokemon",
  "foil",
  "shaders",
);
const SHEETS_PATH = packMaterialSheetsPath("pokemon");
const MASKS_PATH = packLiveFoilMasksPath("pokemon");

/** Card surfaces are bound at draw time from art/etch URLs. */
const CARD_SURFACE_SLOTS = new Set([
  "_CardColorDiffuse",
  "_CardEtch",
  "_CardWhitePlateMask",
  "_CardColdFoilMask",
]);

const hasDump =
  existsSync(SHADERS_DIR) &&
  existsSync(SHEETS_PATH) &&
  existsSync(path.join(path.dirname(SHEETS_PATH), "shaderProps.json")) &&
  existsSync(path.join(SHARED_DIR, "TEX_SouthernCross.webp"));

/**
 * Vrai pour un échantillonneur que le client ne déclare ni ne remplit et que le
 * fragment ne lit qu'en un point (UV × 5e-8 + constante) : une graine, la même
 * pour toute la face. Sa texture ne dessine rien ; le repli neutre du moteur
 * suffit. Son nom est un numéro que chaque version du client change, rien ne
 * doit donc le citer.
 */
function readsOnePointOnly(source: string, slot: string): boolean {
  const reads = [
    ...source.matchAll(
      new RegExp(`texture\\(${slot}, (\\w+)\\.(\\w+)\\)`, "g"),
    ),
  ];
  return (
    reads.length > 0 &&
    reads.every((read) => {
      const assigned = [
        ...source
          .slice(0, read.index)
          .matchAll(new RegExp(`\\b${read[1]}(?:\\.(\\w+))? = ([^;]+);`, "g")),
      ].at(-1);
      const scale = /vs_TEXCOORD0\.\w+ \* vec\d\(([^)]+)\)/
        .exec(assigned?.[2] ?? "")?.[1]
        ?.split(",");
      // Seules comptent les composantes lues : `.zw` d'un vec4 a son échelle.
      const components = assigned?.[1] ?? "xyzw";
      return Boolean(
        scale &&
        [...read[2]!].every((component) => {
          const value = scale[components.indexOf(component)];
          return value !== undefined && Math.abs(Number(value)) < 1e-6;
        }),
      );
    })
  );
}

describe("pokemon foil layer audit", () => {
  it.skipIf(!hasDump)("every pack material has a dumped frag + sheet", () => {
    const sheets = readJsonFile<Record<string, unknown>>(SHEETS_PATH);
    for (const name of POKEMON_MATERIAL_NAMES) {
      // Une finition maison répond du shader client qu'elle reprend.
      const leaf = houseFoil(name)?.base ?? name;
      expect(
        existsSync(path.join(SHADERS_DIR, `${leaf}.frag`)),
        `missing frag ${name}`,
      ).toBe(true);
      expect(sheets[leaf], `missing sheet ${name}`).toBeTruthy();
      expect(paperMaterial(name)).toBeTruthy();
    }
  });

  it.skipIf(!hasDump)(
    "SHARED motifs exist on disk for every declared slot",
    () => {
      for (const name of POKEMON_MATERIAL_NAMES) {
        for (const [slot, stem] of Object.entries(sharedMotifStems(name))) {
          const webp = path.join(SHARED_DIR, foilTextureFile(stem));
          const png = path.join(SHARED_DIR, `${stem}.png`);
          expect(
            existsSync(webp) || existsSync(png),
            `${name}.${slot} → ${stem}`,
          ).toBe(true);
        }
      }
    },
  );

  it.skipIf(!hasDump)(
    "tout échantillonneur a une texture liée, un défaut de shader attesté, ou ne sert que de graine",
    () => {
      const samplerRe = /uniform\s+(?:mediump\s+)?sampler2D\s+(\w+)\s*;/g;
      const unbound: string[] = [];
      for (const name of POKEMON_MATERIAL_NAMES) {
        const mat = paperMaterial(name);
        if (!mat?.fragment) continue;
        const fragPath = path.join(SHADERS_DIR, mat.fragment);
        if (!existsSync(fragPath)) continue;
        const src = readFileSync(fragPath, "utf8");
        for (const m of src.matchAll(samplerRe)) {
          const slot = m[1]!;
          if (CARD_SURFACE_SLOTS.has(slot) || mat.textures[slot]) continue;
          if (defaultTexture(mat.shaderDefaults, slot)) continue;
          if (readsOnePointOnly(src, slot)) continue;
          unbound.push(`${name}.${slot}`);
        }
      }
      expect(unbound, unbound.join("\n")).toEqual([]);
    },
  );

  it.skipIf(!hasDump)(
    "prepareFragment forces opaque SV_Target0 (Unity RT ignored α)",
    () => {
      /*
        Live HoloFoil is a *single* GLES pass that composites art + whiteplate
        + etch + motifs into an opaque Unity RT. FlatSilver/SvUltra dumps still
        write `SV_Target0.w = 0.0` — fine on an opaque target, invisible when
        the same frag feeds a WebGL canvas composited over the page.
      */
      const translucent: string[] = [];
      for (const name of readdirSync(SHADERS_DIR)) {
        if (!name.endsWith(".frag")) continue;
        const raw = readFileSync(path.join(SHADERS_DIR, name), "utf8");
        const prepared = restoreOpaqueFoilOutput(raw);
        const matches = [...prepared.matchAll(/SV_Target0\.w\s*=\s*([^;]+);/g)];
        const last = matches.at(-1)?.[1]?.trim();
        if (last !== "1.0" && last !== "1") {
          translucent.push(`${name}: w=${last ?? "missing"}`);
        }
      }
      expect(translucent, translucent.join("\n")).toEqual([]);
    },
  );

  it.skipIf(!existsSync(MASKS_PATH))(
    "liveFoilMasks keys are bundle::variant (no stem collisions)",
    () => {
      const map = readJsonFile<Record<string, string>>(MASKS_PATH);
      const keys = Object.keys(map);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(key.includes("::"), key).toBe(true);
      }
      // Spot-check against whatever CastAndCure entry the local dump has.
      const castKey = keys.find((k) => map[k] === "CastAndCure");
      if (castKey) {
        const [stem, variant] = castKey.split("::");
        expect(liveFoilMaskForBundle(stem, { variant })).toBe("CastAndCure");
      }
      // Laminate siblings must not overwrite each other when both present.
      const sph = liveFoilMaskForBundle("rsv10-5_de_001", { variant: "sph" });
      const mph = liveFoilMaskForBundle("rsv10-5_de_001", { variant: "mph" });
      if (sph || mph) {
        expect(sph).toBe("ReverseLaminatePokeBall");
        expect(mph).toBe("ReverseLaminateMasterBall");
      }
    },
  );

  it("pack lists every foil leaf", () => {
    for (const name of listPokemonEffectFoilNames()) {
      expect(POKEMON_MATERIAL_NAMES).toContain(name);
    }
  });

  it.skipIf(!hasDump)(
    "une plaque de carte absente prend le défaut que son shader déclare",
    () => {
      const etch = (name: string) =>
        slotFallback(paperMaterial(name)!, "_CardEtch").rgba.slice(0, 3);
      // Lu dans `shaderProps.json` : le défaut n'est pas le même partout.
      expect(etch("Stamped")).toEqual([255, 255, 255]);
      expect(etch("Cosmos")).toEqual([0, 0, 0]);
      expect(etch("AceFoil")).toEqual([128, 128, 128]);
    },
  );
});
