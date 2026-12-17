/**
 * Audit des écarts de foil Pokémon pour l'admin (statut foil) : ce que le
 * dump Live et les CSS vendorisées contiennent et que Placarr ne sait pas
 * encore rendre. Déclaré au hub par `catalog.hubHooks.foilGapAudit` (ADR-050).
 */
import "@/lib/foilMetaLoad.server";

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import { listPokemonFoilNames } from "@/effects/pokemon/foilNames";
import { liveFoilRarityCodes } from "@/effects/pokemon/liveCardsIndex";
import { sharedMotifStems } from "@/effects/pokemon/materials";
import {
  loadSimeySheets,
  SIMEY_RARITY_CODES,
  unusedSimeyRarities,
} from "@/effects/pokemon/simeyStyle";
import { fileMtimeMs as mtimeOrZero } from "@/lib/fs/dirs";
import { packCardsDir, packShadersDir } from "@/lib/packPaths";
import { foilPackDir } from "@/lib/runtimeData";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";
import type { FoilGapItem, PackFoilGapAudit } from "@/types/cataloguePackHooks";

import {
  extraLiveFragStems,
  liveLeavesMissingSharedMotifs,
} from "./foilGapMaps";

function listFragStems(shadersDir: string): string[] {
  if (!existsSync(shadersDir)) return [];
  return readdirSync(shadersDir)
    .filter((name) => name.endsWith(".frag"))
    .map((name) => name.replace(/\.frag$/i, ""));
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
    ].join(":"),
  run: () => {
    const dumpFrags = listFragStems(packShadersDir(POKEMON_PACK_ID));
    const foilNames = listPokemonFoilNames();

    const missingSharedMotifs = liveLeavesMissingSharedMotifs({
      foilNames,
      hasShared: (name) => Object.keys(sharedMotifStems(name)).length > 0,
    });

    // New frags on disk that longest-first list already includes → empty extras
    // when names come from disk. Still report frags with no motif map.
    const extraFrags = extraLiveFragStems(dumpFrags, foilNames);

    // Rareté nouvelle chez TCG Live : elle porte le style ordinaire en attendant.
    const unmappedRarities = liveFoilRarityCodes().filter(
      (code) => !SIMEY_RARITY_CODES.has(code),
    );
    // Style nouveau chez Simey : aucune carte ne l'appelle encore.
    const sheets = loadSimeySheets();
    const unusedStyles = sheets ? unusedSimeyRarities(sheets) : [];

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
      ...unmappedRarities.map((code) => ({
        id: `css-${code}`,
        section: "pokemon-css-rarity",
        detail: `${code} → rareté sans style choisi (simeyStyle.ts)`,
      })),
      ...unusedStyles.map((rarity) => ({
        id: `simey-${rarity}`,
        section: "simey-unused",
        detail: `« ${rarity} » → style qu'aucune rareté n'appelle`,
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
        },
        css: { unmappedRarities, unusedStyles },
      },
    };
  },
};
