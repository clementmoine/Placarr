/**
 * Card faces → `data/dragonball/cg/cards/{set}/{lang}/{card}/art.webp`.
 *
 * One face per printing *in its own language*, filed per locale. dbscards
 * leads at 400x560, Bandai's own 260x363 stands in. English Deckplanet faces
 * are cloned from TCG Arena (`installArena`) then ranked here; HTTP is only
 * a gap-filler. Bandai SAMPLE URLs stay in sqlite as `artUrl`. Leader
 * `_b.webp` is not the pack sleeve.
 */
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { packCardDir } from "@/lib/packPaths";
import { foilPackDataDir } from "@/lib/runtimeData";

import {
  clearSoftbanState,
  isSoftbanStatus,
  recordSoftbanFailure,
  softbanRemainingMs,
} from "@/providers/shared/softban";

import {
  loadAttemptOrder,
  rankAttempts,
  recordAttempt,
  saveAttemptOrder,
  type AttemptOrderLedger,
} from "@/providers/shared/attemptOrder";

import {
  dbscardsFaceUrls,
  dbscardsPoolOf,
  dbscardsRarityCode,
} from "./dbscardsFaces";
import {
  buildDbscardsIndex,
  dbscardsFrontFromBack,
  dbscardsIsBackImage,
  listDbscardsEntries,
  type DbscardsIndex,
  type DbscardsIndexEntry,
} from "@/providers/shared/tcgcards/list";
import { dbscardsIndexPath } from "@/providers/shared/tcgcards/scrapeList";
import { promoteResolvedFace } from "@/providers/shared/cardFaces";
import {
  dbsFaceFileOf,
  dbsFaceFilename,
  dbsFaceSourceOf,
  pickBestFace,
  recordFaceDecision,
  type DbsFaceRole,
  type DbsFaceSource,
  type StoredFace,
} from "./faceChoice";
import { DBS_CG_CARDLIST_ORIGIN } from "../parse/cardlist";
import {
  DBS_CG_FACE_LANGS,
  DBS_CG_PACK_ID,
  dbsCgCardFolder,
  loadDbsCgIndex,
} from "../indexStore";
import { formatDbsCollectorNumber } from "../identity";
import { cardArtLikeness } from "@/providers/shared/cardCatalogue/cardArtLikeness";
import {
  bestProvenFace,
  loadOtherPrints,
  saveOtherPrints,
  settleFace,
  setAsideFace,
  setAsideOtherPrints,
} from "@/providers/shared/cardCatalogue/otherPrints";
import {
  dbscardsLeaderSides,
  loadLeaderSides,
  saveLeaderSides,
} from "@/providers/shared/tcgcards/leaderSides";

import { runWithConcurrency, sleep } from "@/lib/async";
import { createTtlCache } from "@/lib/cache";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();
export const DBS_MASTERS_DECKPLANET_BASE =
  "https://multi-deckplanet.us-southeast-1.linodeobjects.com/dbs_masters";
export const DBS_MASTERS_GITHUB_PAGES_BASE =
  "https://vitorjcorreia.github.io/Dragon-Ball-Masters-Arena/assets";
/*
  Sixty, not twenty. dbscards tarpits intermittently — measured at 28s on a
  file that then served fine — so a twenty-second budget expired on the good
  source and quietly took Bandai's smaller one instead. The pass looked
  healthy and could never produce a single 400x560.
*/
const DOWNLOAD_TIMEOUT_MS = 60_000;
/** Extra attempts when the host says nothing at all. Pokémon uses 2 as well. */
const DOWNLOAD_RETRIES = 2;
/** Grows per attempt: a host that is gasping is not helped by hurrying it. */
const RETRY_BACKOFF_MS = 3_000;
const MAX_FACE_BYTES = 2 * 1024 * 1024;
/*
  Sequential, like the Pokémon CDN scrape — and for the reason written there:
  parallelism tripped a soft-ban under `6×0.05s`. This pack made the same bet
  at 6×40ms over 14k requests and dbscards started answering 403 to
  everything. RTT sets the pace instead.
*/
const DEFAULT_CONCURRENCY = 1;
/** No artificial sleep: one request at a time is the throttle. */
const DEFAULT_DELAY_MS = 0;

/** Where the cooldown is written, next to the pack's other logs. */
const SOFTBAN_LEDGER = "faces";
const PREFERRED_HOST = "static.dbscards.fr";
const ATTEMPT_ORDER_LEDGER = "faces";
const MIN_WEBP_BYTES = 100;

export type FetchDbsCgFacesOptions = {
  force?: boolean;
  /** Locales to sync. Each is filed under its own `cards/<set>/<lang>/`. */
  langs?: readonly string[];
  /** First N prints (debug). */
  limit?: number;
  delayMs?: number;
  concurrency?: number;
  /** Pause before asking a silent host again. 0 in tests. */
  retryBackoffMs?: number;
};

