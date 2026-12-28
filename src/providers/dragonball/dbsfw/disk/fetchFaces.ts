/**
 * Fusion World faces → `data/dragonball/fw/cards/{set}/{lang}/{card}/art.<source>.webp`.
 *
 * Bandai's own face first (its URL, already in `print_assets`, names the exact
 * print), then dbscards (`fw.dbscards.fr`) for the larger scan and the awakened
 * side. Their list knows collector numbers only, and a number holds the base
 * card and its parallels: every picture is checked against Bandai's before it is
 * filed. Taken at their word they had put the base card's picture on 2 257
 * parallels. No invented URL — only what the scrapes stored.
 *
 * Two locales, each filed under its own folder because they are different
 * printings: `en` for the English one, `ja` for the Japanese one — read from
 * Bandai's `asia-en` catalogue so it reads "Son Goten" rather than 孫悟天.
 * There is no French; Bandai never published one.
 *
 * Sequential like every other pass here — this host bans by the hour when a
 * pass goes parallel.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { httpGet } from "@/lib/http/httpClient";
import { packCardDir } from "@/lib/packPaths";
import {
  buildDbscardsIndex,
  listDbscardsEntries,
  type DbscardsIndex,
  type DbscardsIndexEntry,
} from "@/providers/shared/tcgcards/list";
import { dbscardsLeaderSides } from "@/providers/shared/tcgcards/leaderSides";
import { dbscardsIndexPath } from "@/providers/shared/tcgcards/scrapeList";
import {
  bestProvenFace,
  loadOtherPrints,
  rightTwoSidedFace,
  saveOtherPrints,
  setAsideFace,
  setAsideOtherPrints,
} from "@/providers/shared/cardCatalogue/otherPrints";
import {
  clearSoftbanState,
  isSoftbanRefusal,
  recordSoftbanFailure,
  softbanRemainingMs,
} from "@/providers/shared/softban";
import { dataPackPath } from "@/providers/shared/catalogCorpus";
import { promoteResolvedFace } from "@/providers/shared/cardFaces";

import {
  dbsFwFaceFileOf,
  dbsFwFaceFilename,
  dbsFwFaceSourceOf,
  pickBestFwFace,
  recordFwFaceDecision,
  type DbsFwFaceRole,
  type DbsFwFaceSource,
  type DbsFwStoredFace,
} from "./faceChoice";
import {
  DBS_FW_PACK_ID,
  dbsFwCardFolder,
  loadDbsFwIndex,
  type DbsFwAssetRow,
} from "../indexStore";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { sleep } from "@/lib/async";
import { createTtlCache } from "@/lib/cache";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();
/** Sixty, as for Masters: this host tarpits, and a short budget silently loses. */
const DOWNLOAD_TIMEOUT_MS = 60_000;
const MAX_FACE_BYTES = 2 * 1024 * 1024;
const MIN_WEBP_BYTES = 100;
const SOFTBAN_LEDGER = "faces";
const PROGRESS_EVERY_MS = 10_000;

/**
 * The locales this pack files faces under — one per *printing*.
 *
 * `ja` is the Japanese card whatever names it: dbscards lists it as `ja`,
 * Bandai serves its images from `/card/jp/` and its catalogue from four paths
 * at once. One printing, one folder, whichever source filled it — which is why
 * no name translation is needed here.
 */
export const DBS_FW_FACE_LANGS = ["en", "ja"] as const;

export type FetchDbsFwFacesOptions = {
  force?: boolean;
  langs?: readonly string[];
  /** Restrict to these set codes (e.g. `e` for Energy Markers). */
  setCodes?: readonly string[];
  limit?: number;
  delayMs?: number;
};

export type FetchDbsFwFacesResult = {
  ok: number;
  skip: number;
  miss: number;
  fail: number;
  throttled: number;
  total: number;
};

const indexCache = new Map<string, DbscardsIndex>();

/**
 * The crawled Fusion World list, or an empty index when it was never scraped.
 *
 * Absence is not an error — the pass simply has nothing to fetch and says so,
 * rather than inventing URLs. Fusion World has no slug-construction fallback
 * because it never had a faces pass to grow one.
 */
