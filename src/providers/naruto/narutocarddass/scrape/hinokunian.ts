import { mkdirSync } from "node:fs";
import path from "node:path";
import { sleep } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { dataRoot } from "@/lib/runtimeData";
import { narutoDiskCardId } from "../identity";
import { NARUTO_PACK_ID } from "../packs";
import {
  type HinokunianCard,
  decodeHinokunianHtml,
  hinokunianPageUrl,
  parseHinokunianPage,
} from "../parse/hinokunian";
import { rawLog } from "./common";
import { readNarutoCarddassSyncedSource } from "../syncedSources";

const hinokunianJp = readNarutoCarddassSyncedSource("hinokunian-jp.json");

// ─── scrapeHinokunian ──────────────────────────────────────────────────────────
/**
 * Moisson du relevé 火の国庵 → `data/naruto/carddass/facts-hinokunian.json`.
 *
 * 53 pages, une par sortie japonaise : les 15 volumes, les starters nommés, les
 * feuilles jumbo, COIN＋, plus les 4 vagues Data Carddass. Chacune donne
 * référence, nom japonais et rareté.
 *
 * Fichier à part de `cards-index.json`, comme `facts-ja.json` : c'est un relevé
 * d'une source, pas le catalogue. Le versement dans les titres se décide après,
 * avec la corroboration des autres relevés.
 *
 * Le site est un site perso servi en SHIFT_JIS ; la cadence reste basse.
 * Lancé par l'Extract Carddass (étape japonaise). Une page sans réponse
 * garde le relevé précédent entier : un relevé partiel ferait disparaître
 * des sorties du catalogue Data Carddass et des noms japonais.
 */

export const HINOKUNIAN_FACTS_FILE = "facts-hinokunian.json";
const hinokunian_DEFAULT_DELAY_MS = 900;

export type HinokunianRelease = {
  path: string;
  label: string;
  cards: HinokunianCard[];
};

export type HinokunianFactsFile = {
  version: 1;
  source: string;
  lang: "ja";
  capturedAt: string;
  releaseCount: number;
  cardCount: number;
  releases: HinokunianRelease[];
};
/**
 * `root` est la **racine du pack** (`data/naruto/carddass`), comme partout
 * ailleurs dans ce module — `writeCarteSemaineReport` prend la même. Passer la
 * racine des données doublait le chemin en silence : la moisson restait
 * introuvable et le versement des noms ne nommait rien, sans une erreur.
 */

export function hinokunianFactsPath(root?: string): string {
  const pack = root ?? path.join(dataRoot(), NARUTO_PACK_ID);
  return path.join(pack, HINOKUNIAN_FACTS_FILE);
}

export function loadHinokunianFacts(root?: string): HinokunianFactsFile | null {
  try {
    const raw = readJsonFile<HinokunianFactsFile>(hinokunianFactsPath(root));
    return raw?.version === 1 && raw.releases ? raw : null;
  } catch {
    return null;
  }
}
/** Les pages déclarées au hinokunianJp. */

export function hinokunianPages(): { path: string; label: string }[] {
  return (hinokunianJp.pages ?? []) as { path: string; label: string }[];
}
/**
 * Les noms japonais du relevé, prêts à être versés : un identifiant de disque
 * et un nom, sans doublon.
 *
 * Une référence peut revenir dans plusieurs sorties — une réimpression garde
 * son numéro. Le premier nom rencontré gagne : ils concordent, et prendre le
 * dernier ferait dépendre le résultat de l'ordre des pages.
 *
 * Les cartes de borne (`DN`, `DT`) ne passent plus `narutoDiskCardId` :
 * Data Carddass a son provider (`narutodatacarddass`).
 */

export function hinokunianJaNames(
  root?: string,
): { diskHint: string; name: string }[] {
  const facts = loadHinokunianFacts(root);
  if (!facts) return [];
  const out: { diskHint: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const release of facts.releases) {
    for (const card of release.cards) {
      if (!card.name) continue;
      const disk = narutoDiskCardId(card.printed);
      if (!disk || seen.has(disk)) continue;
      seen.add(disk);
      out.push({ diskHint: disk, name: card.name });
    }
  }
  return out;
}

async function fetchHinokunianPage(url: string): Promise<string | null> {
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: {
        "User-Agent": SAFARI_USER_AGENT,
        Accept: "text/html,*/*",
        "Accept-Language": "ja,en;q=0.8",
        Referer: "https://hinokunian.konohashigure.com/cardseal.html",
      },
      responseType: "arraybuffer",
      timeout: 25000,
      validateStatus: (status) => status === 200,
    });
    return res.data
      ? decodeHinokunianHtml(new Uint8Array(res.data as ArrayBuffer))
      : null;
  } catch {
    return null;
  }
}

export async function scrapeHinokunian(
  opts: {
    root?: string;
    delayMs?: number;
    limit?: number;
    /** Lecture d'une page (tests) ; par défaut, le site en SHIFT_JIS. */
    fetchPage?: (url: string) => Promise<string | null>;
  } = {},
): Promise<{
  releases: number;
  cards: number;
  failed: number;
  written: boolean;
  file: string;
}> {
  const delayMs = opts.delayMs ?? hinokunian_DEFAULT_DELAY_MS;
  const fetchPage = opts.fetchPage ?? fetchHinokunianPage;
  let pages = hinokunianPages();
  if (opts.limit && opts.limit > 0) pages = pages.slice(0, opts.limit);

  rawLog.info(`── 火の国庵 : ${pages.length} page(s) à lire`);
  const releases: HinokunianRelease[] = [];
  let failed = 0;
  for (const [index, page] of pages.entries()) {
    if (index > 0 && delayMs > 0) await sleep(delayMs);
    const html = await fetchPage(hinokunianPageUrl(page.path));
    if (!html) {
      failed += 1;
      rawLog.warn(`   ${page.label} : pas de réponse`);
      continue;
    }
    const cards = parseHinokunianPage(html);
    releases.push({ path: page.path, label: page.label, cards });
    rawLog.info(
      `   ${String(index + 1).padStart(2)}/${pages.length} ${page.label} → ${cards.length} cartes`,
    );
  }

  const cardCount = releases.reduce((sum, r) => sum + r.cards.length, 0);
  const dest = hinokunianFactsPath(opts.root);
  const written = failed === 0 && releases.length > 0;
  if (written) {
    const file: HinokunianFactsFile = {
      version: 1,
      source: "https://hinokunian.konohashigure.com/",
      lang: "ja",
      capturedAt: new Date().toISOString(),
      releaseCount: releases.length,
      cardCount,
      releases,
    };
    mkdirSync(path.dirname(dest), { recursive: true });
    writeJsonFile(dest, file);
  } else {
    rawLog.warn(
      `── 火の国庵 : ${failed} page(s) sans réponse, relevé précédent gardé`,
    );
  }
  rawLog.info(
    JSON.stringify({
      hinokunian: true,
      releases: releases.length,
      cards: cardCount,
      failed,
      written,
    }),
  );
  return {
    releases: releases.length,
    cards: cardCount,
    failed,
    written,
    file: dest,
  };
}
