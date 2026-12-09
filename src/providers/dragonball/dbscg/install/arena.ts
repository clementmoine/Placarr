/**
 * TCG Arena / Deckplanet English dump → `data/dragonball/cg/cards/{set}/en/{card}/`.
 *
 * The bytes already live in
 * https://github.com/vitorjcorreia/Dragon-Ball-Masters-Arena
 * (`assets/{SET}/{collector}.webp`). Clone that into pack staging, then file
 * each English face. Leader `_b.webp` is the awakened verso of the same print
 * — `back.<source>.webp` in the card folder, never the pack sleeve.
 *
 * HTTP Deckplanet stays a gap-filler in `fetchFaces` for English prints the
 * clone does not hold.
 */
import {
  copyFileSync,
  constants,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

import { packCardDir, packStagingDir } from "@/lib/packPaths";

import {
  dbsFaceFilename,
  dbsFaceSourceOf,
  recordFaceDecision,
} from "../disk/faceChoice";
import { promoteBestFace } from "../disk/fetchFaces";
import { DBS_CG_PACK_ID, dbsCgCardFolder } from "../indexStore";
import { formatDbsCollectorNumber, parseDbsCollectorNumber } from "../identity";
import { escapeRegExp } from "@/lib/text/regex";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const DBS_CG_ARENA_REPO =
  "https://github.com/vitorjcorreia/Dragon-Ball-Masters-Arena.git";
export const DBS_CG_ARENA_STAGING_NAME = "dragon-ball-masters-arena";

const LANG = "en";
const CLONE_TIMEOUT_MS = 60 * 60 * 1000;

export type ArenaFaceRole = "art" | "back";

export type ArenaFace = {
  filename: string;
  absPath: string;
  collector: string;
  set: string;
  number: string;
  grouping: string | null;
  role: ArenaFaceRole;
};

export function arenaStagingDir(): string {
  return path.join(packStagingDir(DBS_CG_PACK_ID), DBS_CG_ARENA_STAGING_NAME);
}

export function arenaAssetsDir(root = arenaStagingDir()): string {
  return path.join(root, "assets");
}

/** Texte / traits Masters — requis pour `buildDbsCgFacts`, pas seulement les faces. */
export function arenaMastersSupersetPath(root = arenaStagingDir()): string {
  return path.join(root, "masters_superset.json");
}

export function arenaHasMastersSuperset(root = arenaStagingDir()): boolean {
  return existsSync(arenaMastersSupersetPath(root));
}

/**
 * Dump `assets/` sans `.git` et sans `masters_superset.json` : faces OK, facts
 * impossibles. En ligne, on reclône plutôt que de planter après le rangement.
 */
export function arenaBareDumpMissingMasters(root = arenaStagingDir()): boolean {
  return (
    existsSync(arenaAssetsDir(root)) &&
    !existsSync(path.join(root, ".git")) &&
    !arenaHasMastersSuperset(root)
  );
}

const PARTIAL_DIR_RE = new RegExp(
  `^${escapeRegExp(DBS_CG_ARENA_STAGING_NAME)}\\.partial-\\d+$`,
);

/** Sibling `….partial-<pid>/masters_superset.json` left by interrupted clones. */
export function findArenaMastersSupersetInPartials(
  stagingParent = packStagingDir(DBS_CG_PACK_ID),
): string | null {
  if (!existsSync(stagingParent)) return null;
  let names: string[];
  try {
    names = readdirSync(stagingParent);
  } catch {
    return null;
  }
  const candidates: { path: string; mtime: number }[] = [];
  for (const name of names) {
    if (!PARTIAL_DIR_RE.test(name)) continue;
    const file = path.join(stagingParent, name, "masters_superset.json");
    if (!existsSync(file)) continue;
    try {
      candidates.push({ path: file, mtime: statSync(file).mtimeMs });
    } catch {
      /* skip */
    }
  }
  candidates.sort((a, b) => b.mtime - a.mtime);
  return candidates[0]?.path ?? null;
}

/**
 * Copy `masters_superset.json` from a leftover partial into `dest` when the
 * live dump only has faces. Returns true when dest now has the file.
 */
export function recoverArenaMastersSupersetFromPartials(
  dest = arenaStagingDir(),
): boolean {
  if (arenaHasMastersSuperset(dest)) return true;
  const src = findArenaMastersSupersetInPartials(path.dirname(dest));
  if (!src) return false;
  mkdirSync(dest, { recursive: true });
  copyFileSync(src, arenaMastersSupersetPath(dest));
  rawLog.info(
    `── arena : masters_superset.json récupéré depuis ${path.basename(path.dirname(src))}`,
  );
  return arenaHasMastersSuperset(dest);
}

/**
 * Drop interrupted clone dirs that cannot yield facts (no masters, no `.git`).
 * Keeps partials that still hold `masters_superset.json` as a spare.
 */
export function wipeOrphanArenaPartials(
  stagingParent = packStagingDir(DBS_CG_PACK_ID),
): number {
  if (!existsSync(stagingParent)) return 0;
  let removed = 0;
  for (const name of readdirSync(stagingParent)) {
    if (!PARTIAL_DIR_RE.test(name)) continue;
    const root = path.join(stagingParent, name);
    if (arenaHasMastersSuperset(root) || existsSync(path.join(root, ".git"))) {
      continue;
    }
    rmSync(root, { recursive: true, force: true });
    removed += 1;
  }
  if (removed) {
    rawLog.warn(`── arena : ${removed} partial orphelin(s) effacé(s)`);
  }
  return removed;
}

/**
 * `BT1-001.webp` → art; `BT1-001_b.webp` → awakened. `_SPR` is grouping, `_b`
 * is the Leader verso — strip the verso marker before parsing the collector.
 */
export function parseArenaFaceFilename(
  filename: string,
): Omit<ArenaFace, "absPath"> | null {
  if (!filename.toLowerCase().endsWith(".webp")) return null;
  const stem = filename.slice(0, -".webp".length);
  const awakened = /_b$/i.test(stem);
  const collectorStem = awakened ? stem.replace(/_b$/i, "") : stem;
  const parsed = parseDbsCollectorNumber(collectorStem);
  if (!parsed) return null;
  return {
    filename,
    collector: formatDbsCollectorNumber(
      parsed.set,
      parsed.number,
      parsed.grouping,
    ),
    set: parsed.set,
    number: parsed.number,
    grouping: parsed.grouping,
    role: awakened ? "back" : "art",
  };
}

export function listArenaFaces(assetsDir: string): ArenaFace[] {
  const out: ArenaFace[] = [];
  walkWebp(assetsDir, (absPath, filename) => {
    const parsed = parseArenaFaceFilename(filename);
    if (!parsed) return;
    out.push({ ...parsed, absPath });
  });
  out.sort((a, b) => a.absPath.localeCompare(b.absPath));
  return out;
}

function walkWebp(
  dir: string,
  visit: (absPath: string, filename: string) => void,
): void {
  if (!existsSync(dir)) return;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkWebp(absPath, visit);
      continue;
    }
    if (!entry.isFile()) continue;
    visit(absPath, entry.name);
  }
}

