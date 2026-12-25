/**
 * Paper faces from PokéCardex scans (any retail set) → `art.pokecardex.jpg`.
 *
 * Fichier scan = crosswalk appris par le contenu (ADR-029) : série et rang de
 * la carte chez PokéCardex. Sans lien appris pour le set (cold start, set
 * absent de l'index), repli historique : alias curé, sinon `officialAbbr` du
 * logo index (`dp2` → `MT`) et numéro = fichier. Zone `FR` pour l'étagère FR.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  pokemonSourcePath,
  pokemonSyncedSourcePath,
} from "@/providers/pokemon/syncedSources";
import {
  crosswalkCardForPrint,
  crosswalkLinksForSet,
  type SetCrosswalk,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import { readSetCrosswalk } from "@/providers/shared/setCrosswalk/store";

import {
  pokemonFaceFilename,
  refreshPokemonFaceDecision,
} from "../../disk/faceChoice";
import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import { ensureTcgdexIndex } from "../../indexStore";
import { POKEMON_PACK_ID } from "../../../paths";
import { loadTcgdexSetLogoIndex } from "../../setLogos";
import {
  learnPokecardexSetCrosswalk,
  POKECARDEX_CROSSWALK_SOURCE as POKECARDEX_SOURCE_ID,
} from "../setCrosswalks";
import {
  loadPokecardexSeriesAliases,
  loadPokecardexForeignScanKeys,
  loadPokecardexNoScanSetIds,
  isPokecardexSeriesCode,
  pokecardexAliasCodeForSet,
} from "./seriesCodes";
import {
  pokecardexScanLocalId,
  pokecardexScanUrl,
  type PokecardexScanZone,
} from "./scanUrl";
import { refreshPokecardexSeriesIndex } from "./seriesIndex";
import { downloadScan } from "@/providers/pokemon/tcgdex/scrape/pokecardex/downloadScan";
import { readJsonFile } from "@/lib/fs/jsonFile";

/**
 * PokéCardex scan folder for a catalogue set id.
 * Curated alias first, then logo-index `officialAbbr` / `localizedAbbr`.
 */
export function pokecardexSeriesCodeForSet(
  setId: string,
  aliases: Readonly<Record<string, string>> = loadPokecardexSeriesAliases(),
): string | null {
  const aliased = pokecardexAliasCodeForSet(setId, aliases);
  if (aliased) return aliased;

  const id = setId.trim().toLowerCase();
  if (!id) return null;
  // Kits : abbr TCGdex (`TK1A`) ≠ nom_court PokéCardex (`TK1-LA`) — alias only.
  if (id.startsWith("tk-")) return null;

  const index = loadTcgdexSetLogoIndex();
  const row = index?.sets.find((s) => s.id.toLowerCase() === id);
  for (const candidate of [
    row?.officialAbbr,
    row?.localizedAbbr,
    row?.tcgOnline,
  ]) {
    const code = candidate?.trim();
    if (code && isPokecardexSeriesCode(code) && !code.includes(":")) {
      return code.toUpperCase();
    }
  }
  return null;
}

export type PokecardexScanTarget = {
  code: string;
  /** Nom du fichier scan (rang chez PokéCardex), sans extension. */
  file: string;
  /** `learned` : crosswalk ; `legacy` : alias / abréviation + numéro. */
  basis: "learned" | "legacy";
};

/**
 * Fichier scan PokéCardex d'un tirage. Un set rattaché par le contenu ne
 * prend que ses cartes attestées ; sinon repli alias / abréviation, sauf si
 * ce code est rattaché par le contenu à un **autre** set (contradiction).
 */
export function pokecardexScanForPrint(opts: {
  setId: string;
  localId: string;
  crosswalk?: SetCrosswalk | null;
  aliases?: Readonly<Record<string, string>>;
}): PokecardexScanTarget | null {
  const crosswalk = opts.crosswalk ?? null;
  if (crosswalk && crosswalkLinksForSet(crosswalk, opts.setId).length > 0) {
    const card = crosswalkCardForPrint(crosswalk, opts.setId, opts.localId);
    return card ? { code: card.code, file: card.key, basis: "learned" } : null;
  }
  const code = pokecardexSeriesCodeForSet(
    opts.setId,
    opts.aliases ?? loadPokecardexSeriesAliases(),
  );
  if (!code) return null;
  if (crosswalk?.links.some((link) => link.code.toUpperCase() === code)) {
    return null;
  }
  return { code, file: pokecardexScanLocalId(opts.localId), basis: "legacy" };
}

