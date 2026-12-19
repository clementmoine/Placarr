/**
 * dbzcollection.fr — catalogue partagé par plusieurs collections Bandai.
 *
 * Depuis décembre 2026, le site est refait : `/2v2/cartes.php?idc=…&ids=…`
 * redirige vers `/catalogue/serie.php?id=<ids>` et les fiches AJAX
 * (`traitements_ajax/get_infos_detail_*.php`) renvoient vers l'accueil.
 * Les identifiants (`ids` de série, `cardId`, `packId`) et les chemins
 * d'images (`/cartes/<idc>/<ids>/h400_<id>_carte.jpg`, `h3000_` en HD) sont
 * restés les mêmes.
 *
 * Une page série porte toutes ses cartes et ses packagings dans le JSON
 * `<script id="apercu-donnees">` qui alimente les tuiles et la fiche de
 * chaque carte (numéro, nom, rareté, « Autres infos », images). Les fiches
 * `/carte/<id>` n'en disent pas plus ; les stats TCG (prix d'appel, pouvoir,
 * pouvoir caché…) des anciennes fiches AJAX ont disparu du site.
 *
 * URLs, decode, GET et lecture de la page sont communs. Ce qui change par
 * jeu, c'est la grammaire des numéros (JCC `D-1` vs Lamincards `S5`/`G7`) :
 * elle reste chez le provider.
 */
import { load } from "cheerio";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { sleep } from "@/lib/async";
import { decodeHtmlLine } from "@/lib/text/html";

export const DBZC_ORIGIN = "https://www.dbzcollection.fr";

/** Chemin du site (`/cartes/…`) ou chemin relatif des anciens caches 2v2. */
export function dbzcAbsoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const p = pathOrUrl.startsWith("/") ? pathOrUrl.slice(1) : pathOrUrl;
  return `${DBZC_ORIGIN}/${p}`;
}

/** Page série : `ids` des ledgers = `id` du nouveau catalogue. */
export function dbzcSerieUrl(ids: string): string {
  return `${DBZC_ORIGIN}/catalogue/serie.php?id=${ids.trim()}`;
}

/** Decode HTML entities from dbzcollection pages. */
export function decodeDbzcEntities(raw: string): string {
  return decodeHtmlLine(raw);
}

export type DbzcSiteCard = {
  cardId: string;
  /** Numéro tel qu'imprimé sur la tuile (`D-545`, `S5`, `12`). */
  printed: string;
  name: string | null;
  rarity: string | null;
  /** « Autres infos » de la fiche (canal : Booster, Starter X…). */
  otherInfo: string | null;
  thumbPath: string;
  facePath: string;
  hdFacePath: string;
  /** Fiche `/carte/<id>-<slug>`. */
  pagePath: string | null;
};

export type DbzcSitePack = {
  packId: string;
  label: string;
  otherInfo: string | null;
  thumbPath: string;
  facePath: string;
  hdFacePath: string;
};

export type DbzcSeriePage = {
  collection: string | null;
  serie: string | null;
  cards: DbzcSiteCard[];
  packs: DbzcSitePack[];
};

type RawEntry = Record<string, unknown>;

function text(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const out = decodeDbzcEntities(String(value))
    .replace(/\u00a0/g, " ")
    .trim();
  return out || null;
}

function entries(value: unknown): RawEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (v): v is RawEntry => Boolean(v) && typeof v === "object",
  );
}

/** Chemins h100 / h400 / h3000 ; l'un manquant se déduit de l'autre. */
function imagePaths(
  row: RawEntry,
): { thumbPath: string; facePath: string; hdFacePath: string } | null {
  const face = text(row.img);
  if (!face) return null;
  return {
    thumbPath: text(row.mini) ?? face.replace(/\/h400_/, "/h100_"),
    facePath: face,
    hdFacePath: text(row.hd) ?? face.replace(/\/h400_/, "/h3000_"),
  };
}

/**
 * Page série du nouveau catalogue → cartes et packagings, dans l'ordre du
 * site. Une page sans `#apercu-donnees` (ancien listing 2v2, accueil après
 * redirection) rend une liste vide : pas de carte devinée.
 */
