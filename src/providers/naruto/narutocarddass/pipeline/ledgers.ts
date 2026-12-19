/**
 * Action module: pipeline/ledgers.ts
 * Merged from: mergeAttestedLedgers.ts
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { parsePrintKey } from "@/core/identify/printKey";
import { dataRoot } from "@/lib/runtimeData";
import {
  canonicalizeNarutoPrintKey,
  isJpOnlyNarutoArtwork,
  mintNarutoPrintKey,
  NARUTO_PACK_ID,
  narutoCollectorNumberKey,
  narutoDiskCardId,
  narutoNumbersEqual,
  parseNarutoCollector,
} from "../identity";
import { belongsOnNarutoPromoChecklist } from "../sources/promos";
import { isNarutoS6FrPrintedNumber } from "../sources/titles";
import { isColekaPlaceholderName } from "./index";
import enCcgSeries from "../curated/sources/en-ccg-series.json";
import titleCorrections from "../curated/sources/title-corrections.json";
import slabZ from "../curated/sources/slab-z-2002-carddass.json";
import physical from "../curated/sources/user-physical-ccg.json";
import type {
  NarutoAssetRow,
  NarutoPrintRow,
  NarutoTitleRow,
} from "../indexStore";
import { mergeBandaicgEnNamesIntoIndex } from "../parse/bandai";
import { mergeBggEnCcgS1IntoIndex } from "../parse/bandai";
import { mergeCarddasJpNamesIntoIndex } from "../parse/bandai";
import {
  mergeCarddas20ProIntoIndex,
  mergeCarddasJpPromoIntoIndex,
  mergeNoihjpCarddassIntoIndex,
} from "../parse/bandai";
import { cardTypeFromCollectorNumber } from "../parse/bandai";
import { parseEnCcgPrintedRef } from "../parse/bandai";
import { mergeGoatEnCcgIntoIndex } from "../scrape/goat";
import { mergeGgClassicTitlesIntoIndex } from "../scrape/narutocardgameGg";
import {
  mergeNarutoCardsCaIntoIndex,
  type NarutoCardsCaCard,
} from "../parse/narutocardsCa";
import { mergeNarutoCardsNetLedgerIntoIndex } from "../scrape/narutocardsNet";
import { mergeNarutoCardsCaLedgerIntoIndex } from "../scrape/narutocardsCa";
import { mergePrimegameItLedgerIntoIndex } from "../scrape/primegame";
import { mergeCardgameclubItIntoIndex } from "../scrape/cardgameclub";
import { mergeCollectorsCometLedgerIntoIndex } from "../scrape/collectorsComet";
import { mergeFansetEnTitlesIntoIndex } from "../parse/fanset";
import {
  loadColekaCarddassFrLedger,
  mergeColekaS6ItIntoIndex,
} from "../scrape/coleka";
import { mergeTvTokyoJaNamesIntoIndex } from "../sources/faces";
import {
  narutoCarddassSourcePath,
  readNarutoCarddassSyncedSource,
} from "../syncedSources";
import { readJsonFile } from "@/lib/fs/jsonFile";

const itArchiveRarities = readNarutoCarddassSyncedSource(
  "cardgameclub-it-archive-rarities.json",
);
const coleka = readNarutoCarddassSyncedSource("coleka.json");

// --- from mergeAttestedLedgers.ts ---

/**
 * Catalogue titles / stubs from ledgers we already hold.
 * Names stay as the source wrote them. No faces, no NI=N merge.
 */

