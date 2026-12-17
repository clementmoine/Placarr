/**
 * Dump Lorcana web viewer foil textures into the effects store.
 *
 * Fetches `https://cards.disneylorcana.com/fr-FR`, follows hashed CSS
 * (`routes-*.css` / `index-*.css`), downloads `/assets/<stem>-<hash>.ext`
 * and writes stable names `<stem>.ext` under `lorcana/web/`.
 * Also parses `.foil-inner` rules → `lorcana/web/recipes.json` (runtime looks).
 * Set logos come from `api.lorcana.ravensburger.com/v3/catalog/fr`
 * (`card_sets[].thumbnail_image_url`) → `products/sets/{id}/logo.png`.
 * Provenance → `data/lorcana/logs/web-source.json`.
 */

import fs from "node:fs";
import path from "node:path";

import { packLogsDir } from "@/lib/packPaths";
import { dataRoot, foilPackDir } from "@/lib/runtimeData";
import {
  downloadWebFoilAssets,
  fetchWebAssetBytes,
  writeWebFoilSourceLedger,
} from "@/providers/shared/webFoilKit";
import { lorcanaWebRecipeTextureStems } from "@/effects/lorcana/cssRecipes";
import { ensureLorcanaSetLogoIndex } from "@/providers/lorcana/lorcanatcg/sources/setLogos";
import {
  overlaysFromViewerScripts,
  recipesFromCssSheets,
  textureStemsFromRecipes,
  type LorcanaWebRecipesFile,
} from "@/providers/lorcana/lorcanatcg/pipeline/webRecipes";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const VIEWER_BASE = "https://cards.disneylorcana.com";
const VIEWER_LOCALE = "fr-FR";
const UA = "Placarr-lorcana-web/1.0";

/** Viewer / CDN drops keep-alive (ECONNRESET) — same pattern as Bandai scrapes. */
const FETCH_ATTEMPTS = 4;
const FETCH_BACKOFF_MS = 800;