export function parseDbzcSeriePage(html: string): DbzcSeriePage {
  const empty: DbzcSeriePage = {
    collection: null,
    serie: null,
    cards: [],
    packs: [],
  };
  const raw = load(html)("script#apercu-donnees").first().text();
  if (!raw.trim()) return empty;
  let data: RawEntry;
  try {
    data = JSON.parse(raw) as RawEntry;
  } catch {
    return empty;
  }

  const cards: DbzcSiteCard[] = [];
  const seenCards = new Set<string>();
  for (const row of entries(data.cartes)) {
    const cardId = text(row.id);
    const printed = text(row.numero);
    const images = imagePaths(row);
    if (!cardId || !printed || !images || seenCards.has(cardId)) continue;
    seenCards.add(cardId);
    cards.push({
      cardId,
      printed,
      name: text(row.nom),
      rarity: text(row.rarete),
      otherInfo: text(row.divers),
      ...images,
      pagePath: text(row.page),
    });
  }

  const packs: DbzcSitePack[] = [];
  const seenPacks = new Set<string>();
  for (const row of entries(data.packagings)) {
    const packId = text(row.id);
    const label = text(row.nom);
    const images = imagePaths(row);
    if (!packId || !label || !images || seenPacks.has(packId)) continue;
    seenPacks.add(packId);
    packs.push({ packId, label, otherInfo: text(row.divers), ...images });
  }

  return {
    collection: text(data.collection),
    serie: text(data.serie),
    cards,
    packs,
  };
}

/**
 * L'ancien site servait du HTML **latin-1** sans charset (`D\xe9tecteur`) ;
 * le nouveau sert de l'UTF-8 déclaré. Si le buffer est du UTF-8 valide sans
 * U+FFFD, on le garde ; sinon latin-1.
 */
export function decodeDbzcHtmlBytes(
  bytes: ArrayBuffer | ArrayBufferView | Buffer,
): string {
  const view =
    bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes)
      : Buffer.isBuffer(bytes)
        ? bytes
        : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const buf = Buffer.from(view);
  const asUtf8 = buf.toString("utf8");
  if (!asUtf8.includes("\uFFFD")) return asUtf8;
  return buf.toString("latin1");
}

export async function fetchDbzcText(
  url: string,
  opts: { minLength?: number } = {},
): Promise<string | null> {
  const minLength = opts.minLength ?? 100;
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: { "User-Agent": SAFARI_USER_AGENT, Accept: "text/html" },
      responseType: "arraybuffer",
      timeout: 40_000,
      validateStatus: (status: number) => status === 200,
    });
    const data = res.data as ArrayBuffer | ArrayBufferView | Buffer | string;
    if (typeof data === "string") {
      return data.length >= minLength ? data : null;
    }
    if (!data) return null;
    const html = decodeDbzcHtmlBytes(data);
    return html.length >= minLength ? html : null;
  } catch {
    return null;
  }
}

export async function downloadDbzcImage(
  url: string,
  referer: string,
): Promise<Buffer | null> {
  return downloadCardFaceBytes(url, {
    referer,
    minBytes: 400,
    timeoutMs: 40_000,
  });
}

export const DBZC_DEFAULT_DELAY_MS = 80;

/**
 * Page série, cache disque. Un cache sans données catalogue (ancien listing
 * 2v2) est relu sur le site. `null` = le site n'a rien renvoyé.
 */
export async function loadDbzcListingHtml(input: {
  listingUrl: string;
  dest: string;
  force?: boolean;
  delayMs?: number;
}): Promise<string | null> {
  if (!input.force && existsSync(input.dest)) {
    const cached = readFileSync(input.dest, "utf8");
    if (parseDbzcSeriePage(cached).cards.length) return cached;
  }
  const html = await fetchDbzcText(input.listingUrl, { minLength: 400 });
  if (!html) return null;
  mkdirSync(path.dirname(input.dest), { recursive: true });
  writeFileSync(input.dest, html, "utf8");
  const delay = input.delayMs ?? DBZC_DEFAULT_DELAY_MS;
  if (delay > 0) await sleep(delay);
  return html;
}
