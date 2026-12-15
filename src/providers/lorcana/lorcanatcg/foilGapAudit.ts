/**
 * Audit des écarts de foil Lorcana pour l'admin (statut foil) : ce que le
 * site et le catalogue annoncent et que Placarr ne sait pas encore rendre.
 * Déclaré au hub par `catalog.hubHooks.foilGapAudit` (ADR-050).
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import {
  isCssFinishFallbackOnly,
  isCssVarnishFallbackOnly,
} from "@/effects/lorcana/cssRecipes";
import { fileMtimeMs as mtimeOrZero } from "@/lib/fs/dirs";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { packCardsDir, packLogsDir, packShadersDir } from "@/lib/packPaths";
import { foilPackDir } from "@/lib/runtimeData";
import type { FoilGapItem, PackFoilGapAudit } from "@/types/cataloguePackHooks";

import { lorcanaCatalogueCssGaps, lorcanaWebStemGaps } from "./foilGapMaps";
import { LORCANA_PACK_ID, lorcanaTcgDbPath } from "./indexStore";

function listFragStems(shadersDir: string): string[] {
  if (!existsSync(shadersDir)) return [];
  return readdirSync(shadersDir)
    .filter((name) => name.endsWith(".frag"))
    .map((name) => name.replace(/\.frag$/i, ""));
}

function readUnlistedStems(): string[] {
  const sourcePath = path.join(packLogsDir(LORCANA_PACK_ID), "web-source.json");
  if (!existsSync(sourcePath)) return [];
  try {
    const raw = readJsonFile<{
      unlistedStems?: unknown;
    }>(sourcePath);
    return Array.isArray(raw.unlistedStems)
      ? raw.unlistedStems.filter((s): s is string => typeof s === "string")
      : [];
  } catch {
    return [];
  }
}

function webDumpStemsOnDisk(): string[] {
  const dir = path.join(foilPackDir(LORCANA_PACK_ID), "web");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => /\.(jpe?g|png|webp)$/i.test(n))
    .map((n) => n.replace(/\.(jpe?g|png|webp)$/i, "").toLowerCase())
    .sort();
}

function listCatalogueFoilMeta(): {
  finishes: string[];
  varnishes: string[];
} {
  const dbPath = lorcanaTcgDbPath();
  if (!existsSync(dbPath)) return { finishes: [], varnishes: [] };
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const finishes = new Set<string>();
      const varnishes = new Set<string>();
      const rows = db
        .prepare(
          `SELECT foil_types_json AS foilTypesJson, varnish_type AS varnishType
           FROM prints`,
        )
        .all() as Array<{
        foilTypesJson: string | null;
        varnishType: string | null;
      }>;
      for (const row of rows) {
        if (row.varnishType?.trim()) varnishes.add(row.varnishType.trim());
        if (!row.foilTypesJson) continue;
        try {
          const parsed = JSON.parse(row.foilTypesJson) as unknown;
          if (!Array.isArray(parsed)) continue;
          for (const item of parsed) {
            if (typeof item === "string" && item.trim()) {
              finishes.add(item.trim());
            }
          }
        } catch {
          /* ignore bad row */
        }
      }
      return {
        finishes: [...finishes].sort(),
        varnishes: [...varnishes].sort(),
      };
    } finally {
      db.close();
    }
  } catch {
    return { finishes: [], varnishes: [] };
  }
}

function apkGatedItems(): FoilGapItem[] {
  const items: FoilGapItem[] = [];
  const back = path.join(packCardsDir(LORCANA_PACK_ID), "back.webp");
  if (!existsSync(back)) {
    items.push({
      id: "lorcana-back",
      section: "apk-gated",
      detail: "data/lorcana/cards/back.webp missing — Unity APK dump",
      apkGated: true,
    });
  }
  const manifest = path.join(foilPackDir(LORCANA_PACK_ID), "manifest.json");
  const shaders = packShadersDir(LORCANA_PACK_ID);
  const hasWebgl =
    existsSync(manifest) &&
    existsSync(shaders) &&
    listFragStems(shaders).length > 0;
  if (!hasWebgl) {
    items.push({
      id: "lorcana-webgl",
      section: "apk-gated",
      detail: "Lorcana WebGL dump missing — APK one-shot (analyse CDN ouverte)",
      apkGated: true,
    });
  }
  return items;
}

export const lorcanaFoilGapAudit: PackFoilGapAudit = {
  stamp: () =>
    [
      mtimeOrZero(packShadersDir(LORCANA_PACK_ID)),
      mtimeOrZero(foilPackDir(LORCANA_PACK_ID)),
      mtimeOrZero(path.join(foilPackDir(LORCANA_PACK_ID), "web")),
      mtimeOrZero(path.join(packLogsDir(LORCANA_PACK_ID), "web-source.json")),
      mtimeOrZero(lorcanaTcgDbPath()),
    ].join(":"),
  run: () => {
    const webDumpStems = webDumpStemsOnDisk();
    const unlistedFromLastDump = lorcanaWebStemGaps({
      unlistedStems: readUnlistedStems(),
    });
    const catalogue = listCatalogueFoilMeta();
    const catalogueCss = lorcanaCatalogueCssGaps({
      finishes: catalogue.finishes,
      varnishes: catalogue.varnishes,
      isFinishFallbackOnly: isCssFinishFallbackOnly,
      isVarnishFallbackOnly: isCssVarnishFallbackOnly,
    });
    const items: FoilGapItem[] = [
      ...catalogueCss.finishes.map((f) => ({
        id: `lorcana-finish-${f}`,
        section: "lorcana-css-finish-fallback",
        detail: `${f} → silver only — port look or alias`,
      })),
      ...catalogueCss.varnishes.map((v) => ({
        id: `lorcana-varnish-${v}`,
        section: "lorcana-css-varnish-fallback",
        detail: `${v} → hotFoil only — port look or alias`,
      })),
      ...unlistedFromLastDump.map((s) => ({
        id: `lorcana-web-${s}`,
        section: "lorcana-web-stem",
        detail: `${s} — new web texture? (not chrome, not recipe stem)`,
      })),
      ...apkGatedItems(),
    ];
    return {
      items,
      details: {
        css: {
          webDumpStems,
          unlistedFromLastDump,
          fallbackOnlyFinishes: catalogueCss.finishes,
          fallbackOnlyVarnishes: catalogueCss.varnishes,
        },
      },
    };
  },
};
