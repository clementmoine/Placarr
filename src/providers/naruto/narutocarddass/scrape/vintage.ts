import { existsSync } from "node:fs";
import path from "node:path";
import { runWithConcurrency, sleep } from "@/lib/async";
import { writeJsonFile, readJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { fetchCcgtraderCardImages } from "@/providers/shared/ccgtrader/cardImages";
import { CCGTRADER_API_ORIGIN } from "@/providers/shared/ccgtrader/site";
import {
  extFromMagic,
  narutoCardAbsDir,
  existingNarutoArtForSource,
  saveNarutoFace,
} from "../disk";
import { narutoDiskCardId } from "../identity";
import { bandaicgEnCardlistCards } from "../parse/bandai";
import {
  type VintageNarutoTitleHint,
  type VintageNarutoCcgCard,
  VINTAGE_NARUTO_CCG_LANG,
  VINTAGE_NARUTO_CCGTRADER_GAME,
  withCcgtraderFaces,
  VINTAGE_NARUTO_BROWSE_URL,
  parseVintageNarutoCcgBundle,
  assignVintageNarutoDiskIds,
} from "../parse/vintage";
import { narutoCardsCaHintBelongsOnDisk } from "../parse/narutocardsCa";
import { upsertNarutoAppearances } from "../pipeline";
import { packRoot, rawLog } from "./common";
import { fileURLToPath } from "node:url";
import { loadGoatEnCcgLedger } from "./goat";
import { loadNarutoCardsCaLedger } from "./narutocardsCa";

const thisFile = fileURLToPath(import.meta.url);

// ─── scrapeVintageNarutoCcg ──────────────────────────────────────────────────────────
/**
 * Install Vintage Naruto / CCG Trader 750×1050 EN faces into
 * `cards/{family}/{n0001}/en/` as `art.vintage.*`. Keep Goat (and every
 * other dump) beside them — skip only if this source is already on disk.
 */

export const NARUTO_STAGING_VINTAGE_NARUTO = path.join(
  "staging",
  "vintage-naruto-ccg",
);
const vintageNarutoCcg_DEFAULT_DELAY_MS = 80;
const vintageNarutoCcg_DEFAULT_CONCURRENCY = 6;
const vintageNarutoCcg_MIN_BYTES = 8000;

export type ScrapeVintageNarutoOptions = {
  force?: boolean;
  limit?: number;
  delayMs?: number;
  concurrency?: number;
  root?: string;
  bundleJs?: string;
};

export function vintageNarutoLedgerPath(packDir?: string): string {
  return path.join(
    packDir ?? packRoot(),
    NARUTO_STAGING_VINTAGE_NARUTO,
    "cards.json",
  );
}

export function vintageNarutoTitleHints(
  packDir?: string,
): VintageNarutoTitleHint[] {
  const goat = loadGoatEnCcgLedger(packDir);
  const bandai = bandaicgEnCardlistCards();
  const attested = new Set<string>();
  for (const row of [...goat, ...bandai]) {
    attested.add((narutoDiskCardId(row.number) ?? row.number).toLowerCase());
  }
  const out: VintageNarutoTitleHint[] = [];
  for (const row of loadNarutoCardsCaLedger(packDir)) {
    if (!narutoCardsCaHintBelongsOnDisk(row, attested)) continue;
    out.push({ number: row.number, setCode: row.setCode, name: row.name });
  }
  for (const row of goat) {
    out.push({ number: row.number, setCode: row.setCode, name: row.name });
  }
  for (const row of bandai) {
    out.push({ number: row.number, setCode: row.setCode, name: row.name });
  }
  return out;
}

async function fetchText(
  url: string,
  referer?: string,
): Promise<string | null> {
  try {
    const res = await httpGet<string>(url, {
      headers: {
        "User-Agent": SAFARI_USER_AGENT,
        Accept: "*/*",
        ...(referer ? { Referer: referer } : {}),
      },
      responseType: "text",
      timeout: 45000,
      validateStatus: (status) => status === 200,
    });
    const html =
      typeof res.data === "string" ? res.data : String(res.data ?? "");
    return html.length > 200 ? html : null;
  } catch {
    return null;
  }
}

export function vintageNarutoBundleSrc(html: string): string | null {
  const hit = /src="(\/assets\/index-[^"]+\.js)"/.exec(html);
  return hit ? `https://vintagenaruto.com${hit[1]}` : null;
}

async function vintageNarutoCcg_downloadBytes(
  url: string,
): Promise<Buffer | null> {
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: {
        "User-Agent": SAFARI_USER_AGENT,
        Referer: "https://vintagenaruto.com/",
        Origin: "https://vintagenaruto.com",
      },
      responseType: "arraybuffer",
      timeout: 30000,
      validateStatus: (status) => status === 200,
    });
    const buf = Buffer.from(res.data as ArrayBuffer);
    if (extFromMagic(buf) === ".bin") return null;
    return buf.byteLength >= vintageNarutoCcg_MIN_BYTES ? buf : null;
  } catch {
    return null;
  }
}
function vintageNarutoCcg_writeLedger(
  dest: string,
  cards: VintageNarutoCcgCard[],
): void {
  writeJsonFile(dest, {
    source: "vintagenaruto.com + api2.ccgtrader.co.uk",
    generatedAt: new Date().toISOString(),
    ingest: "faces",
    cards,
  });
}