export type FetchDbsCgFacesResult = {
  ok: number;
  skip: number;
  miss: number;
  fail: number;
  /** Prints whose best source refused us — they got a worse face, not none. */
  throttled: number;
  total: number;
};

/**
 * Deckplanet mirrors the **English** printings only — verified on the pixels:
 * `BT22-004` there reads "Gamma 1 & Gamma 2, Arrival of Heroes" and its footer
 * is stamped `EN`, at every resolution it serves. So these are candidates for
 * an English print and for nothing else; using them to fill a French one put
 * English faces on a French shelf.
 */
export function dbsMastersFaceUrls(
  setCode: string,
  collector: string,
): string[] {
  const setDir = setCode.trim().toUpperCase();
  const id = collector.trim().toUpperCase();
  return [
    `${DBS_MASTERS_DECKPLANET_BASE}/${id}.webp`,
    `${DBS_MASTERS_GITHUB_PAGES_BASE}/${setDir}/${id}.webp`,
  ];
}

/**
 * Bandai's own face for a locale — 260x363, but unmistakably that locale.
 *
 * EN lives at the site root (`/images/cardlist/…`), not `/en/` or `/us-en/`.
 * Those two 404; the US cardlist HTML points at `../../images/cardlist/cardimg/`.
 */
export function bandaiFaceUrl(collector: string, lang: string): string {
  const id = collector.trim().toUpperCase();
  if (lang.toLowerCase() === "en") {
    return `${DBS_CG_CARDLIST_ORIGIN}/images/cardlist/cardimg/${id}.png`;
  }
  return `${DBS_CG_CARDLIST_ORIGIN}/europe-fr/images/cartes/cardimg/${id}.png`;
}

/**
 * Every face worth trying for one print, in the order they should win.
 *
 * The rule is the locale, not the pixel count: a print is shown in the
 * language it was printed in. dbscards leads because it is that locale at
 * 400x560; Bandai's own 260x363 follows, still that locale. Deckplanet's
 * 860x1205 is only reachable for English prints — it is worth a lot of pixels
 * and none of them are in French.
 */
export type FaceCandidate = {
  source: DbsFaceSource;
  urls: string[];
  /**
   * Same collector number, other entries: the base card, a promo reprint, a
   * judge foil… Only worth asking when the picture can be checked.
   */
  sameNumber?: string[];
};

const dbscardsIndexCache = new Map<string, DbscardsIndex>();

/**
 * The crawled list, or an empty index when it has never been scraped.
 *
 * Absence is not an error: without it the pass builds URLs the way it always
 * did. With it, no URL is guessed at all for the 53% of French prints the list
 * covers.
 */
function dbscardsIndex(lang: string): DbscardsIndex {
  const key = lang.toLowerCase();
  const cached = dbscardsIndexCache.get(key);
  if (cached) return cached;
  let index: DbscardsIndex;
  try {
    index = buildDbscardsIndex(
      readJsonFile<DbscardsIndexEntry[]>(
        dbscardsIndexPath(DBS_CG_PACK_ID, key),
      ),
    );
  } catch {
    index = new Map();
  }
  dbscardsIndexCache.set(key, index);
  return index;
}

/**
 * Their own URL for this print, both sides, when the list carries it.
 *
 * A Leader's two files are told apart by their names, never by the tile's
 * labels — see {@link dbscardsLeaderSides}. The last rule is for entries
 * crawled before the tiles were parsed: a Leader's `image` points at its
 * awakened side and the front is the same path without the suffix, while a
 * plain card's `image` is its front and has no back at all.
 */
function dbscardsListedUrls(
  entry: DbscardsIndexEntry,
  role: DbsFaceRole,
): string[] {
  const sides = dbscardsLeaderSides(entry);
  if (sides) return [role === "back" ? sides.back : sides.front];
  if (entry.imageFront ?? entry.imageBack) {
    const side = role === "back" ? entry.imageBack : entry.imageFront;
    return side ? [side] : [];
  }
  if (!entry.image) return [];
  const isBack = dbscardsIsBackImage(entry.image);
  if (role === "back") return isBack ? [entry.image] : [];
  return [isBack ? dbscardsFrontFromBack(entry.image) : entry.image];
}

