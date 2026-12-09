/**
 * Pack data layout helpers — catalogue (`cards/`), render (`foil/`), staging.
 * Public URLs: `/assets/<pack>/…` (cards + products + foil kit) — see {@link ./packAssetUrls}.
 * Disk path helpers use `node:path` — **server/scripts only**. Client code must
 * import URL helpers from `packAssetUrls` (FoilCardImage / effects graph).
 */

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import { dataRoot, foilDataRoot } from "./runtimeData";
import {
  ASSET_PACK_ALIASES,
  assetsPackBackRoleUrl,
  assetsPackTierBackRoleUrl,
  assetsSetBackRoleUrl,
  isIdentifyEmbedShardFile,
} from "./packAssetUrls";
import { readEnv } from "@/lib/env";

export {
  ASSETS_URL_PREFIX,
  ASSET_PACK_ALIASES,
  assetsCardUrl,
  assetsPackBackRoleUrl,
  assetsPackBase,
  assetsPackFileUrl,
  assetsPackTierBackRoleUrl,
  assetsPrintFaceUrl,
  assetsSetBackRoleUrl,
  canonicalAssetPack,
  cardDiskIdFromBundleStem,
  cardDiskIdFromPrintKey,
  pokemonCardTextureUrl,
  pokemonFaceFileFromTex,
  rewriteAssetPackUrl,
  type AssetsPrintRole,
  type CardDiskId,
} from "./packAssetUrls";

/** Preferred order when several pack backs exist on disk. */
export const PACK_BACK_FILENAMES = [
  "back.webp",
  "back.png",
  "back.jpg",
  "back.jpeg",
] as const;

const BACK_EXTENSIONS = ["webp", "png", "jpg", "jpeg"] as const;

/**
 * Back filenames to try, most specific first.
 *
 * A print run can carry its own verso — Japanese Pokémon and Japanese Carddass
 * do not share the international back — while every Latin-script locale of the
 * same run shares one. So a language-qualified `back.<lang>.webp` wins when it
 * exists and everything else falls back to the common `back.webp`: no need to
 * duplicate one identical file per locale.
 */
export function backFilenameCandidates(lang?: string | null): string[] {
  const code = (lang ?? "").trim().toLowerCase();
  const names: string[] = [];
  if (/^[a-z]{2}([a-z]{2})?$/.test(code)) {
    for (const ext of BACK_EXTENSIONS) names.push(`back.${code}.${ext}`);
  }
  for (const ext of BACK_EXTENSIONS) names.push(`back.${ext}`);
  return names;
}

/** Old pack folders still serve from the canonical disk tree. */
const PACK_DISK_ALIASES: Readonly<Record<string, string>> = ASSET_PACK_ALIASES;

/**
 * Pack ids are relative under `data/` (`naruto/data-carddass`).
 *
 * Callers sometimes pass `path.join(dataRoot(), packId)` by mistake. On POSIX,
 * `path.join(dataRoot(), absolutePackDir)` does **not** reset — it nests as
 * `data/Users/…/data/<pack>/…`. Unwrap absolute paths that already sit under
 * the data root so we never create that tree again.
 */
export function canonicalDataPack(pack: string): string {
  let id = pack.trim();
  if (path.isAbsolute(id)) {
    const root = dataRoot();
    const rel = path.relative(root, path.resolve(id));
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error(
        `pack id must be relative under data/ (e.g. "naruto/data-carddass"), got: ${pack}`,
      );
    }
    id = rel.split(path.sep).join("/");
  }
  return PACK_DISK_ALIASES[id] ?? id;
}

export function packDataDir(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack));
}

/** Catalogue faces + backs — `data/<pack>/cards`. */
export function packCardsDir(pack: string): string {
  return path.join(foilDataRoot(), canonicalDataPack(pack), "cards");
}

/** Render kit — `data/<pack>/foil` (shaders, FX textures, web). */
export function foilPackDir(pack: string): string {
  return path.join(foilDataRoot(), canonicalDataPack(pack), "foil");
}

export function packStagingDir(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "staging");
}

/** Uploaded / pulled APK binaries — `data/<pack>/staging/apks` (purged after promote).
 * Store version meta lives under `logs/apk-store-meta.json` (see apkStoreFetch). */
export function packApksDir(pack: string): string {
  return path.join(packStagingDir(pack), "apks");
}