function copyCoW(src: string, dest: string): void {
  mkdirSync(path.dirname(dest), { recursive: true });
  try {
    copyFileSync(src, dest, constants.COPYFILE_FICLONE);
  } catch {
    copyFileSync(src, dest);
  }
}

/**
 * Most Arena cards only hold Deckplanet. Ranking via sharp is for folders that
 * already have Bandai/dbscards too.
 */
async function promoteArenaCard(cardDir: string): Promise<void> {
  const deckplanet = path.join(cardDir, dbsFaceFilename("deckplanet"));
  if (!existsSync(deckplanet)) return;
  let names: string[] = [];
  try {
    names = readdirSync(cardDir);
  } catch {
    return;
  }
  const sources = names.filter((name) => dbsFaceSourceOf(name));
  if (sources.length <= 1) {
    // Only one source: no ranking to run, just name it.
    recordFaceDecision(cardDir, "art", dbsFaceFilename("deckplanet"));
    return;
  }
  // Arena only fills the English column.
  await promoteBestFace(cardDir, LANG);
}

function runGit(args: string[]): void {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "inherit", "inherit"],
    timeout: CLONE_TIMEOUT_MS,
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed (status ${result.status})`);
  }
}

/** Usable dump: a real git clone, or a bare `assets/` tree without `.git`. */
export function arenaStagingUsable(root = arenaStagingDir()): boolean {
  return (
    existsSync(path.join(root, ".git")) || existsSync(arenaAssetsDir(root))
  );
}

/**
 * Incomplete clones (e.g. only `src/` after a cancelled clone) block
 * `git clone` with "destination path already exists". Wipe those before
 * recloning — never touch a usable `.git` or `assets/` tree.
 */
export function wipeUnusableArenaStaging(root = arenaStagingDir()): boolean {
  if (!existsSync(root) || arenaStagingUsable(root)) return false;
  rawLog.warn(
    `── arena : staging inutilisable sous ${root}, on efface pour reclôner`,
  );
  rmSync(root, { recursive: true, force: true });
  return true;
}

export type EnsureArenaCloneOptions = {
  /** Skip git; succeed only if `assets/` is already on disk. */
  offline?: boolean;
};

/**
 * Clone into a sibling temp dir, then replace `dest`. Avoids git's
 * "destination path already exists" when a previous run left junk (or an
 * empty dir) under the final staging name.
 */
export function cloneArenaInto(dest: string): void {
  const parent = path.dirname(dest);
  mkdirSync(parent, { recursive: true });
  const tmp = path.join(
    parent,
    `${DBS_CG_ARENA_STAGING_NAME}.partial-${process.pid}`,
  );
  if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
  rawLog.info(`── arena : git clone --depth 1 ${DBS_CG_ARENA_REPO}`);
  try {
    runGit(["clone", "--depth", "1", DBS_CG_ARENA_REPO, tmp]);
    if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
    renameSync(tmp, dest);
  } catch (error) {
    if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
}

export function ensureArenaClone(opts: EnsureArenaCloneOptions = {}): boolean {
  const dest = arenaStagingDir();
  const assets = arenaAssetsDir(dest);
  const parent = path.dirname(dest);
  mkdirSync(parent, { recursive: true });
  wipeOrphanArenaPartials(parent);

  if (opts.offline) {
    if (!existsSync(assets)) {
      rawLog.warn(
        `── arena : pas de clone sous ${dest} (relancer sans --offline)`,
      );
      return false;
    }
    if (!arenaHasMastersSuperset(dest)) {
      recoverArenaMastersSupersetFromPartials(dest);
    }
    return true;
  }

  wipeUnusableArenaStaging(dest);
  if (existsSync(path.join(dest, ".git"))) {
    rawLog.info("── arena : git fetch (dump TCG Arena)");
    try {
      runGit(["-C", dest, "fetch", "--depth", "1", "origin"]);
      runGit(["-C", dest, "reset", "--hard", "FETCH_HEAD"]);
    } catch (error) {
      rawLog.warn(
        `── arena : fetch ignoré, on range le clone déjà là (${error instanceof Error ? error.message : error})`,
      );
    }
    if (!arenaHasMastersSuperset(dest)) {
      recoverArenaMastersSupersetFromPartials(dest);
    }
    return existsSync(assets);
  }
  if (existsSync(assets)) {
    if (arenaHasMastersSuperset(dest)) {
      rawLog.info("── arena : dump local sans .git, on range tel quel");
      return true;
    }
    if (recoverArenaMastersSupersetFromPartials(dest)) {
      rawLog.info(
        "── arena : dump local complété via partial, on range tel quel",
      );
      return true;
    }
    rawLog.warn(
      "── arena : dump local incomplet (pas de masters_superset.json), on reclône",
    );
    rmSync(dest, { recursive: true, force: true });
  }
  cloneArenaInto(dest);
  if (!arenaHasMastersSuperset(dest)) {
    recoverArenaMastersSupersetFromPartials(dest);
  }
  return existsSync(assets);
}

export type InstallArenaFacesOptions = {
  force?: boolean;
  /** First N *art* files (debug). Awakened of those prints still install. */
  limit?: number;
  /** Tests: skip the default staging path. */
  assetsDir?: string;
};

export type InstallArenaFacesResult = {
  ok: number;
  skip: number;
  backs: number;
  total: number;
};

export async function installArenaFaces(
  opts: InstallArenaFacesOptions = {},
): Promise<InstallArenaFacesResult> {
  const assetsDir = opts.assetsDir ?? arenaAssetsDir();
  const faces = listArenaFaces(assetsDir);
  const artFaces = faces.filter((face) => face.role === "art");
  const keepArt =
    opts.limit && opts.limit > 0 ? artFaces.slice(0, opts.limit) : artFaces;
  const keepKeys = new Set(
    keepArt.map((face) => `${face.set}:${face.number}:${face.grouping ?? ""}`),
  );
  const selected = faces.filter((face) =>
    keepKeys.has(`${face.set}:${face.number}:${face.grouping ?? ""}`),
  );

  const stats: InstallArenaFacesResult = {
    ok: 0,
    skip: 0,
    backs: 0,
    total: selected.length,
  };
  rawLog.info(
    `── arena : ranger ${keepArt.length} faces EN (+ verso Leader) → cards/{set}/en/`,
  );

  const cardDirs = new Set<string>();
  for (const face of selected) {
    const cardDir = packCardDir(DBS_CG_PACK_ID, {
      set: face.set,
      lang: LANG,
      card: dbsCgCardFolder(face),
    });
    const dest =
      face.role === "back"
        ? path.join(cardDir, dbsFaceFilename("deckplanet", "back"))
        : path.join(cardDir, dbsFaceFilename("deckplanet"));
    if (!opts.force && existsSync(dest)) {
      stats.skip += 1;
      if (face.role === "art") cardDirs.add(cardDir);
      continue;
    }
    copyCoW(face.absPath, dest);
    if (face.role === "back") {
      stats.backs += 1;
      recordFaceDecision(
        cardDir,
        "back",
        dbsFaceFilename("deckplanet", "back"),
      );
    } else {
      stats.ok += 1;
      cardDirs.add(cardDir);
    }
  }

  for (const cardDir of cardDirs) {
    await promoteArenaCard(cardDir);
  }

  rawLog.info(`── arena ok=${stats.ok} skip=${stats.skip} dos=${stats.backs}`);
  return stats;
}

/** Bytes on disk for logs — clone size, not catalogue size. */
export function arenaDumpBytes(root = arenaStagingDir()): number {
  const assets = arenaAssetsDir(root);
  if (!existsSync(assets)) return 0;
  let total = 0;
  walkWebp(assets, (absPath) => {
    try {
      total += statSync(absPath).size;
    } catch {
      /* ignore */
    }
  });
  return total;
}