function fwIndex(lang: string): DbscardsIndex {
  const key = lang.toLowerCase();
  const cached = indexCache.get(key);
  if (cached) return cached;
  let index: DbscardsIndex;
  try {
    index = buildDbscardsIndex(
      readJsonFile<DbscardsIndexEntry[]>(
        dbscardsIndexPath(DBS_FW_PACK_ID, key),
      ),
    );
  } catch {
    index = new Map();
  }
  indexCache.set(key, index);
  return index;
}

/**
 * Both listed files of one entry. A Leader's are told apart by their names: the
 * tile calls "recto" the side it shows first, which is the awakened one.
 */
export function fwListedFaces(
  entry: Pick<DbscardsIndexEntry, "imageFront" | "imageBack">,
): { front: string | null; back: string | null } {
  return (
    dbscardsLeaderSides(entry) ?? {
      front: entry.imageFront ?? null,
      back: entry.imageBack ?? null,
    }
  );
}

/**
 * Bandai SAMPLE URL already indexed on the cardlist scrape — never invented.
 * Key = `printKey\\0lang` (see {@link buildFwAssetUrlMap}).
 */
export function fwBandaiAssetUrl(
  assetsByKeyLang: ReadonlyMap<string, string>,
  printKey: string,
  lang: string,
): string | null {
  const raw =
    assetsByKeyLang.get(`${printKey}\0${lang.trim().toLowerCase()}`)?.trim() ||
    "";
  if (!/^https?:\/\//i.test(raw)) return null;
  return raw;
}

export function buildFwAssetUrlMap(
  assets: readonly DbsFwAssetRow[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const asset of assets) {
    const url = (asset.art ?? asset.imageUrl)?.trim();
    if (!url) continue;
    map.set(`${asset.printKey}\0${asset.lang.trim().toLowerCase()}`, url);
  }
  return map;
}

/** On-disk face for one source/role, any extension the host served. */
function storedFaceFile(
  cardDir: string,
  source: DbsFwFaceSource,
  role: DbsFwFaceRole = "art",
): string | null {
  let names: string[];
  try {
    names = readdirSync(cardDir);
  } catch {
    return null;
  }
  for (const name of names) {
    const parsed = dbsFwFaceFileOf(name);
    if (parsed?.source === source && parsed.role === role) return name;
  }
  return null;
}

type Download = { buf: Buffer | null; url?: string; throttled: boolean };

async function downloadFace(url: string): Promise<Download> {
  let last: Download = { buf: null, throttled: false };
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await httpGet<Buffer>(url, {
        headers: { "User-Agent": CHROME_USER_AGENT },
        responseType: "arraybuffer",
        timeout: DOWNLOAD_TIMEOUT_MS,
        maxContentLength: MAX_FACE_BYTES,
        noDedup: true,
        probe: true,
      });
      const buf = res.data;
      // A body too small to be an image is an error page wearing a `.webp` name.
      if (!buf || buf.byteLength < MIN_WEBP_BYTES)
        return { buf: null, throttled: false };
      return { buf: Buffer.from(buf), url, throttled: false };
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      last = { buf: null, throttled: isSoftbanRefusal(error) };
      // A 4xx is an answer, refusal or absence; only a silence is asked again.
      const answered = status != null && status < 500;
      if (last.throttled || answered || attempt >= 3) return last;
      await sleep(400 * attempt);
    }
  }
  return last;
}

/**
 * Every face this card holds, whatever format its source served.
 *
 * The directory is scanned rather than probed name by name: a source is free to
 * answer in PNG or JPEG, and `art.bandai.png` is as much a face as
 * `art.dbscards.webp`.
 */
async function readStoredFaces(cardDir: string): Promise<DbsFwStoredFace[]> {
  let names: string[];
  try {
    names = readdirSync(cardDir);
  } catch {
    return [];
  }
  const out: DbsFwStoredFace[] = [];
  for (const name of names) {
    const source = dbsFwFaceSourceOf(name);
    if (!source) continue;
    try {
      const meta = await sharp(path.join(cardDir, name)).metadata();
      out.push({
        source,
        file: name,
        width: meta.width ?? 0,
        height: meta.height ?? 0,
      });
    } catch {
      /* unreadable file — not a candidate */
    }
  }
  return out;
}

/**
 * Rank what this card holds and record the winner.
 *
 * Run for every card the pass walks, downloaded or not, so a change of ranking
 * policy costs one pass and no re-download.
 */