export type FoundCatalogueMerge = {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  /** Fiches qui reçoivent un nom japonais du relevé 火の国庵. */
  hinokunianTitled: string[];
  /** Titres réécrits par une correction vérifiée à l'image. */
  titlesCorrected: string[];
  /** Fiches italiennes qui reçoivent leur rareté depuis l'archive. */
  itRarities: string[];
  bggAdded: string[];
  bggTitled: string[];
  bandaiAdded: string[];
  bandaiTitled: string[];
  colekaTitled: string[];
  checklistTitled: string[];
  slabZTitled: string[];
  physicalAdded: string[];
  physicalTitled: string[];
  tvtokyoAdded: string[];
  tvtokyoTitled: string[];
  jpAdded: string[];
  jpTitled: string[];
  jpPromoAdded: string[];
  jpPromoTitled: string[];
  carddas20Added: string[];
  carddas20Titled: string[];
  noihjpAdded: string[];
  noihjpTitled: string[];
  goatAdded: string[];
  goatTitled: string[];
  ggClassicTitled: string[];
  narutocardsAdded: string[];
  narutocardsTitled: string[];
  narutocardsNetTitled: string[];
  collectorsCometTitled: string[];
  fansetEnTitled: string[];
  fansetEnMinted: string[];
};

export { isColekaPlaceholderName } from "./index";

function titleKey(printKey: string, lang: string): string {
  return `${canonicalizeNarutoPrintKey(printKey)}\0${lang.toLowerCase()}`;
}

function findPrint(
  prints: readonly NarutoPrintRow[],
  printKey: string,
): NarutoPrintRow | undefined {
  const canon = canonicalizeNarutoPrintKey(printKey);
  return prints.find(
    (p) =>
      p.printKey === printKey ||
      canonicalizeNarutoPrintKey(p.printKey) === canon,
  );
}

function findPrintsByNumber(
  prints: readonly NarutoPrintRow[],
  raw: string,
): NarutoPrintRow[] {
  return prints.filter((p) => narutoNumbersEqual(p.number, raw));
}

function makePrint(
  printKey: string,
  raw: string,
  setCode: string,
): NarutoPrintRow {
  const diskId = narutoDiskCardId(raw, setCode) ?? raw;
  const parsed = parseNarutoCollector(raw);
  return {
    printKey,
    setCode,
    number: diskId,
    cardType: cardTypeFromCollectorNumber(diskId),
    family: parsed?.family ?? null,
    grouping: parsed?.grouping ?? null,
  };
}

type NarutoTitleProvenance = {
  nameLocaleFrom?: string;
  nameSource?: string;
};

function fillTitle(
  titles: NarutoTitleRow[],
  seen: Set<string>,
  printKey: string,
  lang: string,
  fullName: string,
  rarity?: string | null,
  provenance?: NarutoTitleProvenance,
): boolean {
  const name = fullName.trim();
  if (!name) return false;
  const key = titleKey(printKey, lang);
  if (seen.has(key)) return false;
  titles.push({
    printKey,
    lang,
    fullName: name,
    rarity: rarity ?? null,
    ...(provenance?.nameLocaleFrom
      ? { nameLocaleFrom: provenance.nameLocaleFrom }
      : {}),
    ...(provenance?.nameSource ? { nameSource: provenance.nameSource } : {}),
  });
  seen.add(key);
  return true;
}

export function colekaFrNamedCards(): Array<{
  number: string;
  name: string;
}> {
  const fromJson = Object.entries<{ name?: string }>(coleka.cards)
    .map(([number, row]) => ({
      number,
      name: typeof row?.name === "string" ? row.name.trim() : "",
    }))
    .filter((row) => row.name && !isColekaPlaceholderName(row.name));
  const seen = new Set(fromJson.map((row) => row.number));
  const fromListing = loadColekaCarddassFrLedger()
    .map((row) => ({
      number: row.number,
      name: row.name?.trim() ?? "",
    }))
    .filter(
      (row) =>
        row.name && !isColekaPlaceholderName(row.name) && !seen.has(row.number),
    );
  return [...fromJson, ...fromListing];
}

/** Keys under `coleka.json#cards` — Coleka's cancelled Série 06 branch. */
function isColekaSerie06BranchNumber(raw: string): boolean {
  return Object.keys(coleka.cards).some((key) => narutoNumbersEqual(key, raw));
}

/**
 * FR names from Coleka fiches we already copied.
 * Fill-only — official / Manga-News names win. No new prints.
 *
 * Coleka's curated Série 06 object lists cancelled / never-printed FR cardboard
 * (CL-033 « Uruchai Uchiha », …). Those names only land on attested S6 FR
 * prints. Harvested s1–s5 fiches keep the previous fill-by-number behaviour.
 */
