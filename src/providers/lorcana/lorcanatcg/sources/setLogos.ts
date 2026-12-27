/**
 * Official Lorcana set wordmarks from `api.lorcana.ravensburger.com`.
 *
 * `GET /v3/catalog/fr` → `card_sets[].thumbnail_image_url`. Those "thumbs"
 * are the chapter / Quest / Gateway logos (512×288), not card art.
 * Le payload `cards` (titres / faces Companion) est ingéré à part :
 * `scrape/officialCatalogFill.ts`.
 *
 * Bytes land under `data/lorcana/products/sets/{id}/logo.png` and are served
 * as `/assets/lorcana/products/sets/{id}/logo.png`. Join at ingest is unique
 * or empty — never a coin-flip between two chapters.
 *
 * Index durable: ``catalog.sqlite`` ``pack_documents`` key ``lorcana-set-logos``
 * (staging JSON is legacy fallback, purged on write).
 */
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

import { assetsPackFileUrl, packSealedProductsDir } from "@/lib/packPaths";
import { foilPackDataDir } from "@/lib/runtimeData";
import { httpGet } from "@/lib/http/httpClient";
import { retry } from "@/lib/http/retry";
import {
  readPackDocument,
  writePackDocument,
} from "@/providers/shared/sealedProducts/productsSqlite";
import { foldDiacritics } from "@/lib/text/fold";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const LORCANA_SET_LOGO_CACHE_VERSION = 3;
export const LORCANA_SET_LOGOS_DOC_KEY = "lorcana-set-logos";
const SQLITE_MEMORY_FILE = ":sqlite:";
const LORCANA_PACK = "lorcana";
/** Catalogue FR — thumbs + titres officiels. */
export const LORCANA_CATALOG_URL =
  "https://api.lorcana.ravensburger.com/v3/catalog/fr";
/** Catalogue EN — mêmes ids, titres anglais (ex. First Chapter vs Premier Chapitre). */
export const LORCANA_CATALOG_URL_EN =
  "https://api.lorcana.ravensburger.com/v3/catalog/en";
const UA = "Placarr-lorcana-web/1.0";
const SET_ID_RE = /^(set|quest|gateway)\d+$/i;

export type LorcanaSetLogoRow = {
  id: string;
  /** Titre principal (FR quand le dump vient des deux catalogues). */
  name: string | null;
  /**
   * Autres titres officiels du même id (EN, …). Sans ça, un Trove EN
   * « The First Chapter » ne rejoignait pas `set1` (« Premier Chapitre »).
   */
  aliases: string[];
  sourceUrl: string;
  /** Local `/assets/lorcana/products/sets/{id}/logo.png` once dumped. */
  logo: string | null;
};

export type LorcanaSetLogoIndex = {
  version: typeof LORCANA_SET_LOGO_CACHE_VERSION;
  language: "fr";
  source: typeof LORCANA_CATALOG_URL;
  fetchedAt: string;
  sets: LorcanaSetLogoRow[];
};

let memory: { file: string; index: LorcanaSetLogoIndex } | null = null;

/** Legacy staging path — read for one-shot migrate, never the SSOT. */
export function lorcanaSetLogoCachePath(root?: string): string {
  return path.join(
    resolveDataBase(root),
    "lorcana",
    "staging",
    "set-logos.json",
  );
}

export function lorcanaSetLogosDir(root?: string): string {
  if (root) {
    return path.join(resolveDataBase(root), "lorcana", "products", "sets");
  }
  return path.join(packSealedProductsDir("lorcana"), "sets");
}

export function __resetLorcanaSetLogoIndexForTests(): void {
  memory = null;
}

function __seedLorcanaSetLogoIndexForTests(index: LorcanaSetLogoIndex): void {
  memory = { file: ":test:", index };
}

function resolveDataBase(root?: string): string {
  if (root) return path.join(path.resolve(root), "data");
  return path.dirname(foilPackDataDir("lorcana"));
}

function purgeLegacyStagingFile(root?: string): void {
  const file = lorcanaSetLogoCachePath(root);
  if (!existsSync(file)) return;
  try {
    unlinkSync(file);
  } catch {
    /* keep */
  }
}

function isValidIndex(raw: unknown): raw is LorcanaSetLogoIndex {
  if (!raw || typeof raw !== "object") return false;
  const row = raw as LorcanaSetLogoIndex;
  return (
    row.version === LORCANA_SET_LOGO_CACHE_VERSION && Array.isArray(row.sets)
  );
}

