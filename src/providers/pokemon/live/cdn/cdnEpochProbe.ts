import path from "node:path";

import { DEFAULT_CONTENT_DIR, DEFAULT_UA } from ".";
import { isObjectStoreMissingKey } from "@/lib/http/challengeSolver";
import { httpGet } from "@/lib/http/httpClient";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { manifestUrl } from "./dumpCdnManifest";

/** Live dated epochs observed as ``YYYYMMDD_1700``. */
export const DATED_EPOCH_SUFFIX = "1700";
/** L'heure (UTC) que porte le suffixe : avant elle, le dossier est à venir. */
const DATED_EPOCH_HOUR_UTC = 17;

/**
 * Les dossiers datés déjà ouverts à `now`, du plus récent au plus ancien. Le
 * CDN refuse une date à venir : ce n'est ni une absence ni un blocage, on ne
 * la demande donc pas avant son heure.
 */
export function candidateDatedContentDirs(
  now: Date = new Date(),
  lookbackDays = 60,
): string[] {
  const days = Math.max(0, Math.floor(lookbackDays));
  const out: string[] = [];
  const first = now.getUTCHours() < DATED_EPOCH_HOUR_UTC ? 1 : 0;
  for (let i = first; i <= days; i++) {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    d.setUTCDate(d.getUTCDate() - i);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    out.push(`${y}${m}${day}_${DATED_EPOCH_SUFFIX}`);
  }
  return out;
}

export function mergeContentDirLists(
  ...lists: readonly (readonly string[])[]
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (dir: string) => {
    const d = dir.trim();
    if (!d || seen.has(d)) return;
    seen.add(d);
    out.push(d);
  };
  push(DEFAULT_CONTENT_DIR);
  for (const list of lists) {
    for (const dir of list) push(dir);
  }
  return out;
}

export type ProbeLiveContentDirsOpts = {
  contentBase: string;
  knownDirs?: readonly string[];
  lookbackDays?: number;
  /** Freeze the calendar for tests (defaults to `new Date()`). */
  now?: Date;
  /** Locale used for the cheap manifest HEAD probe (EN is always published). */
  probeLocale?: string;
  /** 404 = absence prouvée ; un autre refus (403, 503) ne prouve rien. */
  headStatus?: (url: string) => Promise<number>;
};

export type ProbeLiveContentDirsResult = {
  dirs: string[];
  probedOk: string[];
  probedMiss: number;
};

async function defaultHeadStatus(url: string): Promise<number> {
  const res = await httpGet<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    timeout: 15_000,
    headers: { "User-Agent": DEFAULT_UA },
    validateStatus: () => true,
    noDedup: true,
    // La plupart des dates n'ont pas de dossier ; il peut paraître demain.
    probe: "fresh",
  });
  // Le CDN n'accorde pas la liste : une clé absente y répond 403 AccessDenied.
  return isObjectStoreMissingKey(res.data) ? 404 : res.status;
}

/**
 * HEAD recent dated manifests and union with APK/config known dirs.
 */
export async function probeLiveContentDirs(
  opts: ProbeLiveContentDirsOpts,
): Promise<ProbeLiveContentDirsResult> {
  const locale = (opts.probeLocale ?? "en").trim().toLowerCase() || "en";
  const head = opts.headStatus ?? defaultHeadStatus;
  const candidates = candidateDatedContentDirs(
    opts.now ?? new Date(),
    opts.lookbackDays ?? 60,
  );
  const known = new Set(
    (opts.knownDirs ?? []).map((d) => d.trim()).filter(Boolean),
  );
  const probedOk: string[] = [];
  let probedMiss = 0;
  for (const dir of candidates) {
    if (known.has(dir) || dir === DEFAULT_CONTENT_DIR) continue;
    const status = await head(manifestUrl(opts.contentBase, dir, locale));
    if (status === 200) probedOk.push(dir);
    else probedMiss += 1;
  }
  return {
    dirs: mergeContentDirLists(opts.knownDirs ?? [], probedOk),
    probedOk,
    probedMiss,
  };
}

/** Buckets datés déjà vus — survivent à la fenêtre de sonde. */
export const LIVE_CONTENT_DIRS_FILE = "cdn-content-dirs.json";
/** Sans mémoire (premier passage, staging perdu) : on remonte un an. */
export const COLD_START_LOOKBACK_DAYS = 365;

function readKnownDatedDirs(file: string): {
  dirs: string[];
  contentBase: string | null;
} {
  try {
    const raw = readJsonFile<{ dirs?: unknown; contentBase?: unknown }>(file);
    return {
      dirs: Array.isArray(raw.dirs)
        ? raw.dirs.filter((d): d is string => typeof d === "string")
        : [],
      contentBase: typeof raw.contentBase === "string" ? raw.contentBase : null,
    };
  } catch {
    return { dirs: [], contentBase: null };
  }
}

/** Retire les dossiers dont l'absence est prouvée sous `contentBase`. */
async function dropWithdrawnDirs(
  dirs: readonly string[],
  contentBase: string,
  head: (url: string) => Promise<number>,
): Promise<string[]> {
  const kept: string[] = [];
  for (const dir of dirs) {
    if ((await head(manifestUrl(contentBase, dir, "en"))) !== 404) {
      kept.push(dir);
    }
  }
  return kept;
}

/**
 * Dossiers de contenu à sonder pour un bundle : le primaire, les buckets datés
 * déjà découverts (`logs/cdn-content-dirs.json`) et ceux de la fenêtre
 * récente. Un nouveau set Live (me5-5 → `20260915_1700`) n'est publié que
 * dans son bucket daté ; sans cette liste, la Sync ne voyait que
 * `10101_0000` et comptait ses bundles comme indisponibles.
 *
 * La racine porte la version du client, et une nouvelle version n'a plus tous
 * les anciens dossiers (7 sur 23 sous 1.45.1). La liste est donc revérifiée à
 * chaque changement de racine : un seul dossier retiré suffisait à déclarer
 * les manifestes incomplets et à chercher chaque bundle dossier par dossier.
 */
export async function resolveLiveContentDirs(opts: {
  contentBase: string;
  cacheRoot: string;
  knownDirs?: readonly string[];
  now?: Date;
  headStatus?: (url: string) => Promise<number>;
}): Promise<string[]> {
  const file = path.join(opts.cacheRoot, "logs", LIVE_CONTENT_DIRS_FILE);
  const known = readKnownDatedDirs(file);
  const remembered =
    known.contentBase === opts.contentBase
      ? known.dirs
      : await dropWithdrawnDirs(
          known.dirs,
          opts.contentBase,
          opts.headStatus ?? defaultHeadStatus,
        );
  const probed = await probeLiveContentDirs({
    contentBase: opts.contentBase,
    knownDirs: [...(opts.knownDirs ?? []), ...remembered],
    now: opts.now,
    headStatus: opts.headStatus,
    lookbackDays: remembered.length ? 60 : COLD_START_LOOKBACK_DAYS,
  });
  const dated = [...new Set([...probed.probedOk, ...remembered])]
    .filter((d) => d !== DEFAULT_CONTENT_DIR)
    .sort()
    .reverse();
  writeJsonFile(file, {
    updatedAt: (opts.now ?? new Date()).toISOString(),
    contentBase: opts.contentBase,
    dirs: dated,
  });
  return mergeContentDirLists(opts.knownDirs ?? [], dated);
}