export function mergeColekaFrNamesIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  titled: string[];
} {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const seen = new Set(titles.map((t) => titleKey(t.printKey, t.lang)));
  const titled: string[] = [];

  for (const card of colekaFrNamedCards()) {
    const s6Branch = isColekaSerie06BranchNumber(card.number);
    if (s6Branch) {
      const diskId = narutoDiskCardId(card.number) ?? card.number;
      if (!isNarutoS6FrPrintedNumber(diskId)) continue;
      for (const print of findPrintsByNumber(prints, card.number)) {
        if ((print.setCode ?? "").trim().toLowerCase() !== "s6") continue;
        if (fillTitle(titles, seen, print.printKey, "fr", card.name)) {
          titled.push(print.printKey);
        }
      }
      continue;
    }

    for (const print of findPrintsByNumber(prints, card.number)) {
      if (fillTitle(titles, seen, print.printKey, "fr", card.name)) {
        titled.push(print.printKey);
      }
    }
  }

  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, titled };
}

type ChecklistFile = {
  sets?: Record<string, { names?: Record<string, string> }>;
};

export function loadChecklistFrNames(
  filePath = narutoCarddassSourcePath("carddass-fr-checklist.json"),
): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(filePath)) return out;
  try {
    const raw = readJsonFile<ChecklistFile>(filePath);
    for (const body of Object.values(raw.sets ?? {})) {
      for (const [id, name] of Object.entries(body.names ?? {})) {
        const trimmed = name.trim();
        if (!trimmed || out.has(id)) continue;
        out.set(id, trimmed);
      }
    }
  } catch {
    return out;
  }
  return out;
}

/** Printed-checklist FR names, fill-only (official overlay already ran). */
export function mergeChecklistFrNamesIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  titled: string[];
} {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const seen = new Set(titles.map((t) => titleKey(t.printKey, t.lang)));
  const titled: string[] = [];

  for (const [number, name] of loadChecklistFrNames()) {
    for (const print of findPrintsByNumber(prints, number)) {
      if (fillTitle(titles, seen, print.printKey, "fr", name)) {
        titled.push(print.printKey);
      }
    }
  }

  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, titled };
}

export function slabZJaRookieNames(): Array<{
  diskHint: string;
  name: string;
}> {
  return slabZ.rookiesClaimed
    .map((row) => ({
      diskHint: row.diskHint,
      name: row.name.trim(),
    }))
    .filter((row) => row.diskHint && row.name);
}

/** Four attested 巻ノ壱 names. Fill-only; no invented JP list. */
export function mergeSlabZJaNamesIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  titled: string[];
} {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const seen = new Set(titles.map((t) => titleKey(t.printKey, t.lang)));
  const titled: string[] = [];

  for (const row of slabZJaRookieNames()) {
    for (const print of findPrintsByNumber(prints, row.diskHint)) {
      if (fillTitle(titles, seen, print.printKey, "ja", row.name)) {
        titled.push(print.printKey);
      }
    }
  }

  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, titled };
}

/**
 * Les noms japonais relevés chez 火の国庵, versés dans les fiches qui n'en ont
 * pas.
 *
 * Remplissage seul : un titre déjà présent n'est jamais écrasé. Le relevé est
 * riche mais c'est un site de fan, et le catalogue tient déjà des noms venus de
 * sources officielles — `carddas-jp`, les promos attestées. Ceux-là gardent la
 * main.
 *
 * La rareté du relevé n'est pas versée : elle s'y écrit en japonais
 * (`ノーマル`, `激レア`) là où le catalogue mêle déjà trois vocabulaires. Une
 * quatrième écriture n'aiderait personne tant que le vocabulaire n'est pas
 * unifié.
 */