/** Cached Unity Data extract — `data/<pack>/staging/unity-data`. */
export function packUnityDataDir(pack: string): string {
  return path.join(packStagingDir(pack), "unity-data");
}

/**
 * Simey CSS trees — `data/<pack>/foil/simey/` (porting reference; not served).
 * Shared FX textures live next door under `foil/textures/simey_*`.
 */
export type PokemonSimeyTreeId = "poke-holo" | "poke-151";

/** Foil-side Simey CSS dump for a pack (défaut Pokémon). */
export function packSimeyDir(pack = "pokemon"): string {
  return path.join(foilPackDir(pack), "simey");
}

/** @deprecated Prefer {@link packSimeyDir} — kept for call-site renames. */
export function packSimeyStagingDir(pack = "pokemon"): string {
  return packSimeyDir(pack);
}

export function packSimeyTreeDir(
  tree: PokemonSimeyTreeId,
  pack = "pokemon",
): string {
  return path.join(packSimeyDir(pack), tree);
}

/** CSS cards dir for gap audit — empty / missing when not synced. */
export function packSimeyCssCardsDir(
  tree: PokemonSimeyTreeId,
  pack = "pokemon",
): string {
  return path.join(packSimeyTreeDir(tree, pack), "public", "css", "cards");
}

/** @deprecated Prefer {@link packSimeyDir}. */
export function pokemonSimeyStagingDir(): string {
  return packSimeyDir("pokemon");
}

/** @deprecated Prefer {@link packSimeyTreeDir}. */
export function pokemonSimeyTreeDir(tree: PokemonSimeyTreeId): string {
  return packSimeyTreeDir(tree, "pokemon");
}

/** @deprecated Prefer {@link packSimeyCssCardsDir}. */
export function pokemonSimeyCssCardsDir(tree: PokemonSimeyTreeId): string {
  return packSimeyCssCardsDir(tree, "pokemon");
}

export function packLogsDir(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "logs");
}

export function packCatalogDb(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "catalog.sqlite");
}

export function packCardsIndexPath(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "cards-index.json");
}

/** Prints whose recto text is locale-specific — optional, per pack. */
export function packLocaleSpecificFacesPath(pack: string): string {
  return path.join(
    dataRoot(),
    canonicalDataPack(pack),
    "locale-specific-faces.json",
  );
}

/** Sealed SKUs — `data/<pack>/products-index.json`. */
export function packProductsIndexPath(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "products-index.json");
}

/**
 * Synced source ledgers — `data/<pack>/sources/`.
 * Crawl dumps + `observed` stamps (rejouables). Attested manual digs stay
 * under provider `curated/sources/`.
 */
export function packSyncedSourcesDir(pack: string): string {
  return path.join(packDataDir(pack), "sources");
}

export function packSyncedSourcePath(pack: string, fileName: string): string {
  return path.join(packSyncedSourcesDir(pack), fileName);
}

/**
 * Read path for a synced ledger: prefer `dataRoot()` (incl. `PLACARR_DATA_DIR`
 * stubs), fall back to the repo `cwd/data/<pack>/sources/` copy when the
 * override is an empty temp tree (tests stub writes but still need fixtures).
 */
export function resolvePackSyncedSourcePath(
  pack: string,
  fileName: string,
): string {
  const primary = packSyncedSourcePath(pack, fileName);
  if (existsSync(primary)) return primary;
  const repo = path.join(
    process.cwd(),
    "data",
    canonicalDataPack(pack),
    "sources",
    fileName,
  );
  if (repo !== primary && existsSync(repo)) return repo;
  return primary;
}

/**
 * Synced Coleka deals quotes — `data/<pack>/coleka-prices.json`.
 * Attested rubrique / printKey mappings stay under provider `curated/sources/`.
 */
export function packColekaPricesPath(pack: string): string {
  return path.join(packDataDir(pack), "coleka-prices.json");
}

/** Pokémon McDo Coleka deals — `data/pokemon/coleka-mcdo-prices.json`. */
export function packColekaMcdoPricesPath(): string {
  return path.join(packDataDir("pokemon"), "coleka-mcdo-prices.json");
}

/** Pokémon McDo Cardmarket EUR via TCGdex — `data/pokemon/tcgdex-mcdo-prices.json`. */
export function packTcgdexMcdoPricesPath(): string {
  return path.join(packDataDir("pokemon"), "tcgdex-mcdo-prices.json");
}

