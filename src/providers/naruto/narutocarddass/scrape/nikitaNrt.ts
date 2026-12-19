import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runWithConcurrency, sleep } from "@/lib/async";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import {
  extFromMagic,
  narutoCardAbsDir,
  existingNarutoArtForSource,
  saveNarutoFace,
} from "../disk";
import {
  NIKITA_NRT_ORIGIN,
  NIKITA_NRT_IMG_PATH,
  parseNikitaNrtImgList,
  NIKITA_NRT_LANG,
  nikitaNrtFaceUrl,
} from "../parse/nikitaNrt";
import { upsertNarutoAppearances } from "../pipeline";
import { rawLog, packRoot } from "./common";
import { fileURLToPath } from "node:url";

const thisFile = fileURLToPath(import.meta.url);

// ─── scrapeNikitaNrt ──────────────────────────────────────────────────────────
/**
 * Install nikita.jp JP Carddass scans into `cards/{family}/{ni0001}/ja/`.
 *
 * N/J/S/I are 忍/術/作/依 — never EN CCG `n/j`. Staging hinokunianJp only besides
 * the catalogue JPEGs.
 */

export const NARUTO_STAGING_NIKITA_NRT = path.join("staging", "nikita-nrt");
const nikitaNrt_DEFAULT_DELAY_MS = 120;
const nikitaNrt_DEFAULT_CONCURRENCY = 4;
const nikitaNrt_MIN_BYTES = 4000;

export type ScrapeNikitaNrtOptions = {
  force?: boolean;
  limit?: number;
  delayMs?: number;
  concurrency?: number;
  root?: string;
};

async function nikitaNrt_fetchHtml(url: string): Promise<string | null> {
  try {
    const res = await httpGet<string>(url, {
      headers: {
        "User-Agent": SAFARI_USER_AGENT,
        Accept: "*/*",
        "Accept-Language": "ja,en;q=0.8",
        Referer: `${NIKITA_NRT_ORIGIN}/explist/nrt/`,
      },
      responseType: "text",
      timeout: 30000,
      validateStatus: (status) => status === 200,
    });
    const html =
      typeof res.data === "string" ? res.data : String(res.data ?? "");
    if (html.length < 400) {
      rawLog.warn(
        `── JA nikita : listing trop courte (${html.length} o, http ${res.status})`,
      );
      return null;
    }
    return html;
  } catch (error) {
    const err = error as { message?: string; response?: { status?: number } };
    rawLog.warn(
      `── JA nikita : listing HTTP ${err.response?.status ?? "fail"} — ${err.message ?? error}`,
    );
    return null;
  }
}

async function nikitaNrt_downloadBytes(url: string): Promise<Buffer | null> {
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: {
        "User-Agent": SAFARI_USER_AGENT,
        Accept: "*/*",
        Referer: `${NIKITA_NRT_ORIGIN}${NIKITA_NRT_IMG_PATH}`,
      },
      responseType: "arraybuffer",
      timeout: 30000,
      validateStatus: (status) => status === 200,
    });
    const buf = Buffer.from(res.data as ArrayBuffer);
    if (extFromMagic(buf) === ".bin") return null;
    return buf.byteLength >= nikitaNrt_MIN_BYTES ? buf : null;
  } catch {
    return null;
  }
}

export async function scrapeNikitaNrtCards(
  opts: ScrapeNikitaNrtOptions = {},
): Promise<{
  listed: number;
  downloaded: number;
  skipped: number;
  failed: number;
}> {
  const root = packRoot(opts.root);
  const staging = path.join(root, NARUTO_STAGING_NIKITA_NRT);
  const cardsDir = path.join(root, "cards");
  mkdirSync(staging, { recursive: true });
  const force = opts.force === true;
  const delayMs = opts.delayMs ?? nikitaNrt_DEFAULT_DELAY_MS;
  const concurrency = opts.concurrency ?? nikitaNrt_DEFAULT_CONCURRENCY;

  rawLog.info("── JA nikita.jp Carddass → cards/{family}/{id}/ja/");
  const html = await nikitaNrt_fetchHtml(
    `${NIKITA_NRT_ORIGIN}${NIKITA_NRT_IMG_PATH}`,
  );
  if (!html) {
    rawLog.warn("── JA nikita : listing absente, on s'arrête là");
    return { listed: 0, downloaded: 0, skipped: 0, failed: 0 };
  }
  writeFileSync(path.join(staging, "listing-img.html"), html, "utf8");

  let cards = parseNikitaNrtImgList(html);
  if (opts.limit && opts.limit > 0) cards = cards.slice(0, opts.limit);
  writeJsonFile(path.join(staging, "cards.json"), {
    source: `${NIKITA_NRT_ORIGIN}${NIKITA_NRT_IMG_PATH}`,
    lang: NIKITA_NRT_LANG,
    capturedAt: new Date().toISOString(),
    ingest: "faces",
    cards,
  });
  rawLog.info(`── JA nikita listing : ${cards.length} faces`);

  let ok = 0;
  let skip = 0;
  let fail = 0;
  const appearances: { diskId: string; lang: string; appearanceSet: string }[] =
    [];

  await runWithConcurrency(cards, concurrency, async (card) => {
    const cardDir =
      narutoCardAbsDir(cardsDir, card.number, NIKITA_NRT_LANG) ??
      path.join(cardsDir, "ninja", card.number, NIKITA_NRT_LANG);
    if (!force && existingNarutoArtForSource(cardDir, "nikita")) {
      skip += 1;
      if (card.setCode) {
        appearances.push({
          diskId: card.number,
          lang: NIKITA_NRT_LANG,
          appearanceSet: card.setCode,
        });
      }
      return;
    }
    if (delayMs > 0) await sleep(delayMs);
    const buf = await nikitaNrt_downloadBytes(nikitaNrtFaceUrl(card.imagePath));
    if (!buf) {
      fail += 1;
      rawLog.info(`JA nikita ${card.number} FAIL`);
      return;
    }
    const saved = await saveNarutoFace({
      cardDir,
      buf,
      source: "nikita",
      lang: NIKITA_NRT_LANG,
      force,
    });
    if (card.setCode) {
      appearances.push({
        diskId: card.number,
        lang: NIKITA_NRT_LANG,
        appearanceSet: card.setCode,
      });
    }
    if (saved === "skip") skip += 1;
    else ok += 1;
  });

  if (appearances.length) upsertNarutoAppearances(root, appearances);
  rawLog.info(
    JSON.stringify({
      nikitaNrt: true,
      listed: cards.length,
      downloaded: ok,
      skipped: skip,
      failed: fail,
    }),
  );
  return { listed: cards.length, downloaded: ok, skipped: skip, failed: fail };
}
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
  scrapeNikitaNrtCards().catch((error) => {
    rawLog.error(error);
    process.exit(1);
  });
}