/**
 * Corrections de titre vérifiées à l'image.
 *
 * Seule étape qui **écrase** un titre : toutes les autres remplissent. D'où le
 * garde — la correction ne s'applique que si le titre en place est exactement
 * celui déclaré faux. Si la source se corrige d'elle-même, ou si un autre nom
 * arrive entre-temps, la ligne devient inerte au lieu de réécrire à l'aveugle.
 *
 * Premier cas : `n0849`. La boutique Goat l'a nommé « Ghost Samurai » en lisant
 * le **texte d'effet** (« search your Deck for 1 "Ghost Samurai" Ninja card »)
 * au lieu du nom imprimé, qui est « Cursed Warrior ».
 */
/**
 * Raretés italiennes tirées des captures Wayback de la boutique morte.
 *
 * Remplissage seul, et **rareté seule** : les 117 cartes ont déjà leur nom au
 * catalogue, l'archive n'apporte que la rareté — dont la colonne italienne
 * était vide sur les 410 titres.
 *
 * Le vocabulaire est celui de la boutique, foil compris (`rara foil`,
 * `ultra rara foil`, `epica foil`). Il n'est pas traduit vers celui du français
 * ou de l'anglais : chaque langue garde ses mots, c'est le mélange **entre**
 * langues qui poserait problème, pas la fidélité à l'intérieur d'une langue.
 */
export function mergeCardgameclubItRarities(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  rarities: string[];
} {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const rarities: string[] = [];

  for (const row of itArchiveRarities.cards) {
    const keys = new Set(
      findPrintsByNumber(prints, row.disk).map((p) => p.printKey),
    );
    if (!keys.size) continue;
    for (const title of titles) {
      if (!keys.has(title.printKey) || title.lang !== "it") continue;
      if (title.rarity) continue;
      title.rarity = row.rarity;
      rarities.push(title.printKey);
    }
  }

  rarities.sort((a, b) => a.localeCompare(b));
  return { prints, titles, rarities };
}

export function mergeTitleCorrections(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  corrected: string[];
  skipped: string[];
} {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const corrected: string[] = [];
  const skipped: string[] = [];

  for (const row of titleCorrections.corrections) {
    const keys = new Set(
      findPrintsByNumber(prints, row.number).map((p) => p.printKey),
    );
    if (!keys.size) {
      skipped.push(`${row.number}: aucun tirage`);
      continue;
    }
    let hit = false;
    for (const title of titles) {
      if (!keys.has(title.printKey) || title.lang !== row.lang) continue;
      if (title.fullName.trim() !== row.wrong) {
        skipped.push(`${row.number}: porte « ${title.fullName} »`);
        continue;
      }
      title.fullName = row.right;
      corrected.push(title.printKey);
      hit = true;
    }
    if (!hit && !skipped.length) skipped.push(`${row.number}: titre absent`);
  }

  return { prints, titles, corrected, skipped };
}

export function mergeHinokunianJaNamesIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  names: ReadonlyArray<{ diskHint: string; name: string }>;
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  titled: string[];
} {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const seen = new Set(titles.map((t) => titleKey(t.printKey, t.lang)));
  const titled: string[] = [];

  for (const row of input.names) {
    if (!row.diskHint || !row.name) continue;
    for (const print of findPrintsByNumber(prints, row.diskHint)) {
      if (fillTitle(titles, seen, print.printKey, "ja", row.name)) {
        titled.push(print.printKey);
      }
    }
  }

  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, titled };
}

/**
 * Cross-locale title fill is intentionally disabled: a name must come from an
 * attested source in that language. Borrowing JA onto IT (or EN onto FR) hides
 * gaps we cannot audit and reads as a false local title in the catalogue.
 */
export function fillNarutoTitlesFromSiblingLocales(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  assets: NarutoAssetRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  titled: string[];
} {
  return { prints: input.prints, titles: input.titles, titled: [] };
}

function printGrouping(print: NarutoPrintRow): string | null {
  if (print.grouping?.trim()) return print.grouping.trim().toLowerCase();
  const fromNumber = parseNarutoCollector(print.number)?.grouping;
  if (fromNumber?.trim()) return fromNumber.trim().toLowerCase();
  /*
    Disk rows for tourney stamps often keep `number: nus0005` (folder id) while
    the printKey alone carries `-promo`. Without reading the key, copy titles
    treats retail + promo as two bases and leaves the stamp nameless.
  */
  const fromKey = parsePrintKey(print.printKey)?.grouping;
  return fromKey?.trim().toLowerCase() || null;
}