/**
 * Synced Suruga-ya yen quotes — `data/<pack>/suruga-prices.json`.
 * Attested listing URLs stay under provider `curated/sources/`.
 */
export function packSurugaPricesPath(pack: string): string {
  return path.join(packDataDir(pack), "suruga-prices.json");
}

/** Local packshots — `data/<pack>/products/{slug}/{lang}/art.<source>.<ext>`. */
export function packSealedProductsDir(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "products");
}

/** Official PDFs / notes — `data/<pack>/documents/{lang}/{kind}/`. */
export function packDocumentsDir(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "documents");
}

/** Pack documents manifest — `data/<pack>/documents/index.json`. */
export function packDocumentsIndexPath(pack: string): string {
  return path.join(packDocumentsDir(pack), "index.json");
}

/**
 * Absolute path to the pack default card back under `cards/`.
 * Prefers `back.webp` (Lorcana / Pokémon dump, Naruto curated install), then
 * `back.png` / jpeg legacy. Falls back to the webp path even if missing
 * (callers that write a back still have a canonical destination).
 */
export function packBackPath(pack: string): string {
  return (
    resolvePackBackPath(pack) ?? path.join(packCardsDir(pack), "back.webp")
  );
}

/** Disk path of an existing pack back, or `null` if none. */
export function resolvePackBackPath(
  pack: string,
  lang?: string | null,
): string | null {
  const dir = packCardsDir(pack);
  for (const name of backFilenameCandidates(lang)) {
    const candidate = path.join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Optional set-specific verso under `cards/{lang}/{set}/back.webp`.
 * Falls back to legacy `cards/{set}/back.*` (pre–lang-first curated install).
 * Pack-common back stays at `cards/back.webp` / `cards/back.{lang}.webp`.
 */
export function resolveSetBackPath(
  pack: string,
  set: string,
  lang?: string | null,
): string | null {
  const trimmed = set.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    trimmed.includes("/") ||
    trimmed.includes("\\")
  ) {
    return null;
  }
  const cards = packCardsDir(pack);
  const langCode = lang?.trim().toLowerCase();
  const langDirs = langCode
    ? [langCode]
    : ["fr", "en", "ja", "it", "de", "es"].filter((code) =>
        existsSync(path.join(cards, code, trimmed)),
      );
  for (const code of langDirs) {
    const dir = path.join(cards, code, trimmed);
    for (const name of backFilenameCandidates(code)) {
      const candidate = path.join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  // Legacy curated dest: cards/{set}/back.{lang}.webp
  const legacyDir = path.join(cards, trimmed);
  for (const name of backFilenameCandidates(langCode)) {
    const candidate = path.join(legacyDir, name);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

const SET_BACK_FILE = /^back(?:\.([a-z0-9][a-z0-9-]*))?\.(webp|png|jpe?g)$/i;
const LOCALE_BACK_SEGMENT = /^[a-z]{2}$/i;

/**
 * Tous les versos candidats d'un set sur disque — le dos servi par
 * {@link resolveSetBackPath} et les dos communs posés par une source
 * (`back.<source>.jpg`) — pour la langue demandée. Les dos d'une autre
 * locale (`back.ja.webp` pour `fr`) n'en font pas partie.
 */
export function listSetBackCandidates(
  pack: string,
  set: string,
  lang?: string | null,
): string[] {
  const trimmed = set.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    trimmed.includes("/") ||
    trimmed.includes("\\")
  ) {
    return [];
  }
  const cards = packCardsDir(pack);
  const code = lang?.trim().toLowerCase() ?? "";
  // Sans langue (tuile partagée « — ») : chaque dossier de langue du set.
  let langDirs = code ? [code] : [];
  if (!code) {
    try {
      langDirs = readdirSync(cards).filter((name) =>
        LOCALE_BACK_SEGMENT.test(name),
      );
    } catch {
      langDirs = [];
    }
  }
  const dirs = [
    ...langDirs.sort().map((dir) => path.join(cards, dir, trimmed)),
    path.join(cards, trimmed),
  ];
  const out: string[] = [];
  for (const dir of dirs) {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names.sort()) {
      const m = SET_BACK_FILE.exec(name);
      if (!m) continue;
      const segment = m[1]?.toLowerCase();
      if (
        code &&
        segment &&
        LOCALE_BACK_SEGMENT.test(segment) &&
        segment !== code
      ) {
        continue;
      }
      out.push(path.join(dir, name));
    }
  }
  return out;
}

const PACK_TIER_BACK_FILE = /^back\.([a-z0-9][a-z0-9-]*)\.(webp|png|jpe?g)$/i;

/**
 * Pack sleeve role URL when a back exists on disk.
 * `/assets/<pack>/backs/{lang}` — filename chosen at HTTP time.
 */
export function assetsPackBackUrl(
  pack: string,
  lang?: string | null,
): string | null {
  const disk = resolvePackBackPath(pack, lang);
  if (!disk) return null;
  const code = (lang ?? "").trim().toLowerCase() || "fr";
  return assetsPackBackRoleUrl(pack, code);
}

/** Disk path for `cards/back.<tierSlug>.{webp|png|…}`. */
export function resolvePackTierBackPath(
  pack: string,
  tierSlug: string,
): string | null {
  const slug = tierSlug.trim().toLowerCase();
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) return null;
  const dir = packCardsDir(pack);
  for (const ext of BACK_EXTENSIONS) {
    const candidate = path.join(dir, `back.${slug}.${ext}`);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** `/assets/<pack>/backs/{lang}/tiers/{tier}` when installed. */
export function assetsPackTierBackUrl(
  pack: string,
  tierSlug: string,
): string | null {
  const disk = resolvePackTierBackPath(pack, tierSlug);
  if (!disk) return null;
  return assetsPackTierBackRoleUrl(pack, tierSlug);
}

/** Slugs from `back.<slug>.webp` at pack cards root (tier / locale suffix). */
export function listPackTierBackSlugs(pack: string): string[] {
  const dir = packCardsDir(pack);
  if (!existsSync(dir)) return [];
  const slugs = new Set<string>();
  for (const name of readdirSync(dir)) {
    const m = PACK_TIER_BACK_FILE.exec(name);
    if (m) slugs.add(m[1]!.toLowerCase());
  }
  return [...slugs].sort((a, b) => a.localeCompare(b));
}

/**
 * Set verso role URL when a set back exists on disk.
 * `/assets/<pack>/backs/{lang}/sets/{set}` — filename chosen at HTTP time.
 */
export function assetsSetBackUrl(
  pack: string,
  set: string,
  lang?: string | null,
): string | null {
  const disk = resolveSetBackPath(pack, set, lang);
  if (!disk) return null;
  const code = (lang ?? "").trim().toLowerCase() || "fr";
  return assetsSetBackRoleUrl(pack, set, code);
}

/** Lorcana Unity materials manifest — `data/lorcana/foil/manifest.json`. */
export function packFoilManifestPath(pack: string): string {
  return path.join(foilPackDir(pack), "manifest.json");
}

/** Material float/color sheets — `data/<pack>/foil/materialSheets.json`. */
export function packMaterialSheetsPath(pack: string): string {
  return path.join(foilPackDir(pack), "materialSheets.json");
}

export function packTextureFlagsPath(pack: string): string {
  return path.join(foilPackDir(pack), "textureFlags.json");
}

export function packFragStemsPath(pack: string): string {
  return path.join(foilPackDir(pack), "frag-stems.json");
}

export function packSharedMotifsPath(pack: string): string {
  return path.join(foilPackDir(pack), "shared-motifs.json");
}

/** Client-safe Live foil_mask overrides (beside catalog). */
export function packLiveFoilMasksPath(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "liveFoilMasks.json");
}

export function packReprintMetaPath(pack: string): string {
  return path.join(dataRoot(), canonicalDataPack(pack), "reprintMeta.json");
}

export function packShadersDir(pack: string): string {
  return path.join(foilPackDir(pack), "shaders");
}

/** Disk folder for one print locale: `cards/{lang}/{set}/{card}`. */
export function packCardDir(
  pack: string,
  id: { set: string; lang: string; card: string },
): string {
  return path.join(packCardsDir(pack), id.lang, id.set, id.card);
}

/**
 * Resolve a `/assets/<pack>/…` path segments (after host) to pack id + rest.
 * Supports nested product lines: `/assets/naruto/carddass/cards/…`.
 */
/**
 * Segments that end a pack id and start its content.
 *
 * `cards` is the catalogue; everything else is the render kit, which the app
 * serves flat under the pack (`/assets/lorcana/web/…` → `data/lorcana/foil/web`)
 * — see {@link resolveAssetsDiskRoot}. Listing only `cards` and `foil` here made
 * every shader and web texture 404, since no client builds those URLs with a
 * `foil` segment.
 */
const PACK_ASSET_ROOTS = [
  "cards",
  "prints",
  "backs",
  "foil",
  "products",
  "web",
  "shaders",
  "textures",
] as const;

function isPackAssetRoot(segment: string | undefined): boolean {
  return Boolean(
    segment && (PACK_ASSET_ROOTS as readonly string[]).includes(segment),
  );
}

/** A plain filename with an extension — never a path, never a traversal. */
function isPackAssetFile(segment: string | undefined): boolean {
  return Boolean(segment && /^[a-z0-9_-]+\.[a-z0-9]+$/i.test(segment));
}

export function splitAssetsPackPath(
  segments: string[],
): { pack: string; rest: string[] } | null {
  if (segments.length < 2) return null;
  const segOk = (s: string) => /^[a-z0-9_-]+$/i.test(s);
  const [a, b, c] = segments;
  if (!a || !segOk(a)) return null;
  if (isPackAssetRoot(b)) {
    return { pack: a, rest: segments.slice(1) };
  }
  // Nested product line: `naruto/carddass/cards/…`, `naruto/carddass/shaders/…`.
  if (b && segOk(b) && isPackAssetRoot(c) && segments.length >= 3) {
    return { pack: `${a}/${b}`, rest: segments.slice(2) };
  }
  /*
    A loose file sitting at the root of `data/<pack>/foil/` — `full_foil_mask.
    webp` is the one that matters, and it is what every pack's
    `fallbackFoilMaskUrl` points at. Requiring a directory root here made those
    URLs 404, so the Pokémon fallback mask had never once been served.
    An extension is required so `naruto/carddass` stays a pack (not a file) and
    `lorcana/etc/passwd` stays rejected.
  */
  if (segments.length === 2 && isPackAssetFile(b)) {
    return { pack: a, rest: [b!] };
  }
  if (segments.length === 3 && b && segOk(b) && isPackAssetFile(c)) {
    return { pack: `${a}/${b}`, rest: [c!] };
  }
  return null;
}

/**
 * Resolve a `/assets/<pack>/…` path segments (after pack) to an absolute file
 * under cards/, products/, foil/, or the identify shards at the pack root
 * (staging is never served).
 */
export function resolveAssetsDiskRoot(
  pack: string,
  rest: string[],
): { root: string; relative: string[] } | null {
  if (rest.length === 0) return null;
  const disk = canonicalDataPack(pack);
  if (rest.length === 1 && isIdentifyEmbedShardFile(rest[0])) {
    return { root: packDataDir(disk), relative: rest };
  }
  if (rest[0] === "cards") {
    return { root: packCardsDir(disk), relative: rest.slice(1) };
  }
  if (rest[0] === "products") {
    return { root: packSealedProductsDir(disk), relative: rest.slice(1) };
  }
  return { root: foilPackDir(disk), relative: rest };
}

/**
 * Packs (`data/<pack>/…`, jusqu'à 3 niveaux) qui contiennent ce fichier :
 * découverte sur disque, aucun pack nommé. Ids au format `a/b`, triés.
 */
export function listPackIdsContaining(fileName: string): string[] {
  const root = dataRoot();
  if (!existsSync(root)) return [];
  const found: string[] = [];
  const walk = (rel: string, depth: number) => {
    if (depth > 3) return;
    const abs = rel ? path.join(root, rel) : root;
    let entries;
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.isFile() && entry.name === fileName && rel) {
        found.push(rel.split(path.sep).join("/"));
        continue;
      }
      if (entry.isDirectory()) {
        walk(rel ? path.join(rel, entry.name) : entry.name, depth + 1);
      }
    }
  };
  walk("", 0);
  return found.sort();
}

/**
 * Dossier de travail d'un catalogue local (`data/<pack>`, sous la racine de
 * données configurée), sauf variable d'environnement qui le redirige.
 */
export function packCacheDir(pack: string, envOverride?: string): string {
  const override = envOverride ? readEnv(envOverride) : undefined;
  return override || packDataDir(pack);
}