const CSS_HREF_RE = /['"](\/assets\/(?:routes|index)-[^'"]+\.css)['"]/gi;
const ASSET_URL_RE =
  /url\(\s*['"]?(\/assets\/([a-z0-9]+)(?:-([A-Za-z0-9_-]+))?\.((?:jpe?g|png|webp)))['"]?\s*\)/gi;
const CSS_FALLBACK_RE = /\/assets\/[^"'\\\s]+\.css/g;

export type DumpLorcanaWebOptions = {
  /** Repo root (defaults to parent of `dataRoot()`). */
  root?: string;
};

/** GET d'un asset du visualiseur — kit web partagé (rejeu, sans dédup). */
export async function fetchViewerBytes(url: string): Promise<Buffer> {
  return fetchWebAssetBytes(url, {
    userAgent: UA,
    attempts: FETCH_ATTEMPTS,
    backoffMs: FETCH_BACKOFF_MS,
  });
}

export function discoverCssPaths(html: string): string[] {
  const paths: string[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(CSS_HREF_RE)) {
    const p = m[1];
    if (p && !seen.has(p)) {
      seen.add(p);
      paths.push(p);
    }
  }
  if (paths.length === 0) {
    for (const m of html.matchAll(CSS_FALLBACK_RE)) {
      const p = m[0];
      if (!seen.has(p)) {
        seen.add(p);
        paths.push(p);
      }
    }
  }
  return paths;
}

export function discoverScriptPaths(html: string): string[] {
  return [
    ...new Set([...html.matchAll(/\/assets\/[\w.-]+\.js\b/g)].map((m) => m[0])),
  ];
}

/**
 * Every `/assets/<stem>-<hash>.ext` path in a CSS sheet (foil + chrome).
 */
export function parseAllAssetStems(css: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const m of css.matchAll(ASSET_URL_RE)) {
    const assetPath = m[1];
    const stem = (m[2] ?? "").toLowerCase();
    if (!stem || !assetPath) continue;
    if (!(stem in found)) found[stem] = assetPath;
  }
  return found;
}

/** All image stems from CSS — download everything (no allowlist). */
export function parseAssetRefs(css: string): Record<string, string> {
  return parseAllAssetStems(css);
}

/**
 * Stems on disk / in CSS that are not referenced by a known finish texture
 * recipe stem (chrome or new foil) — for gap audit.
 */
export function unlistedFoilStemCandidates(
  allStems: Record<string, string>,
  knownRecipeStems: ReadonlySet<string> = new Set(),
): string[] {
  return Object.keys(allStems)
    .filter((stem) => !knownRecipeStems.has(stem))
    .sort();
}

export function stableName(stem: string, ext: string): string {
  let e = ext.toLowerCase();
  if (e === "jpeg") e = "jpg";
  return `${stem}.${e}`;
}

async function downloadAssets(
  refs: Record<string, string>,
  dest: string,
): Promise<{ written: string[]; sources: Record<string, string> }> {
  const base = VIEWER_BASE.replace(/\/$/, "");
  const entries = Object.keys(refs)
    .sort()
    .map((stem) => {
      const assetPath = refs[stem]!;
      const ext = path.extname(assetPath).replace(/^\./, "");
      return { name: stableName(stem, ext), url: `${base}${assetPath}` };
    });
  const { written, sources } = await downloadWebFoilAssets(entries, dest, {
    fetchBytes: fetchViewerBytes,
  });
  return { written, sources };
}

export async function scrapeViewer(): Promise<{
  refs: Record<string, string>;
  allStems: Record<string, string>;
  cssSheets: string[];
  scripts: string[];
}> {
  const html = (
    await fetchViewerBytes(`${VIEWER_BASE}/${VIEWER_LOCALE}`)
  ).toString("utf8");
  const cssPaths = discoverCssPaths(html);
  rawLog.info(`  CSS sheets: ${cssPaths.length}`);
  if (cssPaths.length === 0) {
    throw new Error(
      `viewer HTML has no routes/index CSS links (${VIEWER_BASE}/${VIEWER_LOCALE})`,
    );
  }
  const merged: Record<string, string> = {};
  const allStems: Record<string, string> = {};
  const cssSheets: string[] = [];
  const cssFailures: string[] = [];
  for (const cssPath of cssPaths) {
    try {
      const css = (
        await fetchViewerBytes(`${VIEWER_BASE.replace(/\/$/, "")}${cssPath}`)
      ).toString("utf8");
      cssSheets.push(css);
      const discovered = parseAllAssetStems(css);
      const refs = parseAssetRefs(css);
      rawLog.info(
        `  ${cssPath}: ${Object.keys(refs).length} foil / ${Object.keys(discovered).length} asset stem(s)`,
      );
      for (const [stem, asset] of Object.entries(discovered)) {
        if (!(stem in allStems)) allStems[stem] = asset;
      }
      for (const [stem, asset] of Object.entries(refs)) {
        if (!(stem in merged)) merged[stem] = asset;
      }
    } catch (err) {
      cssFailures.push(cssPath);
      rawLog.info(`  ATTENTION CSS ${cssPath}: ${err}`);
    }
  }
  if (cssSheets.length === 0) {
    throw new Error(
      `viewer CSS scrape failed for all sheets (${cssFailures.join(", ") || "none"})`,
    );
  }
  if (cssFailures.length) {
    rawLog.info(
      `  ATTENTION ${cssFailures.length}/${cssPaths.length} CSS sheet(s) failed after retries — continuing with ${cssSheets.length}`,
    );
  }
  const scripts: string[] = [];
  for (const scriptPath of discoverScriptPaths(html)) {
    try {
      scripts.push(
        (await fetchViewerBytes(`${VIEWER_BASE}${scriptPath}`)).toString(
          "utf8",
        ),
      );
    } catch (err) {
      rawLog.info(`  ATTENTION script ${scriptPath}: ${err}`);
    }
  }
  return { refs: merged, allStems, cssSheets, scripts };
}

function writeRecipesJson(dest: string, recipes: LorcanaWebRecipesFile): void {
  fs.mkdirSync(dest, { recursive: true });
  const ordered: LorcanaWebRecipesFile = {
    version: 1,
    looks: Object.fromEntries(
      Object.entries(recipes.looks).sort(([a], [b]) => a.localeCompare(b)),
    ),
    finishMap: Object.fromEntries(
      Object.entries(recipes.finishMap).sort(([a], [b]) => a.localeCompare(b)),
    ),
    varnishMap: Object.fromEntries(
      Object.entries(recipes.varnishMap).sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
  writeJsonFile(path.join(dest, "recipes.json"), ordered);
}

/** Reflets déjà connus, quand le script du site ne se laisse plus lire. */
function knownOverlays(dest: string): Record<string, string> {
  const file = path.join(dest, "recipes.json");
  if (!fs.existsSync(file)) return {};
  const { finishMap, looks } = readJsonFile<LorcanaWebRecipesFile>(file);
  return Object.fromEntries(
    Object.entries(finishMap).flatMap(([finish, look]) => {
      const overlay = looks[look]?.overlay;
      return overlay ? [[finish, overlay]] : [];
    }),
  );
}

/** Textures qu'une recette nomme et que le disque n'a pas : un effet figé. */
export function missingRecipeTextures(
  recipes: LorcanaWebRecipesFile,
  files: ReadonlySet<string>,
): string[] {
  const missing = new Set<string>();
  for (const { backgroundImage } of Object.values(recipes.looks)) {
    for (const [, name] of backgroundImage.matchAll(
      /url\(\/assets\/lorcana\/web\/([\w.-]+)\)/g,
    )) {
      if (!files.has(name!)) missing.add(name!);
    }
  }
  return [...missing].sort();
}

function writeSourceJson(
  logsDir: string,
  sources: Record<string, string>,
  refs: Record<string, string>,
  unlistedStems: string[],
): void {
  writeWebFoilSourceLedger(logsDir, "web-source.json", {
    viewer: `${VIEWER_BASE}/${VIEWER_LOCALE}`,
    stems: refs,
    unlistedStems,
    files: sources,
  });
}

function resolveWebDest(root?: string): {
  dest: string;
  dataBase: string;
  logsDir: string;
} {
  if (root) {
    const dataBase = path.join(path.resolve(root), "data");
    return {
      dest: path.join(dataBase, "lorcana", "foil", "web"),
      dataBase,
      logsDir: path.join(dataBase, "lorcana", "logs"),
    };
  }
  return {
    dest: path.join(foilPackDir("lorcana"), "web"),
    dataBase: dataRoot(),
    logsDir: packLogsDir("lorcana"),
  };
}

export async function dumpLorcanaWeb(
  opts: DumpLorcanaWebOptions = {},
): Promise<Record<string, unknown>> {
  const { dest, dataBase, logsDir } = resolveWebDest(opts.root);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  rawLog.info(`Destination: ${dest}`);
  rawLog.info(`Phase 1 — scrape ${VIEWER_BASE}/${VIEWER_LOCALE} CSS`);
  let refs: Record<string, string> = {};
  let allStems: Record<string, string> = {};
  let cssSheets: string[] = [];
  let scripts: string[] = [];
  let scrapeError: string | null = null;
  try {
    const scraped = await scrapeViewer();
    refs = scraped.refs;
    allStems = scraped.allStems;
    cssSheets = scraped.cssSheets;
    scripts = scraped.scripts;
  } catch (err) {
    scrapeError = err instanceof Error ? err.message : String(err);
    rawLog.info(`  Viewer scrape failed after retries: ${scrapeError}`);
    rawLog.info(
      `  Keeping on-disk recipes/textures under ${path.relative(dataBase, dest) || dest}`,
    );
  }

  let recipes: LorcanaWebRecipesFile | null = null;
  if (cssSheets.length > 0) {
    let overlays = overlaysFromViewerScripts(scripts);
    if (Object.keys(overlays).length === 0) {
      rawLog.info(
        "  ATTENTION reflets non lus dans le script — repris du disque",
      );
      overlays = knownOverlays(dest);
    }
    recipes = recipesFromCssSheets(cssSheets, overlays);
    writeRecipesJson(dest, recipes);
    rawLog.info(
      `  recipes.json: ${Object.keys(recipes.looks).length} look(s), ${Object.keys(recipes.finishMap).length} finish(es)`,
    );
  }

  const knownStems = recipes
    ? textureStemsFromRecipes(recipes)
    : lorcanaWebRecipeTextureStems();
  const unlisted = unlistedFoilStemCandidates(allStems, knownStems);
  if (unlisted.length) {
    rawLog.info(
      `  Asset stems from CSS (${unlisted.length}) — see logs/web-source.json`,
    );
  }
  let setLogos = 0;
  try {
    const logos = await ensureLorcanaSetLogoIndex({ root: opts.root });
    setLogos = logos?.sets.filter((row) => row.logo).length ?? 0;
    rawLog.info(
      logos
        ? `  set logos : ${setLogos} / ${logos.sets.length} (catalog thumbs)`
        : "  set logos : indisponible",
    );
  } catch (err) {
    rawLog.info(`  ATTENTION set logos: ${err}`);
  }
  if (Object.keys(refs).length === 0) {
    const reason =
      scrapeError ??
      (cssSheets.length === 0
        ? "no hashed foil assets found"
        : "CSS parsed but no image stems");
    rawLog.info(
      scrapeError
        ? "  Viewer unreachable — store unchanged (retry next Sync)"
        : "  No hashed foil assets found — store unchanged",
    );
    return {
      provider: "lorcanaweb",
      ok: false,
      skipped: true,
      reason,
      files: 0,
      dest,
      setLogos,
      unlistedStems: unlisted,
    };
  }
  rawLog.info(
    `Phase 2 — download ${Object.keys(refs).length} texture(s) as stable names`,
  );
  const { written, sources } = await downloadAssets(refs, dest);
  writeSourceJson(logsDir, sources, refs, unlisted);
  const rel = path.relative(dataBase, dest);
  const missing = Object.keys(refs).length - written.length;
  if (missing > 0) {
    rawLog.info(
      `  ATTENTION ${missing}/${Object.keys(refs).length} texture(s) failed after retries`,
    );
  }
  const absent = recipes
    ? missingRecipeTextures(recipes, new Set(fs.readdirSync(dest)))
    : [];
  if (absent.length) {
    rawLog.info(`  ATTENTION texture(s) sans fichier : ${absent.join(", ")}`);
  }
  rawLog.info(`Terminé — ${written.length} fichier(s) → ${rel}`);
  return {
    provider: "lorcanaweb",
    ok: missing === 0 && absent.length === 0,
    files: written.length,
    failed: missing,
    stems: Object.keys(refs).sort(),
    unlistedStems: unlisted,
    looks: recipes ? Object.keys(recipes.looks).sort() : [],
    setLogos,
    dest,
  };
}