function isJpOnlyNarutoPrint(print: NarutoPrintRow): boolean {
  const g = print.grouping?.trim().toLowerCase();
  if (g === "ps" || g === "a" || g === "b") return true;
  return isJpOnlyNarutoArtwork(print.number);
}

/**
 * Tourney / foil reprints (`N-086 · promo`, `PR忍-1-R`) keep the retail name.
 * Never copies NI onto N — collector keys stay prefix-distinct.
 */
export function copyNarutoTitlesOntoGroupedPrints(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  titled: string[];
} {
  const prints = input.prints;
  const titles = [...input.titles];
  const seen = new Set(titles.map((t) => titleKey(t.printKey, t.lang)));
  const titled: string[] = [];

  const byCollector = new Map<string, NarutoPrintRow[]>();
  for (const print of prints) {
    const key = narutoCollectorNumberKey(print.number);
    if (!key) continue;
    const list = byCollector.get(key) ?? [];
    list.push(print);
    byCollector.set(key, list);
  }

  const titlesByPrint = new Map<string, NarutoTitleRow[]>();
  for (const title of titles) {
    const list = titlesByPrint.get(title.printKey) ?? [];
    list.push(title);
    titlesByPrint.set(title.printKey, list);
  }

  for (const group of byCollector.values()) {
    const bases = group.filter((print) => !printGrouping(print));
    const variants = group.filter((print) => printGrouping(print));
    if (!bases.length || !variants.length) continue;
    for (const base of bases) {
      for (const title of titlesByPrint.get(base.printKey) ?? []) {
        const name = title.fullName?.trim();
        if (!name) continue;
        for (const variant of variants) {
          // JP-only art (`-ps`, `-a`) may share the Japanese character name with
          // the retail sheet, but never borrow FR/IT/EN checklist names.
          if (
            isJpOnlyNarutoPrint(variant) &&
            title.lang.toLowerCase() !== "ja"
          ) {
            continue;
          }
          // S1 manga prerelease is FR-only — do not hang JA/EN names on the stub.
          if (
            printGrouping(variant) === "prerelease" &&
            title.lang.toLowerCase() !== "fr"
          ) {
            continue;
          }
          /*
            Unattested tourney stubs (`te0107-promo` eBay) must not inherit
            retail names — dig / PR is the EU Promo gate, and JA may be a
            different card (無音殺人者 ≠ 無音殺人術).
          */
          const variantGrouping = printGrouping(variant);
          if (
            (variantGrouping === "promo" || variantGrouping === "cdf") &&
            !belongsOnNarutoPromoChecklist(variant.number) &&
            (title.lang.toLowerCase() === "fr" ||
              title.lang.toLowerCase() === "it" ||
              title.lang.toLowerCase() === "ja")
          ) {
            continue;
          }
          if (
            fillTitle(
              titles,
              seen,
              variant.printKey,
              title.lang,
              name,
              title.rarity,
            )
          ) {
            titled.push(variant.printKey);
          }
        }
      }
    }
  }

  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, titled };
}

function physicalPrintKey(
  row: (typeof physical.prints)[number],
): string | null {
  if (row.printKeyHint?.trim()) {
    const hint = row.printKeyHint.trim();
    const set = (row.setCode ?? "").trim().toLowerCase();
    /*
      Promo / brief-prerelease hints (`naruto:pr-0095`) fold onto set-scoped
      keys. Do not force-remint retail CCG hints (`naruto:n-1650` + s28) — the
      index may still hold the legacy key and inventing `s28-n1650` beside it
      duplicates Kisame.
    */
    if (set === "promo") return canonicalizeNarutoPrintKey(hint, "promo");
    if (set === "prerelease") return canonicalizeNarutoPrintKey(hint, "s1");
    return canonicalizeNarutoPrintKey(hint);
  }
  const parsed = parseEnCcgPrintedRef(row.ref);
  if (parsed?.number) return mintNarutoPrintKey(parsed.number, row.setCode);
  return mintNarutoPrintKey(row.ref, row.setCode);
}

