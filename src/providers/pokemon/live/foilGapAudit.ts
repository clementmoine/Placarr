/**
 * Audit des écarts de foil Pokémon pour l'admin (statut foil) : ce que le
 * dump Live et les CSS vendorisées contiennent et que Placarr ne sait pas
 * encore rendre. Déclaré au hub par `catalog.hubHooks.foilGapAudit` (ADR-050).
 */
import "@/lib/foilMetaLoad.server";

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { unsetFragmentUniforms } from "@/core/render/foil/unsetUniforms";
import { POKEMON_HOLO_SHADER_IDS } from "@/core/render/holoShadersPokemon";
import { SIMEY_HOLO_SHADER_IDS } from "@/core/render/holoShadersSimey";
import { isCssFinishFallbackOnly } from "@/effects/pokemon/cssRecipes";
import { listPokemonFoilNames } from "@/effects/pokemon/foilNames";
import {
  listPokemonMaterialNames,
  paperMaterial,
  POKEMON_MAT_ALIASES,
  sharedMotifStems,
} from "@/effects/pokemon/materials";
import { fileMtimeMs as mtimeOrZero } from "@/lib/fs/dirs";
import {
  packCardsDir,
  packShadersDir,
  pokemonSimeyCssCardsDir,
} from "@/lib/packPaths";
import { foilPackDir } from "@/lib/runtimeData";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";
import type { FoilGapItem, PackFoilGapAudit } from "@/types/cataloguePackHooks";

import {
  extraLiveFragStems,
  liveLeavesMissingSharedMotifs,
  simeyCssGaps,
} from "./foilGapMaps";

const SIMEY_TREES = [
  { id: "poke-holo" as const, dir: () => pokemonSimeyCssCardsDir("poke-holo") },
  { id: "poke-151" as const, dir: () => pokemonSimeyCssCardsDir("poke-151") },
] as const;

function listFragStems(shadersDir: string): string[] {
  if (!existsSync(shadersDir)) return [];
  return readdirSync(shadersDir)
    .filter((name) => name.endsWith(".frag"))
    .map((name) => name.replace(/\.frag$/i, ""));
}

function listSimeyCssFiles(): Array<{ tree: string; stem: string }> {
  const out: Array<{ tree: string; stem: string }> = [];
  for (const tree of SIMEY_TREES) {
    const dir = tree.dir();
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".css")) continue;
      out.push({ tree: tree.id, stem: name.replace(/\.css$/i, "") });
    }
  }
  return out;
}

/** Uniformes qu'un fragment lit et que rien ne pose (ils valent 0). */
function unsetUniforms(
  shadersDir: string,
): Array<{ leaf: string; uniform: string }> {
  return listPokemonMaterialNames().flatMap((leaf) => {
    const material = paperMaterial(leaf);
    if (!material?.fragment) return [];
    const file = path.join(shadersDir, material.fragment);
    if (!existsSync(file)) return [];
    return unsetFragmentUniforms(readFileSync(file, "utf8"), material).map(
      (uniform) => ({ leaf, uniform }),
    );
  });
}

function apkGatedItems(): FoilGapItem[] {
  const items: FoilGapItem[] = [];
  const back = path.join(packCardsDir(POKEMON_PACK_ID), "back.webp");
  const uv = path.join(foilPackDir(POKEMON_PACK_ID), "card-uv-rect.json");
  if (!existsSync(back)) {
    items.push({
      id: "pokemon-back",
      section: "apk-gated",
      detail: "data/pokemon/cards/back.webp missing — APK or CDN hunt",
      apkGated: true,
    });
  }
  if (!existsSync(uv)) {
    items.push({
      id: "pokemon-uv",
      section: "apk-gated",
      detail: "data/pokemon/foil/card-uv-rect.json missing — pin or APK mesh",
      apkGated: true,
    });
  }
  return items;
}

export const pokemonFoilGapAudit: PackFoilGapAudit = {
  stamp: () =>
    [
      mtimeOrZero(packShadersDir(POKEMON_PACK_ID)),
      mtimeOrZero(foilPackDir(POKEMON_PACK_ID)),
      mtimeOrZero(pokemonSimeyCssCardsDir("poke-holo")),
      mtimeOrZero(pokemonSimeyCssCardsDir("poke-151")),
    ].join(":"),
  run: () => {
    const dumpFrags = listFragStems(packShadersDir(POKEMON_PACK_ID));
    const foilNames = listPokemonFoilNames();
    const sheetAliases = Object.keys(POKEMON_MAT_ALIASES);

    const missingSharedMotifs = liveLeavesMissingSharedMotifs({
      foilNames,
      sheetAliases,
      hasShared: (name) => Object.keys(sharedMotifStems(name)).length > 0,
    });

    // New frags on disk that longest-first list already includes → empty extras
    // when names come from disk. Still report frags with no motif map.
    const extraFrags = extraLiveFragStems(dumpFrags, foilNames);

    const fallbackOnlyLeaves = foilNames
      .filter((n) => n !== "NonFoil")
      .filter((n) => isCssFinishFallbackOnly(n));

    const simeyUnported = simeyCssGaps({
      files: listSimeyCssFiles(),
      portedIds: new Set<string>([
        ...SIMEY_HOLO_SHADER_IDS,
        ...POKEMON_HOLO_SHADER_IDS,
      ]),
    });

    const uniformsWithoutValue = unsetUniforms(packShadersDir(POKEMON_PACK_ID));

    const items: FoilGapItem[] = [
      ...extraFrags.map((f) => ({
        id: `frag-${f}`,
        section: "pokemon-webgl-extra-frag",
        detail: f,
      })),
      ...missingSharedMotifs.map((f) => ({
        id: `motif-${f}`,
        section: "pokemon-webgl-missing-motifs",
        detail: f,
      })),
      ...uniformsWithoutValue.map(({ leaf, uniform }) => ({
        id: `uniform-${leaf}-${uniform}`,
        section: "pokemon-webgl-unset-uniform",
        detail: `${leaf} reads ${uniform}, nothing sets it (stays 0)`,
      })),
      ...fallbackOnlyLeaves.map((f) => ({
        id: `css-${f}`,
        section: "pokemon-css-fallback",
        detail: `${f} → pack default only — port look or alias`,
      })),
      ...simeyUnported.map((g) => ({
        id: `simey-${g.tree}-${g.stem}`,
        section: "simey-unported",
        detail: `${g.tree}/${g.stem}.css → expect ${g.expectedId}`,
      })),
      ...apkGatedItems(),
    ];
    return {
      items,
      details: {
        webgl: {
          dumpFragCount: dumpFrags.length,
          knownLeafCount: foilNames.length,
          extraFrags,
          missingSharedMotifs,
          uniformsWithoutValue,
        },
        css: { fallbackOnlyLeaves, simeyUnported },
      },
    };
  },
};
