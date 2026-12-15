import { readdir, stat } from "node:fs/promises";
import path from "node:path";

import {
  cataloguePacks,
  type CatalogueExtractTarget,
} from "./cataloguePackQueries";

export type FoilPackId = CatalogueExtractTarget;

export type FoilPackStatus = {
  id: FoilPackId;
  label: string;
  /** Staging folder under data/ (`<pack>/staging`, packs may nest: naruto/carddass). */
  staging: string;
  apk: {
    present: boolean;
    files: { name: string; bytes: number }[];
    bytes: number;
    newestAt: string | null;
  };
  extract: {
    present: boolean;
    /** Shader count under data/<pack>/foil/shaders when available. */
    shaders: number | null;
    newestAt: string | null;
    /** APK newer than extract — re-run recommended. */
    stale: boolean;
  };
  /** Host extract can run without a fresh pull. */
  canExtract: boolean;
  extractTarget: CatalogueExtractTarget;
};

async function safeStat(filePath: string) {
  try {
    return await stat(filePath);
  } catch {
    return null;
  }
}

async function listApks(
  apkDir: string,
): Promise<{ name: string; bytes: number; mtimeMs: number }[]> {
  let names: string[];
  try {
    names = await readdir(apkDir);
  } catch {
    return [];
  }
  const out: { name: string; bytes: number; mtimeMs: number }[] = [];
  for (const name of names) {
    if (!name.toLowerCase().endsWith(".apk")) continue;
    const info = await safeStat(path.join(apkDir, name));
    if (!info?.isFile()) continue;
    out.push({ name, bytes: info.size, mtimeMs: info.mtimeMs });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

async function countFiles(dir: string): Promise<number> {
  try {
    const names = await readdir(dir);
    let count = 0;
    for (const name of names) {
      const info = await safeStat(path.join(dir, name));
      if (info?.isFile()) count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}

async function newestInTree(
  roots: string[],
): Promise<{ mtimeMs: number; path: string } | null> {
  let best: { mtimeMs: number; path: string } | null = null;
  for (const root of roots) {
    const info = await safeStat(root);
    if (!info) continue;
    if (info.isFile()) {
      if (!best || info.mtimeMs > best.mtimeMs) {
        best = { mtimeMs: info.mtimeMs, path: root };
      }
      continue;
    }
    if (!info.isDirectory()) continue;
    let names: string[];
    try {
      names = await readdir(root);
    } catch {
      continue;
    }
    for (const name of names) {
      const child = path.join(root, name);
      const childInfo = await safeStat(child);
      if (!childInfo?.isFile()) continue;
      if (!best || childInfo.mtimeMs > best.mtimeMs) {
        best = { mtimeMs: childInfo.mtimeMs, path: child };
      }
    }
  }
  return best;
}

function toIso(mtimeMs: number | null): string | null {
  if (mtimeMs == null) return null;
  return new Date(mtimeMs).toISOString();
}

type FoilStatusCache = {
  fingerprint: string;
  packs: FoilPackStatus[];
};

let foilStatusCache: FoilStatusCache | null = null;

/** Test seam — drop in-process foil-status memo. */
export function clearFoilPackStatusesCache(): void {
  foilStatusCache = null;
}

async function foilStatusFingerprint(dataRoot: string): Promise<string> {
  const parts: string[] = [dataRoot];
  for (const pack of cataloguePacks()) {
    const apkDir = path.join(dataRoot, pack.id, "staging", "apks");
    const shadersDir = path.join(dataRoot, pack.id, "foil", "shaders");
    for (const root of [
      apkDir,
      shadersDir,
      ...pack.extractMarkers.map((m) => path.join(dataRoot, pack.id, m)),
    ]) {
      const info = await safeStat(root);
      parts.push(
        info
          ? `${root}:${info.mtimeMs}:${info.isDirectory() ? "d" : "f"}:${info.size}`
          : `${root}:0`,
      );
    }
  }
  return parts.join("\0");
}

/**
 * Observe on-disk APK + foil extract state for the admin APK lab.
 * Pure FS walk — one row per cataloguePacks() entry, paths from the registry.
 * Memoized by aggregate mtime of apk / shaders / extract markers.
 */
export async function readFoilPackStatuses(opts: {
  dataRoot: string;
  repoRoot: string;
}): Promise<FoilPackStatus[]> {
  const { dataRoot } = opts;
  const fingerprint = await foilStatusFingerprint(dataRoot);
  if (foilStatusCache && foilStatusCache.fingerprint === fingerprint) {
    return foilStatusCache.packs;
  }

  const packs: Array<{
    id: FoilPackId;
    label: string;
    /** On-disk data pack (may nest: naruto/carddass, dragonball/cg). */
    dataPack: string;
    staging: string;
    extractTarget: CatalogueExtractTarget;
    extractMarkers: string[];
  }> = cataloguePacks().map((pack) => ({
    id: pack.extractTarget,
    label: pack.labelEn,
    dataPack: pack.id,
    staging: `${pack.id}/staging`,
    extractTarget: pack.extractTarget,
    extractMarkers: pack.extractMarkers.map((marker) =>
      path.join(dataRoot, pack.id, marker),
    ),
  }));

  const results: FoilPackStatus[] = [];
  for (const pack of packs) {
    const apkDir = path.join(dataRoot, pack.staging, "apks");
    const apks = await listApks(apkDir);
    const apkBytes = apks.reduce((sum, file) => sum + file.bytes, 0);
    const apkNewest = apks.reduce<number | null>(
      (best, file) =>
        best == null || file.mtimeMs > best ? file.mtimeMs : best,
      null,
    );

    const shadersDir = path.join(dataRoot, pack.dataPack, "foil", "shaders");
    const shaders = await countFiles(shadersDir);
    const extractBest = await newestInTree(pack.extractMarkers);
    const extractPresent =
      shaders > 0 ||
      (extractBest != null &&
        // Ignore tiny stub manifests / empty placeholders (< 200 bytes).
        ((await safeStat(extractBest.path))?.size ?? 0) > 200);

    const stale =
      extractPresent &&
      apkNewest != null &&
      extractBest != null &&
      apkNewest > extractBest.mtimeMs;

    const apkPresent = apks.length > 0;
    results.push({
      id: pack.id,
      label: pack.label,
      staging: pack.staging,
      apk: {
        present: apkPresent,
        files: apks.map(({ name, bytes }) => ({ name, bytes })),
        bytes: apkBytes,
        newestAt: toIso(apkNewest),
      },
      extract: {
        present: extractPresent,
        shaders: shaders > 0 ? shaders : null,
        newestAt: toIso(extractBest?.mtimeMs ?? null),
        stale,
      },
      canExtract: true,
      extractTarget: pack.extractTarget,
    });
  }
  foilStatusCache = { fingerprint, packs: results };
  return results;
}