function physicalRawNumber(row: (typeof physical.prints)[number]): string {
  const parsed = parseEnCcgPrintedRef(row.ref);
  if (parsed?.number) return parsed.number;
  const hint = row.printKeyHint?.trim();
  if (hint) {
    const minted = canonicalizeNarutoPrintKey(hint);
    const disk = minted.split(":").slice(1).join("-").replace(/-/g, "");
    return narutoDiskCardId(disk, row.setCode) ?? disk;
  }
  return row.ref;
}

/**
 * In-hand CCG copies. UNS3 EU wave: PR-095 / PR-096 / PR-100 FR titles.
 * Kisame n1650 is already on disk — title fill-only.
 */
export function mergeUserPhysicalCcgIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}): {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  addedPrints: string[];
  titled: string[];
} {
  const prints = [...input.prints];
  const titles = [...input.titles];
  const seen = new Set(titles.map((t) => titleKey(t.printKey, t.lang)));
  const addedPrints: string[] = [];
  const titled: string[] = [];

  for (const row of physical.prints) {
    const printKey = physicalPrintKey(row);
    if (!printKey) continue;
    const lang = (row.lang ?? "fr").toLowerCase();
    let print = findPrint(prints, printKey);
    if (!print) {
      print = makePrint(printKey, physicalRawNumber(row), row.setCode);
      prints.push(print);
      addedPrints.push(printKey);
    }
    if (fillTitle(titles, seen, print.printKey, lang, row.namePrinted)) {
      titled.push(print.printKey);
    }
  }

  prints.sort((a, b) => a.printKey.localeCompare(b.printKey));
  addedPrints.sort((a, b) => a.localeCompare(b));
  titled.sort((a, b) => a.localeCompare(b));
  return { prints, titles, addedPrints, titled };
}

function brasilUsExclusiveCards(): NarutoCardsCaCard[] {
  const rows = (
    enCcgSeries as {
      usExclusiveNamed?: Array<{
        printed: string;
        name: string;
        setCode: string;
      }>;
    }
  ).usExclusiveNamed;
  if (!rows) return [];
  const out: NarutoCardsCaCard[] = [];
  for (const row of rows) {
    const parsed = parseEnCcgPrintedRef(row.printed);
    if (!parsed?.number || !parsed.usExclusive) continue;
    out.push({
      number: parsed.number,
      name: row.name,
      setCode: row.setCode,
      printedRef: row.printed,
      usExclusive: true,
    });
  }
  return out;
}

export function mergeBrasilUsExclusivesIntoIndex(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
}) {
  return mergeNarutoCardsCaIntoIndex({
    prints: input.prints,
    titles: input.titles,
    cards: brasilUsExclusiveCards(),
  });
}