async function installFaces(
  cards: readonly VintageNarutoCcgCard[],
  opts: ScrapeVintageNarutoOptions,
): Promise<{
  downloaded: number;
  skipped: number;
  failed: number;
  unmapped: number;
}> {
  const root = packRoot(opts.root);
  const cardsDir = path.join(root, "cards");
  const force = opts.force === true;
  const delayMs = opts.delayMs ?? vintageNarutoCcg_DEFAULT_DELAY_MS;
  const concurrency = opts.concurrency ?? vintageNarutoCcg_DEFAULT_CONCURRENCY;
  const mapped = cards.filter((c) => c.number && c.faceUrl);
  const work =
    opts.limit && opts.limit > 0 ? mapped.slice(0, opts.limit) : mapped;

  let downloaded = 0;
  let skipped = 0;
  let failed = 0;
  const appearances: { diskId: string; lang: string; appearanceSet: string }[] =
    [];

  await runWithConcurrency(work, concurrency, async (card) => {
    const cardDir =
      narutoCardAbsDir(cardsDir, card.number!, VINTAGE_NARUTO_CCG_LANG) ??
      path.join(cardsDir, "ninja", card.number!, VINTAGE_NARUTO_CCG_LANG);
    if (!force && existingNarutoArtForSource(cardDir, "vintage")) {
      skipped += 1;
      appearances.push({
        diskId: card.number!,
        lang: VINTAGE_NARUTO_CCG_LANG,
        appearanceSet: card.setCode,
      });
      return;
    }
    if (delayMs > 0) await sleep(delayMs);
    const buf = await vintageNarutoCcg_downloadBytes(card.faceUrl!);
    if (!buf) {
      failed += 1;
      return;
    }
    const saved = await saveNarutoFace({
      cardDir,
      buf,
      source: "vintage",
      lang: VINTAGE_NARUTO_CCG_LANG,
      force,
    });
    appearances.push({
      diskId: card.number!,
      lang: VINTAGE_NARUTO_CCG_LANG,
      appearanceSet: card.setCode,
    });
    if (saved === "skip") skipped += 1;
    else downloaded += 1;
  });

  if (appearances.length) upsertNarutoAppearances(root, appearances);
  return {
    downloaded,
    skipped,
    failed,
    unmapped: cards.length - mapped.length,
  };
}
/**
 * Faces api2 des cartes (par ancien id CCG Trader). Sans réponse de l'API,
 * les cartes restent sans face : rien n'est téléchargé, rien n'est inventé.
 */

async function withLiveCcgtraderFaces(
  cards: readonly VintageNarutoCcgCard[],
): Promise<VintageNarutoCcgCard[]> {
  try {
    const images = await fetchCcgtraderCardImages({
      gameSlug: VINTAGE_NARUTO_CCGTRADER_GAME,
    });
    const faced = withCcgtraderFaces(cards, images);
    rawLog.info(
      `── vintage EN faces : ${faced.filter((c) => c.faceUrl).length} / ${faced.length} reliées à une image CCG Trader`,
    );
    return faced;
  } catch (error) {
    rawLog.warn(
      `── vintage EN faces : images CCG Trader indisponibles (${error instanceof Error ? error.message : error})`,
    );
    return withCcgtraderFaces(cards, new Map());
  }
}
const hasLiveFace = (card: VintageNarutoCcgCard) =>
  !card.faceUrl || card.faceUrl.startsWith(`${CCGTRADER_API_ORIGIN}/`);

export async function scrapeVintageNarutoCcgFaces(
  opts: ScrapeVintageNarutoOptions = {},
): Promise<{ written: number; downloaded: number }> {
  const packDir = opts.root ? packRoot(opts.root) : undefined;
  const dest = vintageNarutoLedgerPath(packDir);
  let js = opts.bundleJs ?? null;
  if (!js && existsSync(dest) && opts.force !== true) {
    try {
      const raw = readJsonFile<{
        cards?: VintageNarutoCcgCard[];
      }>(dest);
      if (Array.isArray(raw.cards) && raw.cards.length > 100) {
        let cards = raw.cards;
        // Registre d'avant la migration api2 : faces sur l'hôte mort.
        if (!cards.every(hasLiveFace)) {
          cards = await withLiveCcgtraderFaces(cards);
          vintageNarutoCcg_writeLedger(dest, cards);
        }
        const faces = await installFaces(cards, opts);
        rawLog.info(JSON.stringify({ vintageNarutoFaces: true, ...faces }));
        return { written: cards.length, downloaded: faces.downloaded };
      }
    } catch {
      /* scrape fresh */
    }
  }
  if (!js) {
    const html = await fetchText(VINTAGE_NARUTO_BROWSE_URL);
    const src = html ? vintageNarutoBundleSrc(html) : null;
    js = src ? await fetchText(src, VINTAGE_NARUTO_BROWSE_URL) : null;
  }
  if (!js) {
    throw new Error("Vintage Naruto bundle introuvable");
  }
  const parsed = parseVintageNarutoCcgBundle(js);
  const cards = await withLiveCcgtraderFaces(
    assignVintageNarutoDiskIds(parsed, vintageNarutoTitleHints(packDir)),
  );
  vintageNarutoCcg_writeLedger(dest, cards);
  rawLog.info(
    `── vintage EN faces : ${cards.length} listées, ${cards.filter((c) => c.number).length} mappées`,
  );
  const faces = await installFaces(cards, opts);
  rawLog.info(JSON.stringify({ vintageNarutoFaces: true, ...faces }));
  return { written: cards.length, downloaded: faces.downloaded };
}
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
  scrapeVintageNarutoCcgFaces().catch((error) => {
    rawLog.error(error);
    process.exit(1);
  });
}