export async function promoteBestFwFace(
  cardDir: string,
  lang = "en",
): Promise<DbsFwFaceSource | null> {
  const stored = await readStoredFaces(cardDir);
  const best = pickBestFwFace(stored, lang);
  if (!best) return null;
  // The file as stored, not a name rebuilt from the source: the extension is
  // whatever the source served.
  const winner = stored.find((face) => face.source === best);
  promoteResolvedFace({
    cardDir,
    filename: winner?.file ?? dbsFwFaceFilename(best),
  });
  return best;
}

export async function fetchDbsFwFaces(
  opts: FetchDbsFwFacesOptions = {},
): Promise<FetchDbsFwFacesResult> {
  const empty: FetchDbsFwFacesResult = {
    ok: 0,
    skip: 0,
    miss: 0,
    fail: 0,
    throttled: 0,
    total: 0,
  };
  const loaded = loadDbsFwIndex();
  if (!loaded) {
    rawLog.warn("── fw faces : pas de catalogue, rien à faire");
    return empty;
  }

  const cacheRoot = dataPackPath(DBS_FW_PACK_ID, "");
  const remaining = softbanRemainingMs(cacheRoot, Date.now(), SOFTBAN_LEDGER);
  if (remaining > 0) {
    rawLog.warn(
      `── fw faces : refroidissement en cours, encore ${Math.ceil(remaining / 60000)} min`,
    );
    return empty;
  }

  const langs = (opts.langs?.length ? opts.langs : DBS_FW_FACE_LANGS).map((l) =>
    l.toLowerCase(),
  );
  const setFilter = new Set(
    (opts.setCodes ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean),
  );
  const delayMs = opts.delayMs ?? 0;
  const stats = { ...empty };
  let throttledStreak = 0;
  const assetUrls = buildFwAssetUrlMap(loaded.assets);
  const otherPrints = loadOtherPrints(cacheRoot);
  /** Prints of one number try the same entries: one download serves them all. */
  const recent = createTtlCache<Download>({ ttlMs: 10 * 60_000, max: 24 });
  let setAside = 0;
  let swapped = 0;

  const noteThrottle = (host: string): boolean => {
    throttledStreak += 1;
    stats.throttled += 1;
    if (throttledStreak < 20) return false;
    recordSoftbanFailure(cacheRoot, {
      reason: `${host} a refusé 20 requêtes d'affilée`,
      name: SOFTBAN_LEDGER,
    });
    saveOtherPrints(cacheRoot, otherPrints);
    rawLog.warn("── fw faces : hôte fermé, arrêt et refroidissement");
    return true;
  };

  for (const lang of langs) {
    const index = fwIndex(lang);
    if (index.size === 0) {
      rawLog.warn(
        `── fw faces [${lang}] : liste dbscards absente — Bandai cardlist seulement`,
      );
    }
    const scoped = setFilter.size
      ? loaded.prints.filter((p) =>
          setFilter.has(p.setCode.trim().toLowerCase()),
        )
      : loaded.prints;
    const prints = opts.limit ? scoped.slice(0, opts.limit) : scoped;
    stats.total += prints.length;
    let done = 0;
    let lastProgressAt = Date.now();
    rawLog.info(`── fw faces [${lang}] (${prints.length} tirages)`);

    for (const print of prints) {
      done += 1;
      const cardDir = packCardDir(DBS_FW_PACK_ID, {
        set: print.setCode,
        lang,
        card: dbsFwCardFolder(print),
      });

      const printId = `${lang}:${print.printKey}`;
      let fetched = 0;
      const write = (role: DbsFwFaceRole, source: DbsFwFaceSource) => {
        return (buf: Buffer) => {
          const name = dbsFwFaceFilename(source, role);
          try {
            writeFileAtomic(path.join(cardDir, name), buf);
            fetched += 1;
            if (role === "back") recordFwFaceDecision(cardDir, "back", name);
          } catch {
            stats.fail += 1;
          }
        };
      };

      const bandaiUrl = fwBandaiAssetUrl(assetUrls, print.printKey, lang);
      if (bandaiUrl && (opts.force || !storedFaceFile(cardDir, "bandai"))) {
        const { buf, throttled } = await downloadFace(bandaiUrl);
        if (throttled) {
          if (noteThrottle("dbs-cardgame.com")) return stats;
        } else {
          throttledStreak = 0;
          if (buf) write("art", "bandai")(buf);
        }
        if (delayMs > 0) await sleep(delayMs);
      }
      const referenceFile = storedFaceFile(cardDir, "bandai");
      const reference = referenceFile
        ? readFileSync(path.join(cardDir, referenceFile))
        : null;

      const entries = listDbscardsEntries(
        index,
        `${print.setCode}-${print.number}`,
      ).map(fwListedFaces);
      // Without Bandai's face nothing tells the prints of a number apart.
      const listed = (reference ? entries : entries.slice(0, 1)).filter(
        (faces): faces is { front: string; back: string | null } =>
          faces.front != null,
      );
      const twoSided = listed.some((faces) => faces.back);
      const held = storedFaceFile(cardDir, "dbscards");
      const heldBack = storedFaceFile(cardDir, "dbscards", "back");

      if (referenceFile && held) {
        const pair = {
          ledger: otherPrints,
          print: printId,
          cardDir,
          reference: referenceFile,
        };
        if (heldBack) {
          const sides = await rightTwoSidedFace({
            ...pair,
            art: held,
            back: heldBack,
          });
          if (sides === "swapped") swapped += 1;
        }
        const aside = await setAsideOtherPrints({
          ...pair,
          // Which address a held file came from is unknown when there are
          // several, and for a Leader, whose sides used to be mixed up.
          faces: [
            {
              file: held,
              urls: listed.length === 1 && !twoSided ? [listed[0]!.front] : [],
            },
          ],
        });
        if (aside.length) {
          setAside += 1;
          const back = storedFaceFile(cardDir, "dbscards", "back");
          if (back) setAsideFace(cardDir, back);
        }
      }
      const missing =
        !storedFaceFile(cardDir, "dbscards") ||
        (twoSided && !storedFaceFile(cardDir, "dbscards", "back"));

      if (listed.length && (opts.force || missing)) {
        let throttled = false;
        const ask = async (url: string): Promise<Download> => {
          const known = recent.get(url);
          if (known) return known;
          const got = await downloadFace(url);
          if (got.buf) recent.set(url, got);
          if (delayMs > 0) await sleep(delayMs);
          return got;
        };
        const front = await bestProvenFace<Download>({
          ledger: otherPrints,
          print: printId,
          urls: listed.map((faces) => faces.front),
          reference,
          download: async (urls) => {
            for (const url of urls) {
              const got = await ask(url);
              if (got.buf || got.throttled) return got;
            }
            return { buf: null, throttled: false };
          },
        });
        throttled ||= front.throttled;
        const faces = listed.find((entry) => entry.front === front.url);
        const back = front.buf && faces?.back ? await ask(faces.back) : null;
        throttled ||= back?.throttled ?? false;
        if (throttled) {
          if (noteThrottle("fw.dbscards.fr")) return stats;
        } else {
          throttledStreak = 0;
        }
        if (front.buf) write("art", "dbscards")(front.buf);
        if (back?.buf) write("back", "dbscards")(back.buf);
      }

      try {
        const best = await promoteBestFwFace(cardDir, lang);
        if (!best) stats.miss += 1;
        else if (fetched > 0) stats.ok += 1;
        else stats.skip += 1;
      } catch {
        stats.fail += 1;
      }

      const now = Date.now();
      if (now - lastProgressAt >= PROGRESS_EVERY_MS || done === prints.length) {
        lastProgressAt = now;
        saveOtherPrints(cacheRoot, otherPrints);
        const pct = Math.round((done / prints.length) * 100);
        rawLog.info(
          `   ${done}/${prints.length} (${pct}%) ok=${stats.ok} skip=${stats.skip} miss=${stats.miss} bridé=${stats.throttled}`,
        );
      }
    }
  }

  if (swapped > 0) {
    rawLog.info(`── fw faces : ${swapped} Leaders remis à l'endroit`);
  }
  if (setAside > 0) {
    rawLog.info(
      `── fw faces : ${setAside} face${setAside === 1 ? "" : "s"} d'un autre tirage mise${setAside === 1 ? "" : "s"} de côté`,
    );
  }
  if (stats.throttled === 0) clearSoftbanState(cacheRoot, SOFTBAN_LEDGER);

  return stats;
}