export function dbsCgFaceCandidates(input: {
  setCode: string;
  number: string;
  collector: string;
  lang: string;
  rarity?: string | null;
  fullName?: string | null;
  awakenedName?: string | null;
}): FaceCandidate[] {
  const lang = input.lang.toLowerCase();
  const out: FaceCandidate[] = [];

  /*
    Their own URL first, when their list carries this print — no slug rule, no
    layout probe, no wasted request. Construction stays behind it for the ~47%
    of French prints the list does not cover.
  */
  const [listed, ...others] = listDbscardsEntries(
    dbscardsIndex(lang),
    `${input.setCode}-${input.number}`.toLowerCase(),
    dbscardsRarityCode(input.rarity),
  );

  if (listed) {
    const urls = dbscardsListedUrls(listed, "art");
    const sameNumber = others
      .flatMap((entry) => dbscardsListedUrls(entry, "art"))
      .filter((url) => !urls.includes(url));
    out.push({
      source: "dbscards",
      urls,
      ...(sameNumber.length ? { sameNumber: [...new Set(sameNumber)] } : {}),
    });
  } else if (input.fullName) {
    out.push({
      source: "dbscards",
      urls: dbscardsFaceUrls({
        setCode: input.setCode,
        number: input.number,
        lang,
        rarity: input.rarity,
        fullName: input.fullName,
        awakenedName: input.awakenedName,
      }),
    });
  }
  out.push({ source: "bandai", urls: [bandaiFaceUrl(input.collector, lang)] });
  // English only — Deckplanet mirrors no French printing.
  if (lang === "en") {
    out.push({
      source: "deckplanet",
      urls: dbsMastersFaceUrls(input.setCode, input.collector),
    });
  }
  return out;
}

export function isWebpBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  );
}

function toBuffer(data: unknown): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  return Buffer.from(String(data));
}

export function isPngBuffer(buf: Buffer): boolean {
  return buf.length >= 8 && buf.toString("hex", 0, 8) === "89504e470d0a1a0a";
}

export function isJpegBuffer(buf: Buffer): boolean {
  return buf.length >= 3 && buf.toString("hex", 0, 3) === "ffd8ff";
}

/**
 * The face as the source served it, with the extension that names it.
 *
 * It used to be re-encoded: Bandai serves PNG, the pack stored WebP, so every
 * one of its faces went through `webp({ quality: 92 })` — **lossy**, and
 * permanently. A catalogue that ranks faces on quality has no business
 * degrading them on the way in, and now that the filename carries its own
 * extension there is no reason left to: the bytes are written exactly as they
 * arrived.
 *
 * Refusing an unknown format is deliberate. A body that is neither WebP, PNG
 * nor JPEG is an error page wearing an image URL, and storing it would put a
 * broken file in the ranking.
 */
function faceFormat(buf: Buffer): "webp" | "png" | "jpg" | null {
  if (isWebpBuffer(buf)) return "webp";
  if (isPngBuffer(buf)) return "png";
  if (isJpegBuffer(buf)) return "jpg";
  return null;
}

export type FaceDownload = {
  buf: Buffer | null;
  /** The format the source served, which names the file. */
  ext?: "webp" | "png" | "jpg";
  /** The address that served it. */
  url?: string;
  throttled: boolean;
};

/** Hosts that told us to go away, for the rest of this run. */
type BannedHosts = Set<string>;

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

async function downloadFace(
  urls: readonly string[],
  banned: BannedHosts,
  retryBackoffMs = RETRY_BACKOFF_MS,
  /** Called for answers only — a 200 or a 404, never a silence. */
  onAnswer?: (url: string, hit: boolean) => void,
): Promise<FaceDownload> {
  let throttled = false;
  for (const url of urls) {
    /*
      Once a host has refused us, every further request to it is both useless
      and rude — and it is thousands of them. Skipping keeps the run honest
      (the print still counts as throttled) without leaning on the ban.
    */
    if (banned.has(hostOf(url))) {
      throttled = true;
      continue;
    }
    /*
      Retry a timeout, do not retry a 404.

      The slow host answers erratically: the same URL times out, then serves
      fine minutes later. Measured — three cards written off as missing all
      returned 200 on a second look. One attempt therefore loses cards *and*
      lies about why, since a timeout is indistinguishable from an absence in
      the result. A 404 is an answer and is taken at its word.
    */
    let attempt = 0;
    for (;;) {
      try {
        const response = await httpGet<ArrayBuffer>(url, {
          responseType: "arraybuffer",
          timeout: DOWNLOAD_TIMEOUT_MS,
          maxContentLength: MAX_FACE_BYTES,
          noDedup: true,
          headers: {
            "User-Agent": CHROME_USER_AGENT,
            Accept: "image/webp,image/*,*/*;q=0.8",
          },
          validateStatus: (status) => status === 200,
        });
        const raw = toBuffer(response.data);
        if (raw.byteLength < MIN_WEBP_BYTES) break;
        const ext = faceFormat(raw);
        if (ext) {
          onAnswer?.(url, true);
          return { buf: raw, ext, url, throttled };
        }
        break;
      } catch (error) {
        const status = (error as { response?: { status?: number } } | undefined)
          ?.response?.status;
        if (isSoftbanStatus(status)) {
          throttled = true;
          banned.add(hostOf(url));
          break;
        }
        // A status at all means the host answered; only silence is worth
        // asking again.
        if (status != null) {
          onAnswer?.(url, false);
          break;
        }
        if (attempt >= DOWNLOAD_RETRIES) break;
        attempt += 1;
        if (retryBackoffMs > 0) await sleep(retryBackoffMs * attempt);
      }
    }
  }
  return { buf: null, throttled };
}