/**
 * Fichier scan d'où vient chaque `art.pokecardex.jpg` (clé `set/lang/localId`).
 * Sans la requête `?class=` : changer de classe d'image ne change pas la carte.
 */
type FaceProvenance = Record<string, string>;

function scanFileOf(url: string): string {
  return url.split("?")[0]!;
}

function faceProvenanceFile(lang: string): string {
  return `pokecardex-faces.${lang}.json`;
}

/**
 * Registre à côté des faces : `<cardsRoot>/../sources/` (= `data/pokemon/sources/`
 * en prod ; un `cardsRoot` temporaire garde son registre avec lui).
 */
function faceProvenancePath(
  lang: string,
  cardsRoot: string | undefined,
  mode: "read" | "write",
): string {
  const name = faceProvenanceFile(lang);
  if (cardsRoot) return path.join(path.dirname(cardsRoot), "sources", name);
  return mode === "read"
    ? pokemonSourcePath(name)
    : pokemonSyncedSourcePath(name);
}

function readFaceProvenance(
  lang: string,
  cardsRoot: string | undefined,
): FaceProvenance {
  try {
    const raw = readJsonFile(faceProvenancePath(lang, cardsRoot, "read"));
    return raw && typeof raw === "object" ? (raw as FaceProvenance) : {};
  } catch {
    return {};
  }
}

