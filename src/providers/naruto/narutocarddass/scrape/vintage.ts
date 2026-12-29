import { existsSync } from "node:fs";
import path from "node:path";
import { runWithConcurrency, sleep } from "@/lib/async";
import { writeJsonFile, readJsonFile } from "@/lib/fs/jsonFile";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { fetchCcgtraderCardImages } from "@/providers/shared/ccgtrader/cardImages";
import { CCGTRADER_API_ORIGIN } from "@/providers/shared/ccgtrader/site";
import {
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
  normalizeVintageNarutoName,
} from "../parse/vintage";
import { narutoCardsCaHintBelongsOnDisk } from "../parse/narutocardsCa";
import { upsertNarutoAppearances } from "../pipeline";
import { packRoot, rawLog } from "./common";
import { fileURLToPath } from "node:url";
import { relocateEnCcgFaces } from "../sources/relocateEnCcgFaces";
import { loadCollectorsCometLedger } from "./collectorsComet";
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
  const comet = loadCollectorsCometLedger(packDir);
  const bandai = bandaicgEnCardlistCards();
  const attested = new Map<string, Set<string>>();
  for (const row of [...goat, ...comet, ...bandai]) {
    const diskId = (narutoDiskCardId(row.number) ?? row.number).toLowerCase();
    const names = attested.get(diskId) ?? new Set();
    attested.set(diskId, names.add(normalizeVintageNarutoName(row.name)));
  }
  const out: VintageNarutoTitleHint[] = [];
  for (const row of loadNarutoCardsCaLedger(packDir)) {
    if (!narutoCardsCaHintBelongsOnDisk(row, attested)) continue;
    out.push({ number: row.number, setCode: row.setCode, name: row.name });
  }
  for (const row of [...goat, ...comet, ...bandai]) {
    out.push({ number: row.number, setCode: row.setCode, name: row.name });
  }
  return out;
}

/** Page de recherche ou bundle JS du site : texte, ou `null`. */
function fetchText(url: string, referer?: string): Promise<string | null> {
  return fetchHtmlPage(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT, Accept: "*/*" },
    ...(referer ? { referer } : {}),
    timeoutMs: 45_000,
    minLength: 201,
    flare: true,
  });
}

export function vintageNarutoBundleSrc(html: string): string | null {
  const hit = /src="(\/assets\/index-[^"]+\.js)"/.exec(html);
  return hit ? `https://vintagenaruto.com${hit[1]}` : null;
}

function vintageNarutoCcg_downloadBytes(url: string): Promise<Buffer | null> {
  return downloadCardFaceBytes(url, {
    referer: "https://vintagenaruto.com/",
    headers: { Origin: "https://vintagenaruto.com" },
    minBytes: vintageNarutoCcg_MIN_BYTES,
    requireImage: true,
    timeoutMs: 30000,
  });
}
function vintageNarutoCcg_writeLedger(
  dest: string,
  cards: VintageNarutoCcgCard[],
): void {
  writeJsonFile(dest, {
    source: "vintagenaruto.com + api2.ccgtrader.co.uk",
    generatedAt: new Date().toISOString(),
    ingest: "faces",
    printedNumbers: true,
    cards,
  });
}

/**
 * Un relevé d'avant le 2026-12-28 tenait ses numéros d'une liste qui ne suit
 * pas la carte, et ses images sont rangées sous ces numéros. Les relit, et
 * déplace chaque image vers la carte qu'elle montre.
 */
export function repairVintageNarutoNumbers(packDir?: string): void {
  const dest = vintageNarutoLedgerPath(packDir);
  if (!existsSync(dest)) return;
  const { printedNumbers, cards: before = [] } = readJsonFile<{
    printedNumbers?: boolean;
    cards?: VintageNarutoCcgCard[];
  }>(dest);
  if (printedNumbers || !before.length) return;
  const cards = assignVintageNarutoDiskIds(
    before,
    vintageNarutoTitleHints(packDir),
  );
  const shownUnder = new Map<string, VintageNarutoCcgCard[]>();
  before.forEach((card, i) => {
    if (!card.number || !card.faceUrl) return;
    const shown = shownUnder.get(card.number) ?? [];
    shownUnder.set(card.number, [...shown, cards[i]!]);
  });
  const root = packDir ?? packRoot();
  const relocated = relocateEnCcgFaces({
    cardsDir: path.join(root, "cards"),
    asideDir: path.join(root, NARUTO_STAGING_VINTAGE_NARUTO, "mis-de-cote"),
    source: "vintage",
    placeOf: (diskId) => {
      const shown = shownUnder.get(diskId);
      if (!shown) return undefined;
      const [card] = shown;
      return shown.length === 1 && card!.number
        ? { setCode: card!.setCode, diskId: card!.number }
        : null;
    },
    beforePlacing: () => vintageNarutoCcg_writeLedger(dest, cards),
  });
  rawLog.info(JSON.stringify({ vintageNarutoRelocated: relocated }));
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
      narutoCardAbsDir(
        cardsDir,
        card.number!,
        VINTAGE_NARUTO_CCG_LANG,
        card.setCode,
      ) ?? path.join(cardsDir, "ninja", card.number!, VINTAGE_NARUTO_CCG_LANG);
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
  repairVintageNarutoNumbers(packDir);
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