/** What this card already holds, with the sizes the ranking needs. */
async function readStoredFaces(cardDir: string): Promise<StoredFace[]> {
  let names: string[];
  try {
    names = readdirSync(cardDir);
  } catch {
    return [];
  }
  const { default: sharp } = await import("sharp");
  const out: StoredFace[] = [];
  for (const name of names) {
    const source = dbsFaceSourceOf(name);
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
 * The file this card already holds for a source and role, whatever its format.
 *
 * Probing one fixed name would miss `art.bandai.png` and re-download it every
 * run — the skip has to ask the same question the reader does: is there a face
 * from this source, in any format the source might have served?
 */
function storedFaceFile(
  cardDir: string,
  source: DbsFaceSource,
  role: DbsFaceRole = "art",
): string | null {
  let names: string[];
  try {
    names = readdirSync(cardDir);
  } catch {
    return null;
  }
  for (const name of names) {
    const parsed = dbsFaceFileOf(name);
    if (parsed?.source === source && parsed.role === role) return name;
  }
  return null;
}

/** `…/BT1-001.png?v=2` → `png`; `jpeg` reads as `jpg`, like {@link faceFormat}. */
function urlImageFormat(url: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  const ext = path.extname(pathname).slice(1).toLowerCase();
  if (!ext) return null;
  return ext === "jpeg" ? "jpg" : ext;
}

/**
 * A held file in a format none of its source's URLs name is not what the
 * source served.
 *
 * That is the trace the old re-encode left: Bandai's cardlist names a `.png`
 * and the pass stored `art.bandai.webp`, lossy, until 2026-08-15. The per-source
 * skip then kept those files for good — they counted as "held". Reading the
 * mismatch off the URLs rather than off a source name means the pass takes back
 * exactly the files it once degraded, and nothing a source really served.
 *
 * Conservative on purpose: a URL with no extension says nothing, so the file
 * stays. And should a source answer in another format than its URL names, the
 * file would be asked again at each pass — measured on Bandai, it does not
 * (`image/png` behind every `.png`).
 */
export function isNotWhatTheSourceServes(
  file: string,
  urls: readonly string[],
): boolean {
  if (urls.length === 0) return false;
  const held = urlImageFormat(`file:///${file}`);
  const named = urls.map(urlImageFormat);
  if (!held || named.some((format) => format == null)) return false;
  return !named.includes(held);
}

/**
 * Drop the other formats of a face that has just been written.
 *
 * One source, one role, one file: two would both reach the ranking, and the
 * stale one could win a tie.
 */
function removeOtherFormats(cardDir: string, kept: string): void {
  const keptFace = dbsFaceFileOf(kept);
  if (!keptFace) return;
  let names: string[];
  try {
    names = readdirSync(cardDir);
  } catch {
    return;
  }
  for (const name of names) {
    if (name === kept) continue;
    const face = dbsFaceFileOf(name);
    if (face?.source !== keptFace.source || face.role !== keptFace.role) {
      continue;
    }
    try {
      rmSync(path.join(cardDir, name));
    } catch {
      /* still there next pass, when it is tried again */
    }
  }
}

/**
 * Displayed art filename — re-rank by pixels + provenance every time.
 * `face.json` is not SSOT (optional dig audit only).
 */
export async function resolveDbsArtFilename(
  cardDir: string,
  lang = "fr",
): Promise<string | null> {
  const stored = await readStoredFaces(cardDir);
  const best = pickBestFace(stored, lang);
  if (!best) return null;
  const winner = stored.find((face) => face.source === best);
  return winner?.file ?? dbsFaceFilename(best);
}

/**
 * Rank what this card holds and optionally record the winner (dig audit).
 *
 * `lang` because the tie-break is per locale — Deckplanet is an English source
 * and has no business breaking a tie on a French card.
 */
export async function promoteBestFace(
  cardDir: string,
  lang = "fr",
): Promise<DbsFaceSource | null> {
  const stored = await readStoredFaces(cardDir);
  const best = pickBestFace(stored, lang);
  if (!best) return null;
  /*
    The file as it sits on disk, not a name rebuilt from the source — the
    extension belongs to whatever the source served, so rebuilding it would
    point the decision at a `.webp` that may not exist.
  */
  const winner = stored.find((face) => face.source === best);
  // Optional dig audit — display resolve uses {@link resolveDbsArtFilename}.
  promoteResolvedFace({
    cardDir,
    filename: winner?.file ?? dbsFaceFilename(best),
  });
  return best;
}

export async function fetchDbsCgFaces(
  opts: FetchDbsCgFacesOptions = {},
): Promise<FetchDbsCgFacesResult> {
  const loaded = loadDbsCgIndex();
  const empty: FetchDbsCgFacesResult = {
    ok: 0,
    skip: 0,
    miss: 0,
    fail: 0,
    throttled: 0,
    total: 0,
  };
  if (!loaded) {
    rawLog.warn("── faces : pas de catalog.sqlite — scrape d’abord");
    return empty;
  }

  /*
    dbscards slugs need the printed name. Prefer the job's own locale, then
    FR — EN names on a French host 404, but the collector still has a French
    slug that might hit.
  */
  const titlesByPrint = new Map<
    string,
    Map<string, (typeof loaded.titles)[number]>
  >();
  for (const title of loaded.titles) {
    const lang = title.lang.toLowerCase();
    let inner = titlesByPrint.get(title.printKey);
    if (!inner) {
      inner = new Map();
      titlesByPrint.set(title.printKey, inner);
    }
    inner.set(lang, title);
  }

  let prints = loaded.prints;
  if (opts.limit && opts.limit > 0) {
    prints = prints.slice(0, opts.limit);
  }

  const langs = opts.langs?.length ? opts.langs : DBS_CG_FACE_LANGS;
  const retryBackoffMs = opts.retryBackoffMs ?? RETRY_BACKOFF_MS;
  const concurrency = Math.max(1, opts.concurrency ?? DEFAULT_CONCURRENCY);
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const force = opts.force === true;
  rawLog.info(
    `── faces [${langs.join(",")}] (${prints.length} tirages) concurrency=${concurrency} delayMs=${delayMs}${force ? " force" : ""}`,
  );

  /** Shared across the pool so one refusal stops the whole run pestering. */
  const banned: BannedHosts = new Set();

  /** Which URL shape has been answering, per source and set. Survives runs. */
  const order: AttemptOrderLedger = loadAttemptOrder(
    foilPackDataDir(DBS_CG_PACK_ID),
    ATTEMPT_ORDER_LEDGER,
  );

  /*
    A cooldown outlives the process on purpose. An in-memory flag protects only
    the run that got banned; the next one starts innocent, hammers the same
    host and extends the block. Same ledger the Pokémon CDN scrape keeps.
  */
  const cacheRoot = foilPackDataDir(DBS_CG_PACK_ID);
  const remainingMs = softbanRemainingMs(cacheRoot, Date.now(), SOFTBAN_LEDGER);
  if (remainingMs > 0) {
    const waitS = Math.ceil(remainingMs / 1000);
    rawLog.warn(
      `── refroidissement actif : ${waitS}s restantes avant de réinterroger la source préférée.`,
    );
    rawLog.warn(
      "   La passe continue avec les sources de repli — relancer --force après ce délai pour la haute définition.",
    );
    banned.add(PREFERRED_HOST);
  }

  /** Leaders whose two sides are known to be the right way round. */
  const leaderSides = loadLeaderSides(cacheRoot);
  /** Faces that turned out to be another print of the same number. */
  const otherPrints = loadOtherPrints(cacheRoot);
  let setAside = 0;
  /** Bandai's own awakened side, addressed by the exact print. */
  const publisherBacks = new Map(
    loaded.assets.flatMap((asset) =>
      asset.back?.startsWith("http")
        ? [[`${asset.lang.toLowerCase()}:${asset.printKey}`, asset.back]]
        : [],
    ),
  );
  /*
    Prints of one number are walked one after the other and try the same
    entries: one download serves them all.
  */
  const recent = createTtlCache<FaceDownload>({ ttlMs: 10 * 60_000, max: 24 });

  const stats: FetchDbsCgFacesResult = {
    ok: 0,
    skip: 0,
    miss: 0,
    fail: 0,
    throttled: 0,
    total: prints.length,
  };

  /*
    Only prints that exist in that language. 1193 of the 8434 have no French
    title — English-only releases (DRAFT BOX, EXPANSION SET 09-18…) that came
    in with the English scrape. Asking Bandai's French CDN for them was 1193
    guaranteed 404s, and it made a quarter of the run look like failures.
  */
  const titledIn = new Map<string, Set<string>>();
  for (const title of loaded.titles) {
    const lang = title.lang.toLowerCase();
    if (!titledIn.has(lang)) titledIn.set(lang, new Set());
    titledIn.get(lang)!.add(title.printKey);
  }
  const jobs = langs.flatMap((lang) => {
    const known = titledIn.get(lang.toLowerCase());
    return prints
      .filter((print) => known?.has(print.printKey))
      .map((print) => ({ print, lang }));
  });
  stats.total = jobs.length;

  /*
    Progress on a clock, not on a count.
    
    Per-job cost spans three orders of magnitude here — a held source is a
    stat() while a throttled dbscards answers in fifteen seconds — so any
    fixed number of jobs is wrong for one half of the pass. Counting made the
    first line land after ~1h45 of the French leg, just before the admin's
    two-hour timeout: a run that reported nothing until it was killed, which is
    the failure this logging exists to prevent.
  */
  let done = 0;
  const PROGRESS_EVERY_MS = 30_000;
  let lastProgressAt = Date.now();

  await runWithConcurrency(
    jobs,
    concurrency,
    async ({ print, lang }) => {
      const cardDir = packCardDir(DBS_CG_PACK_ID, {
        set: print.setCode,
        lang,
        card: dbsCgCardFolder(print),
      });
      const collector = formatDbsCollectorNumber(
        print.setCode,
        print.number,
        print.grouping,
      );
      const titlesFor = titlesByPrint.get(print.printKey);
      const title = titlesFor?.get(lang) ?? titlesFor?.get("fr");
      const candidates = dbsCgFaceCandidates({
        setCode: print.setCode,
        number: print.number,
        collector,
        lang,
        rarity: title?.rarity,
        fullName: title?.fullName,
        awakenedName: title?.awakenedName,
      });

      let fetched = 0;
      let throttledHere = false;
      const printId = `${lang.toLowerCase()}:${print.printKey}`;
      const listedEntries = listDbscardsEntries(
        dbscardsIndex(lang),
        `${print.setCode}-${print.number}`.toLowerCase(),
        dbscardsRarityCode(title?.rarity),
      );

      const fetchFrom = async (
        source: DbsFaceSource,
        urls: readonly string[],
        reference: Buffer | null = null,
      ): Promise<FaceDownload> => {
        /*
        Try the pool that has been answering for this set first.

        A set lives entirely in one of dbscards' two pools — measured, three
        sets sampled were homogeneous — but which one is not derivable. So one
        card's answer settles the rest of its set, turning a wasted request per
        card into one per set.
      */
        const orderKey = `${source}:${lang}:${print.setCode}`;
        const got = await bestProvenFace<FaceDownload>({
          ledger: otherPrints,
          print: printId,
          urls,
          reference,
          download: async (left) => {
            const known = left.length === 1 ? recent.get(left[0]!) : undefined;
            if (known) return known;
            const face = await downloadFace(
              left,
              banned,
              retryBackoffMs,
              source === "dbscards"
                ? (url, hit) =>
                    recordAttempt(order, orderKey, dbscardsPoolOf(url), hit)
                : undefined,
            );
            if (face.buf && face.url && reference) recent.set(face.url, face);
            return face;
          },
        });
        if (got.throttled) throttledHere = true;
        return got;
      };

      const pairs = listedEntries.flatMap((entry) => {
        const sides = dbscardsLeaderSides(entry);
        return sides ? [sides] : [];
      });

      const fillFrom = async (
        candidate: FaceCandidate,
        witness: { file: string; bytes: Buffer } | null = null,
      ): Promise<void> => {
        /*
        Skip is per *source*, not per card. That is what lets a later pass fill
        in only what is missing — a card already holding Bandai's face still
        gets asked for the dbscards one, so a run interrupted by a ban is
        repaired by simply running again, no `--force` needed.
      */
        const held = storedFaceFile(cardDir, candidate.source);
        /*
        Right picture, but not quite Bandai's: maybe a stamped version (Judge,
        Collector) of a card whose own entry is listed too. Asked once.
      */
        const near = Boolean(
          held &&
          witness &&
          candidate.sameNumber &&
          !pairs.length &&
          otherPrints.near[`${printId}/${held}`],
        );
        if (
          !force &&
          held &&
          !near &&
          !isNotWhatTheSourceServes(held, candidate.urls)
        ) {
          return;
        }
        const listed = witness
          ? [...candidate.urls, ...(candidate.sameNumber ?? [])]
          : candidate.urls;
        const urls =
          candidate.source === "dbscards" && !candidate.sameNumber
            ? rankAttempts(
                order,
                `${candidate.source}:${lang}:${print.setCode}`,
                listed,
                dbscardsPoolOf,
              )
            : listed;
        const { buf, ext, throttled } = await fetchFrom(
          candidate.source,
          urls,
          witness?.bytes ?? null,
        );
        if (near && held && witness && !throttled) {
          settleFace(otherPrints, printId, cardDir, held, witness.file);
        }
        if (!buf) return;
        if (near && held && witness) {
          const before = readFileSync(path.join(cardDir, held));
          const gain =
            ((await cardArtLikeness(witness.bytes, buf)) ?? 0) -
            ((await cardArtLikeness(witness.bytes, before)) ?? 0);
          if (gain <= 0) return;
        }
        const file = path.join(
          cardDir,
          dbsFaceFilename(candidate.source, "art", ext ?? "webp"),
        );
        try {
          writeFileAtomic(file, buf);
          removeOtherFormats(cardDir, path.basename(file));
          if (witness) {
            settleFace(
              otherPrints,
              printId,
              cardDir,
              path.basename(file),
              witness.file,
            );
          }
          fetched += 1;
        } catch {
          stats.fail += 1;
        }
      };

      /*
      Bandai first: its file is named after the exact print, so its picture is
      what tells whether the others — filed by collector number alone — show
      this print or another one under the same number.
    */
      for (const candidate of candidates) {
        if (candidate.source === "bandai") await fillFrom(candidate);
      }
      const referenceFile = storedFaceFile(cardDir, "bandai");
      const reference = referenceFile
        ? readFileSync(path.join(cardDir, referenceFile))
        : null;

      /*
      Both sides of a Leader are asked and written together, once. That is what
      repairs the ones stored before their sides were read correctly: "held"
      says nothing about which side a file is, and replacing only one of them
      would show the same side twice. When a side does not answer, nothing held
      is touched and the ordinary path below fills what is missing.
    */
      // Without a reference nothing tells the prints of a number apart.
      const leaderPairs = reference ? pairs : pairs.slice(0, 1);
      const pairKnown =
        leaderPairs.some(
          (sides) => leaderSides.fronts[printId] === sides.front,
        ) &&
        storedFaceFile(cardDir, "dbscards") != null &&
        storedFaceFile(cardDir, "dbscards", "back") != null;
      let pairWritten = false;
      if (leaderPairs.length && (force || !pairKnown)) {
        const front = await fetchFrom(
          "dbscards",
          leaderPairs.map((sides) => sides.front),
          reference,
        );
        const sides = leaderPairs.find((pair) => pair.front === front.url);
        const back =
          front.buf && sides
            ? await downloadFace([sides.back], banned, retryBackoffMs)
            : null;
        if (back?.throttled) throttledHere = true;
        if (front.buf && back?.buf && sides) {
          try {
            for (const [role, side] of [
              ["art", front],
              ["back", back],
            ] as const) {
              const name = dbsFaceFilename(
                "dbscards",
                role,
                side.ext ?? "webp",
              );
              writeFileAtomic(path.join(cardDir, name), side.buf!);
              removeOtherFormats(cardDir, name);
              if (role === "back") recordFaceDecision(cardDir, role, name);
            }
            leaderSides.fronts[printId] = sides.front;
            leaderSides.dirty = true;
            pairWritten = true;
            fetched += 1;
          } catch {
            stats.fail += 1;
          }
        }
      }

      const refused = new Set(otherPrints.refused[printId] ?? []);
      const pairRefused =
        leaderPairs.length > 0 &&
        leaderPairs.every((sides) => refused.has(sides.front));
      if (referenceFile) {
        /*
        A Leader whose pair is still to be repaired may hold its awakened side
        as its art: that is a side the wrong way round, not another print.
      */
        const pairPending =
          leaderPairs.length > 0 && !pairKnown && !pairWritten && !pairRefused;
        const faces = candidates.flatMap((candidate) => {
          if (candidate.source === "bandai") return [];
          if (candidate.source === "dbscards" && pairPending) return [];
          const file = storedFaceFile(cardDir, candidate.source);
          // Which entry a held file came from is unknown when there are
          // several: they are asked again, one by one, picture in hand.
          return file
            ? [{ file, urls: candidate.sameNumber ? [] : candidate.urls }]
            : [];
        });
        const aside = await setAsideOtherPrints({
          ledger: otherPrints,
          print: printId,
          cardDir,
          reference: referenceFile,
          faces,
        });
        setAside += aside.length;
        const back = storedFaceFile(cardDir, "dbscards", "back");
        if (
          back &&
          pairRefused &&
          aside.some((file) => dbsFaceSourceOf(file) === "dbscards")
        ) {
          setAsideFace(cardDir, back);
        }
      }

      for (const candidate of candidates) {
        if (candidate.source === "bandai") continue;
        if (pairWritten && candidate.source === "dbscards") continue;
        await fillFrom(
          candidate,
          referenceFile && reference
            ? { file: referenceFile, bytes: reference }
            : null,
        );
      }
      /*
      The awakened verso, for the Leaders that have one.

      `dbscardsFaceUrls({ face: "back" })` was written with the front URLs and
      then never called, so French held zero versos against 503 prints that
      name an awakened side — the English ones exist only because `arena`
      copies them out of the local clone. Same filename `arena` uses, so both
      routes land on one name.
    */
      if (
        title?.awakenedName &&
        !pairWritten &&
        (force || !storedFaceFile(cardDir, "dbscards", "back"))
      ) {
        /*
        Their listed verso when we have it, constructed otherwise — including
        when the tile carries a front but no verso. Our catalogue is what says
        this print has an awakened side, so a tile without one is a gap in
        their markup, not evidence the side does not exist.
      */
        const refusedNow = new Set(otherPrints.refused[printId] ?? []);
        const backEntry = listedEntries.find((entry) => {
          const sides = dbscardsLeaderSides(entry);
          return !sides || !refusedNow.has(sides.front);
        });
        const listedBackUrls = backEntry
          ? dbscardsListedUrls(backEntry, "back")
          : [];
        // Every listed pair is another print: so would a built address be.
        const onlyOtherPrints = listedEntries.length > 0 && !backEntry;
        const backUrls = listedBackUrls.length
          ? listedBackUrls
          : onlyOtherPrints
            ? []
            : dbscardsFaceUrls(
                {
                  setCode: print.setCode,
                  number: print.number,
                  lang,
                  rarity: title.rarity,
                  fullName: title.fullName,
                  awakenedName: title.awakenedName,
                },
                { face: "back" },
              );
        const back = await downloadFace(backUrls, banned, retryBackoffMs);
        if (back.throttled) throttledHere = true;
        // A Leader without a published verso is ordinary, not a failure: it is
        // not counted as a miss.
        if (back.buf) {
          const awakenedDest = path.join(
            cardDir,
            dbsFaceFilename("dbscards", "back", back.ext ?? "webp"),
          );
          try {
            writeFileAtomic(awakenedDest, back.buf);
            // Same convention as the front: role + source, then a recorded
            // winner. A fixed single name had no room for a second source
            // and would have been silently overwritten by whichever ran last.
            recordFaceDecision(cardDir, "back", path.basename(awakenedDest));
          } catch {
            stats.fail += 1;
          }
        }
      }

      /*
      Bandai's awakened side when nobody else published one: small, but it is
      this print's own.
    */
      const publisherBack = publisherBacks.get(printId);
      if (
        publisherBack &&
        !storedFaceFile(cardDir, "bandai", "back") &&
        !storedFaceFile(cardDir, "dbscards", "back") &&
        !storedFaceFile(cardDir, "deckplanet", "back")
      ) {
        const back = await downloadFace(
          [publisherBack],
          banned,
          retryBackoffMs,
        );
        if (back.throttled) throttledHere = true;
        if (back.buf) {
          const name = dbsFaceFilename("bandai", "back", back.ext ?? "png");
          try {
            writeFileAtomic(path.join(cardDir, name), back.buf);
            recordFaceDecision(cardDir, "back", name);
          } catch {
            stats.fail += 1;
          }
        }
      }

      if (throttledHere) stats.throttled += 1;
      done += 1;
      const now = Date.now();
      if (now - lastProgressAt >= PROGRESS_EVERY_MS || done === jobs.length) {
        lastProgressAt = now;
        // A pass can be stopped halfway: what it repaired must not be redone.
        saveLeaderSides(cacheRoot, leaderSides);
        saveOtherPrints(cacheRoot, otherPrints);
        const pct = Math.round((done / jobs.length) * 100);
        rawLog.info(
          `   ${done}/${jobs.length} (${pct}%) ok=${stats.ok} skip=${stats.skip} miss=${stats.miss} bridé=${stats.throttled}`,
        );
      }

      try {
        const best = await promoteBestFace(cardDir, lang);
        if (!best) {
          stats.miss += 1;
          return;
        }
        if (fetched > 0) stats.ok += 1;
        else stats.skip += 1;
      } catch {
        stats.fail += 1;
      }
    },
    { delayMs: delayMs },
  );

  saveAttemptOrder(
    foilPackDataDir(DBS_CG_PACK_ID),
    ATTEMPT_ORDER_LEDGER,
    order,
  );

  rawLog.info(
    `── faces ok=${stats.ok} skip=${stats.skip} miss=${stats.miss} fail=${stats.fail}` +
      (setAside ? ` autre-tirage=${setAside}` : ""),
  );
  if (banned.has(PREFERRED_HOST) && remainingMs === 0) {
    /*
      Circuit breaker : le reset grandit à chaque ouverture consécutive
      (2 → 5 → 15 → 60 min). Une sonde qui passe referme le circuit via
      `clearSoftbanState` ci-dessous.
    */
    recordSoftbanFailure(cacheRoot, {
      reason: `${PREFERRED_HOST} a refusé pendant la passe faces`,
      name: SOFTBAN_LEDGER,
    });
  } else if (stats.throttled === 0 && remainingMs === 0) {
    clearSoftbanState(cacheRoot, SOFTBAN_LEDGER);
  }
  if (stats.throttled > 0) {
    rawLog.warn(
      `── ATTENTION : ${stats.throttled} tirages ont reçu une face de repli parce que la source préférée nous a bridés (403/429).`,
    );
    rawLog.warn(`   Hôtes ayant refusé : ${[...banned].join(", ") || "—"}`);
    rawLog.warn(
      "   Relancer --force plus tard : ces cartes sont en basse définition, pas absentes.",
    );
  }
  return stats;
}