function writeFaceProvenance(
  lang: string,
  cardsRoot: string | undefined,
  ledger: FaceProvenance,
): void {
  const file = faceProvenancePath(lang, cardsRoot, "write");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(ledger, null, 1)}\n`);
}

export type PokecardexCardScan = {
  localId: string;
  code: string;
  file: string;
  /**
   * URL que le repli historique aurait prise : une face déjà sur disque sans
   * provenance enregistrée vient de là.
   */
  legacyUrl?: string | null;
};

export type PokecardexSetFillReport = {
  setId: string;
  seriesCode: string | null;
  lang: string;
  tried: number;
  written: number;
  skipped: number;
  failed: number;
  /** Faces déjà là mais prises à une autre URL : re-téléchargées. */
  replaced: number;
};

export async function fillPokecardexFacesForSet(opts: {
  setId: string;
  /** Repli historique : un code de série, fichier = numéro. */
  localIds?: readonly string[];
  seriesCode?: string | null;
  /** Fichier par carte (crosswalk) : prioritaire sur `localIds`. */
  cards?: readonly PokecardexCardScan[];
  lang?: string;
  zone?: PokecardexScanZone;
  force?: boolean;
  cardsRoot?: string;
  downloadImage?: (url: string) => Promise<Buffer | null>;
}): Promise<PokecardexSetFillReport> {
  const lang = (opts.lang ?? "fr").trim().toLowerCase();
  const zone = opts.zone ?? (lang === "en" ? "US" : "FR");
  const legacyCode =
    opts.seriesCode?.trim().toUpperCase() ||
    (opts.cards ? null : pokecardexSeriesCodeForSet(opts.setId));
  const cards: PokecardexCardScan[] = opts.cards
    ? [...opts.cards]
    : legacyCode
      ? (opts.localIds ?? []).map((localId) => ({
          localId,
          code: legacyCode,
          file: pokecardexScanLocalId(localId),
        }))
      : [];
  const codes = [...new Set(cards.map((card) => card.code))];
  const report: PokecardexSetFillReport = {
    setId: opts.setId,
    seriesCode: codes.length > 0 ? codes.join("+") : legacyCode,
    lang,
    tried: 0,
    written: 0,
    skipped: 0,
    failed: 0,
    replaced: 0,
  };
  if (cards.length === 0) return report;

  const downloadImage = opts.downloadImage ?? downloadScan;
  const provenance = readFaceProvenance(lang, opts.cardsRoot);
  let provenanceDirty = false;

  for (const card of cards) {
    report.tried += 1;
    const cardDir = pokemonPaperCardDir({
      setId: opts.setId,
      lang,
      localId: card.localId,
      cardsRoot: opts.cardsRoot,
    });
    const outName = pokemonFaceFilename("pokecardex", "art", "jpg");
    const outPath = path.join(cardDir, outName);
    const url = pokecardexScanUrl({
      seriesCode: card.code,
      zone,
      localId: card.file,
    });
    const scan = scanFileOf(url);
    const provenanceKey = `${opts.setId.toLowerCase()}/${lang}/${card.localId}`;
    const onDisk = existsSync(outPath);
    const cameFrom =
      provenance[provenanceKey] ??
      (card.legacyUrl ? scanFileOf(card.legacyUrl) : scan);
    if (!opts.force && onDisk && cameFrom === scan) {
      if (provenance[provenanceKey] !== scan) {
        provenance[provenanceKey] = scan;
        provenanceDirty = true;
      }
      report.skipped += 1;
      refreshPokemonFaceDecision(cardDir, lang);
      continue;
    }

    const buf = await downloadImage(url);
    if (!buf) {
      report.failed += 1;
      continue;
    }
    mkdirSync(cardDir, { recursive: true });
    writeFileSync(outPath, buf);
    provenance[provenanceKey] = scan;
    provenanceDirty = true;
    refreshPokemonFaceDecision(cardDir, lang);
    report.written += 1;
    if (onDisk) report.replaced += 1;
  }

  if (provenanceDirty) writeFaceProvenance(lang, opts.cardsRoot, provenance);
  return report;
}

/**
 * Retire les `art.pokecardex.jpg` posés avant que leur scan soit reconnu d'une
 * autre langue (`foreignScans`). Les faces des autres sources restent.
 */
export function removeForeignPokecardexFaces(opts: {
  lang: string;
  cardsRoot?: string;
}): number {
  const provenance = readFaceProvenance(opts.lang, opts.cardsRoot);
  let removed = 0;
  for (const key of loadPokecardexForeignScanKeys(opts.lang)) {
    const [setId, localId] = key.split("/") as [string, string];
    const cardDir = pokemonPaperCardDir({
      setId,
      lang: opts.lang,
      localId,
      cardsRoot: opts.cardsRoot,
    });
    const face = path.join(
      cardDir,
      pokemonFaceFilename("pokecardex", "art", "jpg"),
    );
    if (!existsSync(face)) continue;
    rmSync(face);
    delete provenance[`${setId}/${opts.lang}/${localId}`];
    refreshPokemonFaceDecision(cardDir, opts.lang);
    removed += 1;
  }
  if (removed > 0) writeFaceProvenance(opts.lang, opts.cardsRoot, provenance);
  return removed;
}

export type PokecardexRetailFillTarget = {
  setId: string;
  localIds: string[];
  cards: PokecardexCardScan[];
};

function legacyScanUrl(
  setId: string,
  localId: string,
  zone: PokecardexScanZone,
  aliases: Readonly<Record<string, string>>,
): string | null {
  const code = pokecardexSeriesCodeForSet(setId, aliases);
  return code ? pokecardexScanUrl({ seriesCode: code, zone, localId }) : null;
}

/**
 * Sets whose FR prints still have no TCGdex CDN face — kits, Zarbi, nouveaux
 * promos… Les sets à alias curé (POP / kits) restent toujours visés, pour que
 * les scans FR se posent même quand une URL CDN EN a été stockée avant.
 * Chaque carte reçoit son fichier scan : crosswalk appris, sinon repli.
 */
export function listPokecardexRetailFillTargets(opts?: {
  language?: string;
  crosswalk?: SetCrosswalk | null;
}): PokecardexRetailFillTarget[] {
  const db = ensureTcgdexIndex();
  if (!db) return [];
  const lang = (opts?.language ?? "fr").trim().toLowerCase() || "fr";
  const zone: PokecardexScanZone = lang === "en" ? "US" : "FR";
  const crosswalk =
    opts?.crosswalk === undefined
      ? readSetCrosswalk(POKEMON_PACK_ID, POKECARDEX_SOURCE_ID, lang)
      : opts.crosswalk;
  const aliases = loadPokecardexSeriesAliases();
  const aliasIds = new Set(Object.keys(aliases).map((id) => id.toLowerCase()));
  const noScans = loadPokecardexNoScanSetIds();
  // Une face EN n'entre jamais dans un dossier FR, même servie sous /FR/.
  const foreign = loadPokecardexForeignScanKeys(lang);

  const rows = db
    .prepare(
      `SELECT LOWER(p.set_id) AS setId,
              p.local_id AS localId,
              p.image_base_url AS imageBaseUrl
         FROM prints p
         JOIN print_titles t
           ON t.print_key = p.print_key AND t.lang = ?
        ORDER BY LOWER(p.set_id), p.local_id`,
    )
    .all(lang) as {
    setId: string;
    localId: string;
    imageBaseUrl: string | null;
  }[];

  const bySet = new Map<string, { localIds: string[]; anyFrImage: boolean }>();
  for (const row of rows) {
    const entry = bySet.get(row.setId) ?? {
      localIds: [],
      anyFrImage: false,
    };
    if (!foreign.has(`${row.setId}/${row.localId.trim().toLowerCase()}`)) {
      entry.localIds.push(row.localId);
    }
    const url = row.imageBaseUrl?.trim() ?? "";
    if (url.includes("://assets.tcgdex.net/fr/")) entry.anyFrImage = true;
    bySet.set(row.setId, entry);
  }

  const out: PokecardexRetailFillTarget[] = [];
  for (const [setId, entry] of bySet) {
    // McDo : autre fill (`fillMcdo`) avec les bons codes `M23` / `MC*`.
    if (/^\d{4}/.test(setId)) continue;
    // Pas de dossier scan intl (ex. Shining Legends / sm3.5).
    if (noScans.has(setId)) continue;
    const curated = aliasIds.has(setId);
    // Alias (kits / POP) toujours ; sinon seulement si aucune face CDN FR.
    if (!curated && entry.anyFrImage) continue;
    const cards: PokecardexCardScan[] = [];
    for (const localId of entry.localIds) {
      const scan = pokecardexScanForPrint({
        setId,
        localId,
        crosswalk,
        aliases,
      });
      if (!scan) continue;
      cards.push({
        localId,
        code: scan.code,
        file: scan.file,
        legacyUrl: legacyScanUrl(setId, localId, zone, aliases),
      });
    }
    if (cards.length === 0) continue;
    out.push({ setId, localIds: cards.map((card) => card.localId), cards });
  }
  return out;
}

export async function fillPokecardexRetailFaces(
  opts: {
    force?: boolean;
    cardsRoot?: string;
    language?: string;
    downloadImage?: (url: string) => Promise<Buffer | null>;
    onProgress?: (message: string) => void;
    /**
     * Relire l'index des séries PokéCardex puis réapprendre le crosswalk
     * avant de remplir (défaut : oui ; `false` = crosswalk déjà persisté).
     */
    refreshIndex?: boolean;
    fetchHtml?: (url: string) => Promise<string | null>;
  } = {},
): Promise<PokecardexSetFillReport[]> {
  const lang = (opts.language ?? "fr").trim().toLowerCase() || "fr";
  let crosswalk: SetCrosswalk | null | undefined;
  if (opts.refreshIndex !== false && lang === "fr") {
    const index = await refreshPokecardexSeriesIndex({
      fetchHtml: opts.fetchHtml,
      force: opts.force,
      onProgress: opts.onProgress,
    });
    opts.onProgress?.(
      index.listUnavailable
        ? `PokéCardex : /series injoignable, index précédent (${index.series.length} séries)`
        : `PokéCardex : ${index.series.length} séries (${index.fetched} relues, ${index.kept} à jour, ${index.failed} en échec)`,
    );
    const learned = learnPokecardexSetCrosswalk({ lang, index });
    crosswalk = learned?.crosswalk ?? null;
    if (learned) {
      const sets = new Set(learned.crosswalk.links.map((l) => l.setId)).size;
      const curated = learned.crosswalk.curated;
      opts.onProgress?.(
        `PokéCardex crosswalk : ${sets} sets rattachés, ${learned.crosswalk.cards.length} cartes attestées` +
          (curated
            ? ` ; alias curés ${curated.confirmed.length} confirmés / ${curated.contradicted.length} contredits / ${curated.unattested.length} non attestés`
            : ""),
      );
      for (const row of curated?.contradicted ?? []) {
        opts.onProgress?.(
          `   ⚠ alias curé ${row.setId} → ${row.curated} contredit par le contenu (${row.learned.join(", ")})`,
        );
      }
    }
  }
  const removed = removeForeignPokecardexFaces({
    lang,
    cardsRoot: opts.cardsRoot,
  });
  if (removed > 0) {
    opts.onProgress?.(
      `PokéCardex : ${removed} faces d'une autre langue retirées`,
    );
  }
  const targets = listPokecardexRetailFillTargets({
    language: lang,
    crosswalk,
  });
  opts.onProgress?.(
    `PokéCardex retail : ${targets.length} sets (alias / sans CDN)`,
  );
  const reports: PokecardexSetFillReport[] = [];
  for (const target of targets) {
    const report = await fillPokecardexFacesForSet({
      setId: target.setId,
      cards: target.cards,
      lang,
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      downloadImage: opts.downloadImage,
    });
    reports.push(report);
    if (report.written + report.failed > 0) {
      opts.onProgress?.(
        `   ${report.setId} (${report.seriesCode}): ${report.written} écrites (${report.replaced} remplacées) / ${report.skipped} skip / ${report.failed} fail`,
      );
    }
  }
  return reports;
}