function readIndexFile(file: string): LorcanaSetLogoIndex | null {
  if (!existsSync(file)) return null;
  try {
    const parsed: unknown = readJsonFile(file);
    return isValidIndex(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readIndexFromSqlite(dbPath?: string): LorcanaSetLogoIndex | null {
  const raw = readPackDocument<unknown>(
    LORCANA_PACK,
    LORCANA_SET_LOGOS_DOC_KEY,
    {
      dbPath,
    },
  );
  return isValidIndex(raw) ? raw : null;
}

/** Persist to catalog.sqlite (or explicit test file via ``file`` / ``dest``). */
export function persistLorcanaSetLogoIndex(
  index: LorcanaSetLogoIndex,
  fileOrOpts?: string | { dest?: string; dbPath?: string; root?: string },
): void {
  if (typeof fileOrOpts === "string") {
    writeIndexFile(fileOrOpts, index);
    return;
  }
  if (fileOrOpts?.dest) {
    writeIndexFile(fileOrOpts.dest, index);
    return;
  }
  writePackDocument(LORCANA_PACK, LORCANA_SET_LOGOS_DOC_KEY, index, {
    dbPath: fileOrOpts?.dbPath,
  });
  purgeLegacyStagingFile(fileOrOpts?.root);
  memory = { file: SQLITE_MEMORY_FILE, index };
}

/**
 * Load logo index — sqlite first, then one-shot migrate from staging JSON.
 * Pass ``file`` only in tests (file-backed cache).
 */
export function loadLorcanaSetLogoIndex(
  file?: string,
): LorcanaSetLogoIndex | null {
  if (memory && memory.file === ":test:") {
    return memory.index;
  }
  if (file) {
    if (memory && memory.file === file) return memory.index;
    const index = readIndexFile(file);
    if (index) memory = { file, index };
    else memory = null;
    return index;
  }
  if (memory && memory.file === SQLITE_MEMORY_FILE) {
    return memory.index;
  }
  const fromDb = readIndexFromSqlite();
  if (fromDb) {
    memory = { file: SQLITE_MEMORY_FILE, index: fromDb };
    return fromDb;
  }
  const staging = readIndexFile(lorcanaSetLogoCachePath());
  if (staging) {
    /*
      Migrate staging → sqlite when possible. A malformed catalog.sqlite must
      not abort sealed-product loads (checklist buy advice returned []).
    */
    try {
      persistLorcanaSetLogoIndex(staging);
    } catch {
      memory = { file: SQLITE_MEMORY_FILE, index: staging };
    }
    return staging;
  }
  memory = null;
  return null;
}

function extFromUrl(url: string): string {
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    if (ext === ".jpeg") return ".jpg";
    if (ext === ".png" || ext === ".jpg" || ext === ".webp") return ext;
  } catch {
    /* ignore */
  }
  return ".png";
}

export function lorcanaSetLogoAssetUrl(id: string, ext = ".png"): string {
  return assetsPackFileUrl(
    "lorcana",
    "products",
    "sets",
    id,
    `logo${ext.startsWith(".") ? ext : `.${ext}`}`,
  );
}

/**
 * Fold to alphanumeric words — same idea as LorcanaJSON search text, kept
 * local so this module does not import the JSON catalogue.
 */
export function normalizeLorcanaSetText(value: string): string {
  return foldDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** `set12` / `quest1` / `gateway1` ids plus the forms shops actually print. */
export function lorcanaSetLogoCodes(
  row: Pick<LorcanaSetLogoRow, "id">,
): string[] {
  const id = row.id.trim().toLowerCase();
  const codes = new Set<string>([id]);
  const numbered = /^(set|quest|gateway)(\d+)$/.exec(id);
  if (numbered) {
    const kind = numbered[1]!;
    const n = numbered[2]!;
    // Bare `1` is the First Chapter — never a Quest / Gateway id.
    if (kind === "set") codes.add(n);
    if (kind === "quest") codes.add(`q${n}`);
  }
  return [...codes];
}

/**
 * Chapter / quest / gateway ids attested in a slug or title.
 * Bare numbers stay out — lorcards `241-204` is a collector ref, not set 241.
 */
export function lorcanaSetIdsInText(
  value: string | null | undefined,
): string[] {
  const text = normalizeLorcanaSetText(value ?? "");
  if (!text) return [];
  const ids = new Set<string>();
  for (const match of text.matchAll(/\bset\s*(\d+)\b/g)) {
    ids.add(`set${match[1]}`);
  }
  for (const match of text.matchAll(/\b(?:quest|quete)\s*(\d+)\b/g)) {
    ids.add(`quest${match[1]}`);
  }
  for (const match of text.matchAll(/\bgateway\s*(\d+)\b/g)) {
    ids.add(`gateway${match[1]}`);
  }
  for (const match of text.matchAll(/\bchapitre\s*(\d+)\b/g)) {
    ids.add(`set${match[1]}`);
  }
  for (const match of text.matchAll(/\bqu(\d+)\b/g)) {
    ids.add(`quest${match[1]}`);
  }
  for (const match of text.matchAll(/\bq\s*(\d+)\b/g)) {
    ids.add(`quest${match[1]}`);
  }
  return [...ids];
}

export function parseLorcanaSetLogosFromCatalog(
  raw: unknown,
): Omit<LorcanaSetLogoRow, "logo" | "aliases">[] {
  if (!raw || typeof raw !== "object") return [];
  const list = (raw as { card_sets?: unknown }).card_sets;
  if (!Array.isArray(list)) return [];
  const byId = new Map<string, Omit<LorcanaSetLogoRow, "logo" | "aliases">>();
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id.trim().toLowerCase() : "";
    const name =
      typeof row.name === "string" && row.name.trim() ? row.name.trim() : null;
    const sourceUrl =
      typeof row.thumbnail_image_url === "string"
        ? row.thumbnail_image_url.trim()
        : "";
    if (!SET_ID_RE.test(id) || !/^https:\/\//i.test(sourceUrl)) continue;
    if (!byId.has(id)) byId.set(id, { id, name, sourceUrl });
  }
  return [...byId.values()].sort((a, b) =>
    a.id.localeCompare(b.id, undefined, { numeric: true }),
  );
}

/**
 * Fusionne FR (thumbs + titre) et EN (titres anglais) sur le même id.
 * Le thumb reste celui du catalogue principal (FR).
 */
export function mergeLorcanaSetLogoCatalogs(
  primary: readonly Omit<LorcanaSetLogoRow, "logo" | "aliases">[],
  extraNames: readonly Omit<LorcanaSetLogoRow, "logo" | "aliases">[],
): Omit<LorcanaSetLogoRow, "logo">[] {
  const aliasesById = new Map<string, string[]>();
  for (const row of extraNames) {
    const name = row.name?.trim();
    if (!name) continue;
    const list = aliasesById.get(row.id) ?? [];
    if (!list.includes(name)) list.push(name);
    aliasesById.set(row.id, list);
  }
  return primary.map((row) => {
    const aliases = (aliasesById.get(row.id) ?? []).filter(
      (alias) =>
        normalizeLorcanaSetText(alias) !==
        normalizeLorcanaSetText(row.name ?? ""),
    );
    return { ...row, aliases };
  });
}

function lorcanaSetNameVariants(name: string): string[] {
  const n = normalizeLorcanaSetText(name);
  if (n.length < 4) return [];
  const stripped = n.replace(/^(l|le|la|les|the|un|une)\s+/, "");
  return stripped !== n && stripped.length >= 4 ? [n, stripped] : [n];
}

/** Titre FR + alias EN (et tout autre nom officiel stocké). */
function lorcanaSetRowLabels(
  row: Pick<LorcanaSetLogoRow, "name" | "aliases">,
): string[] {
  const out: string[] = [];
  if (row.name?.trim()) out.push(row.name.trim());
  for (const alias of row.aliases ?? []) {
    const t = alias.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

function uniqueSetNameTokens(index: LorcanaSetLogoIndex): Map<string, string> {
  /*
    « lorcana » / « disney » n'apparaissent que sur Cosmic Quest (set16) dans le
    catalogue API — un Coffret 2 joueurs générique se prenait donc ce logo.
  */
  const franchise = new Set([
    "lorcana",
    "disney",
    "ravensburger",
    "trading",
    "illumineurs",
    "illumineer",
    "card",
    "cards",
    "game",
  ]);
  const owners = new Map<string, Set<string>>();
  for (const row of index.sets) {
    for (const label of lorcanaSetRowLabels(row)) {
      for (const token of normalizeLorcanaSetText(label).split(" ")) {
        if (token.length < 6 || franchise.has(token)) continue;
        const ids = owners.get(token) ?? new Set<string>();
        ids.add(row.id);
        owners.set(token, ids);
      }
    }
  }
  const unique = new Map<string, string>();
  for (const [token, ids] of owners) {
    if (ids.size === 1) unique.set(token, [...ids][0]!);
  }
  return unique;
}

/**
 * Unique match on official id, chapter number, quest `qN` / `QU2`, slug
 * `set-12`, a unique full set name (article optional), or a unique 6+ letter
 * word from the catalog name (`floodborn` on a ROTF booster). Several hits
 * or none → null.
 */
/**
 * L'extension du relevé de logos que ce produit désigne.
 *
 * La résolution était enfouie dans `lorcanaLogoUrlForSet`, qui n'en rendait que
 * l'URL du logo. Or elle établit une correspondance plus précieuse que l'image :
 * le code de la boutique (`ROTF`) vers l'extension du catalogue (`set2`). Sans
 * elle, un conseil d'achat ne peut rattacher aucun produit à un set — les
 * produits Lorcana portent des codes lettres, le catalogue des numéros, et les
 * deux ne se joignent pas.
 *
 * Rend `null` dès qu'il y a **plus d'une** correspondance : rattacher un
 * booster au mauvais set serait pire que de ne pas le rattacher.
 */
export function lorcanaSetRowForProduct(input: {
  setCode?: string | null;
  slug?: string | null;
  name?: string | null;
  index?: LorcanaSetLogoIndex | null;
}): LorcanaSetLogoRow | null {
  const index = input.index;
  if (!index?.sets.length) return null;

  const setCode = input.setCode?.trim().toLowerCase();
  if (setCode) {
    const codeNeedles = new Set<string>([setCode]);
    if (/^\d+$/.test(setCode)) codeNeedles.add(`set${setCode}`);
    const codeHits = index.sets.filter((row) =>
      lorcanaSetLogoCodes(row).some((code) => codeNeedles.has(code)),
    );
    /*
      Un `setCode` boutique unique fait foi. Sinon un titre mal collé
      (« Set 13 » sur un pack Hyperia `SET14`) annulait le logo à tort.
    */
    if (codeHits.length === 1) return codeHits[0]!;
    if (codeHits.length > 1) return null;
  }

  const needles = new Set<string>();
  for (const id of lorcanaSetIdsInText(
    [input.setCode, input.slug, input.name].filter(Boolean).join(" "),
  )) {
    needles.add(id);
  }

  const idHits = index.sets.filter((row) =>
    lorcanaSetLogoCodes(row).some((code) => needles.has(code)),
  );
  if (idHits.length === 1) return idHits[0]!;
  if (idHits.length > 1) return null;

  const hay = normalizeLorcanaSetText(
    [input.slug, input.name].filter(Boolean).join(" "),
  );
  if (!hay) return null;
  const nameHits = index.sets.filter((row) =>
    lorcanaSetRowLabels(row).some((label) =>
      lorcanaSetNameVariants(label).some(
        (variant) => variant.length >= 4 && hay.includes(variant),
      ),
    ),
  );
  if (nameHits.length === 1) return nameHits[0]!;
  if (nameHits.length > 1) return null;

  const tokens = uniqueSetNameTokens(index);
  const tokenIds = new Set<string>();
  for (const word of hay.split(" ")) {
    const id = tokens.get(word);
    if (id) tokenIds.add(id);
  }
  if (tokenIds.size !== 1) return null;
  const id = [...tokenIds][0]!;
  return index.sets.find((row) => row.id === id) ?? null;
}

export function lorcanaLogoUrlForSet(input: {
  setCode?: string | null;
  slug?: string | null;
  name?: string | null;
  index?: LorcanaSetLogoIndex | null;
}): string | null {
  return lorcanaSetRowForProduct(input)?.logo ?? null;
}

/**
 * `set2` → `2` : l'identifiant que le **catalogue** emploie.
 *
 * Le relevé de logos numérote `setN`, le catalogue de tirages `N`. Une quête ou
 * un gateway n'a pas d'équivalent côté tirages et rend donc `null`.
 *
 * Sans index logos (sqlite vide), un slug `…-set-10-…` reste lisible : les
 * check-lists utilisent `10`, pas le code boutique `WHW`.
 */
export function lorcanaCatalogueSetIdForProduct(input: {
  setCode?: string | null;
  slug?: string | null;
  name?: string | null;
  index?: LorcanaSetLogoIndex | null;
}): string | null {
  // « Q2 » est déjà le code du catalogue ; aucun numéro de chapitre à chercher.
  const quest = /^q\d+$/i.exec(input.setCode?.trim() ?? "");
  if (quest) return quest[0].toLowerCase();

  const id = lorcanaSetRowForProduct(input)?.id?.trim().toLowerCase();
  const numbered = id ? /^set(\d+)$/.exec(id) : null;
  if (numbered) return numbered[1]!;

  /*
    Slug before title — lorcards often mistypes the chapter in the title
    (« Set 13 » on a Hyperia `…-set-14-…` slug / boutique `HYP`). Joining both
    texts made the chapter ambiguous and left catalogueSetId null.
  */
  for (const text of [input.slug, input.name, input.setCode]) {
    const chapters = lorcanaSetIdsInText(text).filter((row) =>
      /^set\d+$/i.test(row),
    );
    if (chapters.length !== 1) continue;
    const bare = /^set(\d+)$/i.exec(chapters[0]!);
    if (bare) return bare[1]!;
  }
  return null;
}

async function fetchBytes(url: string): Promise<Buffer> {
  return retry(
    async () => {
      const res = await httpGet<ArrayBuffer>(url, {
        headers: { "User-Agent": UA },
        timeout: 45_000,
        responseType: "arraybuffer",
        noDedup: true,
      });
      return Buffer.from(res.data);
    },
    3,
    400,
  );
}

function writeIndexFile(file: string, index: LorcanaSetLogoIndex): void {
  writeJsonFile(file, index);
  memory = { file, index };
}

async function downloadSetLogo(
  row: Omit<LorcanaSetLogoRow, "logo">,
  logosDir: string,
  force: boolean,
): Promise<LorcanaSetLogoRow> {
  const ext = extFromUrl(row.sourceUrl);
  const dest = path.join(logosDir, row.id, `logo${ext}`);
  const aliases = row.aliases ?? [];
  if (!force && existsSync(dest)) {
    return { ...row, aliases, logo: lorcanaSetLogoAssetUrl(row.id, ext) };
  }
  try {
    const buf = await fetchBytes(row.sourceUrl);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
    return { ...row, aliases, logo: lorcanaSetLogoAssetUrl(row.id, ext) };
  } catch (err) {
    rawLog.info(`  ATTENTION set logo ${row.id}: ${err}`);
    return {
      ...row,
      aliases,
      logo: existsSync(dest) ? lorcanaSetLogoAssetUrl(row.id, ext) : null,
    };
  }
}

export async function installLorcanaSetLogos(
  rows: readonly Omit<LorcanaSetLogoRow, "logo">[],
  opts: {
    force?: boolean;
    root?: string;
    dest?: string;
    logosDir?: string;
  } = {},
): Promise<LorcanaSetLogoIndex> {
  const logosDir = opts.logosDir ?? lorcanaSetLogosDir(opts.root);
  const sets: LorcanaSetLogoRow[] = [];
  for (const row of rows) {
    sets.push(await downloadSetLogo(row, logosDir, opts.force === true));
  }
  const index: LorcanaSetLogoIndex = {
    version: LORCANA_SET_LOGO_CACHE_VERSION,
    language: "fr",
    source: LORCANA_CATALOG_URL,
    fetchedAt: new Date().toISOString(),
    sets,
  };
  if (opts.dest) {
    writeIndexFile(opts.dest, index);
  } else {
    persistLorcanaSetLogoIndex(index, { root: opts.root });
  }
  return index;
}

export async function refreshLorcanaSetLogoIndex(opts?: {
  force?: boolean;
  root?: string;
  dest?: string;
  logosDir?: string;
  catalog?: unknown;
  catalogEn?: unknown;
}): Promise<LorcanaSetLogoIndex> {
  if (!opts?.force && opts?.catalog === undefined) {
    const existing = loadLorcanaSetLogoIndex(opts?.dest);
    if (existing && existing.sets.some((row) => row.logo)) return existing;
  }
  const raw =
    opts?.catalog ??
    (JSON.parse(
      (await fetchBytes(LORCANA_CATALOG_URL)).toString("utf8"),
    ) as unknown);
  const rawEn =
    opts?.catalogEn ??
    (opts?.catalog !== undefined
      ? null
      : (JSON.parse(
          (await fetchBytes(LORCANA_CATALOG_URL_EN)).toString("utf8"),
        ) as unknown));
  const primary = parseLorcanaSetLogosFromCatalog(raw);
  const merged =
    rawEn == null
      ? primary.map((row) => ({ ...row, aliases: [] as string[] }))
      : mergeLorcanaSetLogoCatalogs(
          primary,
          parseLorcanaSetLogosFromCatalog(rawEn),
        );
  return installLorcanaSetLogos(merged, opts);
}

/** Refresh for a Lorcana extract. Failure → keep the on-disk cache if any. */
export async function ensureLorcanaSetLogoIndex(opts?: {
  force?: boolean;
  root?: string;
  dest?: string;
  logosDir?: string;
  catalog?: unknown;
}): Promise<LorcanaSetLogoIndex | null> {
  try {
    return await refreshLorcanaSetLogoIndex(opts);
  } catch {
    return loadLorcanaSetLogoIndex(opts?.dest);
  }
}