/** Ledgers already on disk — titles / stubs, never faces. */
export function mergeFoundCatalogueLedgers(input: {
  prints: NarutoPrintRow[];
  titles: NarutoTitleRow[];
  /** Noms japonais du relevé 火の国庵, quand la moisson est sur le disque. */
  hinokunianNames?: ReadonlyArray<{ diskHint: string; name: string }>;
}): FoundCatalogueMerge {
  const bandai = mergeBandaicgEnNamesIntoIndex(input);
  const bgg = mergeBggEnCcgS1IntoIndex(bandai);
  const checklist = mergeChecklistFrNamesIntoIndex(bgg);
  const colekaFr = mergeColekaFrNamesIntoIndex(checklist);
  const slab = mergeSlabZJaNamesIntoIndex(colekaFr);
  const tvtokyo = mergeTvTokyoJaNamesIntoIndex(slab);
  const jp = mergeCarddasJpNamesIntoIndex(tvtokyo);
  const jpPromo = mergeCarddasJpPromoIntoIndex(jp);
  // Fan memo after official promo.shtml — fills CAN / leftover name stubs only.
  const carddas20 = mergeCarddas20ProIntoIndex(jpPromo);
  // noihjp Carddass volumes + COIN＋ — fills COIN-9/11 names and volume holes.
  const noihjp = mergeNoihjpCarddassIntoIndex(carddas20);
  const goat = mergeGoatEnCcgIntoIndex(noihjp);
  // After Goat: slug-derived EN names only fill empty holes (NC / EX / …).
  const ggClassic = mergeGgClassicTitlesIntoIndex(goat);
  const narutocards = mergeNarutoCardsCaLedgerIntoIndex(ggClassic);
  const narutocardsNet = mergeNarutoCardsNetLedgerIntoIndex(narutocards);
  const collectorsComet = mergeCollectorsCometLedgerIntoIndex(narutocardsNet);
  const brasilUs = mergeBrasilUsExclusivesIntoIndex(collectorsComet);
  /*
    Italian retail (S1–S6): curated cardgameclub + Coleka Rivalità Eterna +
    primegame leftovers, then archive rarities. Honest titles only — faces
    come from disk ingest (`cards/.../it/`).
  */
  const packDir = path.join(dataRoot(), NARUTO_PACK_ID);
  const cardgameclubIt = mergeCardgameclubItIntoIndex({
    prints: brasilUs.prints,
    titles: brasilUs.titles,
    packDir,
  });
  const colekaS6It = mergeColekaS6ItIntoIndex({
    prints: cardgameclubIt.prints,
    titles: cardgameclubIt.titles,
    root: packDir,
  });
  const primegameIt = mergePrimegameItLedgerIntoIndex({
    prints: colekaS6It.prints,
    titles: colekaS6It.titles,
    packDir,
  });
  const itRarities = mergeCardgameclubItRarities(primegameIt);
  const physicalCcg = mergeUserPhysicalCcgIntoIndex(itRarities);
  const fansetEn = mergeFansetEnTitlesIntoIndex(physicalCcg);
  // En dernier : tout ce qui précède est attesté par une source officielle ou
  // une pièce en main, et garde donc la priorité sur un relevé de fan.
  const hinokunian = mergeHinokunianJaNamesIntoIndex({
    prints: fansetEn.prints,
    titles: fansetEn.titles,
    names: input.hinokunianNames ?? [],
  });
  const grouped = copyNarutoTitlesOntoGroupedPrints(hinokunian);
  // Tout à la fin : une correction vérifiée passe après chaque relevé.
  const fixed = mergeTitleCorrections(grouped);
  return {
    prints: fixed.prints,
    titles: fixed.titles,
    hinokunianTitled: hinokunian.titled,
    titlesCorrected: fixed.corrected,
    itRarities: itRarities.rarities,
    bggAdded: bgg.addedPrints,
    bggTitled: bgg.titled,
    bandaiAdded: bandai.addedPrints,
    bandaiTitled: bandai.titled,
    colekaTitled: colekaFr.titled,
    checklistTitled: checklist.titled,
    slabZTitled: slab.titled,
    physicalAdded: physicalCcg.addedPrints,
    physicalTitled: physicalCcg.titled,
    tvtokyoAdded: tvtokyo.addedPrints,
    tvtokyoTitled: tvtokyo.titled,
    jpAdded: jp.addedPrints,
    jpTitled: jp.titled,
    jpPromoAdded: jpPromo.addedPrints,
    jpPromoTitled: jpPromo.titled,
    carddas20Added: carddas20.addedPrints,
    carddas20Titled: carddas20.titled,
    noihjpAdded: noihjp.addedPrints,
    noihjpTitled: noihjp.titled,
    goatAdded: goat.addedPrints,
    goatTitled: goat.titled,
    ggClassicTitled: ggClassic.titled,
    narutocardsAdded: narutocards.addedPrints,
    narutocardsTitled: narutocards.titled,
    narutocardsNetTitled: narutocardsNet.titled,
    collectorsCometTitled: collectorsComet.titled,
    fansetEnTitled: fansetEn.titled,
    fansetEnMinted: fansetEn.minted,
  };
}
