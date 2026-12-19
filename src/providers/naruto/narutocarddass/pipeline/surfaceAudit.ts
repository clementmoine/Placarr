/**
 * Contrôle des surfaces FR du catalogue Naruto Carddass, journalisé par la
 * Sync après l'étape `index` (ex-scripts `auditNarutoCatalogueSurfaces` et
 * `auditNarutoFrPhantoms`). Lecture seule : il signale, il ne corrige pas.
 *
 * - numéros FR « fantômes » : vus seulement dans le HTML du site, sur aucune
 *   check-list papier et sans face FR — et s'ils fuient dans une check-list ;
 * - promos non attestées qui portent un titre FR ou IT, ou qui remontent dans
 *   le sélecteur, les check-lists ou les tuiles de l'admin ;
 * - tirages de série étiquetés promo, ou avec un libellé de série anglais.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { parsePrintKey } from "@/core/identify/printKey";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { packCardsDir, packCatalogDb } from "@/lib/packPaths";

import {
  NARUTO_PACK_ID,
  narutoCuratedSourcesDir,
  officialFrChecklistSetsForNumber,
  parseNarutoCollector,
} from "../identity";
import {
  listNarutoSetPrints,
  lookupNarutoPrint,
  searchNarutoPrints,
} from "../search";
import { belongsOnNarutoPromoChecklist } from "../sources/promos";

export type NarutoSurfaceFinding = {
  kind: string;
  printKey: string;
  detail: string;
};

export type NarutoSurfaceAudit = {
  frPhantoms: string[];
  frPhantomLeaks: string[];
  findings: NarutoSurfaceFinding[];
};

const FR_RETAIL_SETS = ["s1", "s2", "s3", "s4", "s5", "s6"] as const;
const FR_CHECKLIST_SETS = [...FR_RETAIL_SETS, "promo", "prerelease"] as const;
/** Recherches ciblées : les numéros qui ont déjà fui par la recherche. */
const LEAK_PRONE_QUERIES = [
  "TE-107",
  "TE-108",
  "TA-074",
  "NI-023",
  "NI-309",
  "promo",
];
/** Libellés des séries anglaises (CCG Bandai) qui ne doivent pas monter en FR. */
const EN_SERIES_LABEL =
  /^Series\s+\d+|\b(Curse of the Leaf|Destroy Konoha|Seal the Curse|Hidden Powers|Learning)\b/i;

export function padNarutoFrCollector(raw: string): string {
  const m = /^(ni|te|ta|cl)(\d+)$/i.exec(raw.trim());
  if (!m) return raw.trim().toLowerCase();
  return `${m[1]!.toLowerCase()}${String(Number(m[2])).padStart(4, "0")}`;
}

export function narutoFrPhantoms(input: {
  htmlRefs: readonly string[];
  absentFromPrinted: readonly string[];
  onPaperChecklist: (disk: string) => boolean;
  hasFrArt: (disk: string) => boolean;
}): string[] {
  const absent = new Set(input.absentFromPrinted.map(padNarutoFrCollector));
  const out = new Set<string>();
  for (const raw of input.htmlRefs) {
    const disk = padNarutoFrCollector(raw);
    if (input.onPaperChecklist(disk) || absent.has(disk)) continue;
    if (input.hasFrArt(disk)) continue;
    out.add(disk);
  }
  return [...out].sort();
}

export function collectorFromNarutoPrintKey(printKey: string): string {
  const parsed = parsePrintKey(printKey);
  if (!parsed) return printKey.replace(/^naruto:/i, "");
  if (parsed.grouping) return `${parsed.number}-${parsed.grouping}`;
  if (parsed.set === "promo" && !parsed.number.endsWith("-promo")) {
    if (parseNarutoCollector(parsed.number)?.family === "promo") {
      return parsed.number;
    }
    return `${parsed.number}-promo`;
  }
  if (parsed.set === "prerelease" && !parsed.number.endsWith("-prerelease")) {
    return `${parsed.number}-prerelease`;
  }
  return parsed.number;
}

export function isNarutoPromoSurface(row: {
  printKey?: string | null;
  setCode?: string | null;
  reference?: string | null;
}): boolean {
  if ((row.printKey ?? "").includes(":promo-")) return true;
  if ((row.setCode ?? "").toLowerCase() === "promo") return true;
  return (row.reference ?? "").includes("· promo");
}

const isEnSeriesLabel = (label: string | null | undefined) =>
  EN_SERIES_LABEL.test((label ?? "").trim());

function frArtOnDisk(disk: string): boolean {
  const cardsRoot = packCardsDir(NARUTO_PACK_ID);
  const short = disk.replace(/^(ni|te|ta|cl)0+(\d)/, "$1$2");
  for (const set of [...FR_RETAIL_SETS, "promo"]) {
    for (const id of [disk, short]) {
      const dir = path.join(cardsRoot, "fr", set, id);
      if (!existsSync(dir)) continue;
      if (readdirSync(dir).some((f) => /^(art|thumb)\./i.test(f))) return true;
    }
  }
  return false;
}

function auditFrPhantoms(): Pick<
  NarutoSurfaceAudit,
  "frPhantoms" | "frPhantomLeaks"
> {
  const dir = narutoCuratedSourcesDir();
  const html = readJsonFile<{ refs?: Record<string, string[]> }>(
    path.join(dir, "carddass-html-refs.json"),
  );
  const checklist = readJsonFile<{
    absentFromPrintedChecklists?: { cards?: string[] };
  }>(path.join(dir, "carddass-fr-checklist.json"));
  const frPhantoms = narutoFrPhantoms({
    htmlRefs: Object.keys(html.refs ?? {}),
    absentFromPrinted: checklist.absentFromPrintedChecklists?.cards ?? [],
    onPaperChecklist: (disk) =>
      officialFrChecklistSetsForNumber(disk).length > 0,
    hasFrArt: frArtOnDisk,
  });
  const phantoms = new Set(frPhantoms);
  const frPhantomLeaks: string[] = [];
  for (const setId of FR_RETAIL_SETS) {
    for (const row of listNarutoSetPrints({ setId, language: "fr" })) {
      const m = /^naruto:s\d+-([a-z]+\d+)$/i.exec(row.printKey);
      if (!m || !phantoms.has(padNarutoFrCollector(m[1]!))) continue;
      frPhantomLeaks.push(`${row.printKey} ${row.reference} «${row.title}»`);
    }
  }
  return { frPhantoms, frPhantomLeaks };
}

async function auditSurfaces(): Promise<NarutoSurfaceFinding[]> {
  const findings: NarutoSurfaceFinding[] = [];
  const push = (kind: string, printKey: string, detail: string) =>
    findings.push({ kind, printKey, detail });

  const db = new DatabaseSync(packCatalogDb(NARUTO_PACK_ID), {
    readOnly: true,
  });
  try {
    const promoEu = db
      .prepare(
        `SELECT p.print_key AS printKey, p.number AS number, t.lang AS lang,
                t.full_name AS name, t.rarity AS rarity
           FROM prints p
           JOIN print_titles t ON t.print_key = p.print_key
          WHERE p.set_code = 'promo' AND t.lang IN ('fr', 'it')
          ORDER BY p.number, t.lang`,
      )
      .all() as {
      printKey: string;
      number: string;
      lang: string;
      name: string;
      rarity: string | null;
    }[];
    for (const row of promoEu) {
      if (belongsOnNarutoPromoChecklist(row.number)) continue;
      push(
        "index-unattested-promo-eu-title",
        row.printKey,
        `${row.lang} «${row.name}»`,
      );
    }
    const retailPromoRarity = db
      .prepare(
        `SELECT p.print_key AS printKey, p.set_code AS setCode,
                p.number AS number, t.full_name AS name
           FROM prints p
           JOIN print_titles t ON t.print_key = p.print_key AND t.lang = 'fr'
          WHERE p.set_code GLOB 's[1-6]'
            AND lower(coalesce(t.rarity, '')) = 'promo'`,
      )
      .all() as { printKey: string; setCode: string; name: string }[];
    for (const row of retailPromoRarity) {
      push("index-retail-rarity-promo", row.printKey, `«${row.name}»`);
    }
  } finally {
    db.close();
  }

  // Sélecteur : check-lists FR + recherches qui ont déjà fui.
  const picker = new Map<
    string,
    ReturnType<typeof listNarutoSetPrints>[number]
  >();
  for (const setId of FR_CHECKLIST_SETS) {
    for (const row of listNarutoSetPrints({ setId, language: "fr" })) {
      picker.set(row.printKey, row);
    }
  }
  for (const q of LEAK_PRONE_QUERIES) {
    for (const row of searchNarutoPrints(q, { language: "fr", limit: 100 })) {
      picker.set(row.printKey, row);
    }
  }
  for (const row of picker.values()) {
    const pk = row.printKey ?? "";
    if (
      isNarutoPromoSurface(row) &&
      !belongsOnNarutoPromoChecklist(collectorFromNarutoPrintKey(pk))
    ) {
      push("picker-unattested-promo", pk, `ref=${row.reference}`);
    }
    if (!/^naruto:s[1-6]-/.test(pk)) continue;
    if (
      (row.reference ?? "").includes("promo") ||
      (row.setLabel ?? "").toLowerCase().includes("promo")
    ) {
      push("picker-retail-promo-label", pk, `ref=${row.reference}`);
    }
    if (isEnSeriesLabel(row.setLabel)) {
      push("picker-en-set-label", pk, `label=${row.setLabel}`);
    }
  }

  for (const setId of FR_CHECKLIST_SETS) {
    for (const row of listNarutoSetPrints({ setId, language: "fr" })) {
      const pk = row.printKey ?? "";
      if (setId === "promo") {
        if (!belongsOnNarutoPromoChecklist(collectorFromNarutoPrintKey(pk))) {
          push("checklist-promo-unattested", pk, `ref=${row.reference}`);
        }
        continue;
      }
      if ((row.setCode ?? "").toLowerCase() !== setId) {
        push(
          "checklist-setcode-mismatch",
          pk,
          `${setId} ≠ ${row.setCode ?? "∅"}`,
        );
      }
      if ((row.reference ?? "").includes("· promo")) {
        push("checklist-retail-promo-ref", pk, `ref=${row.reference}`);
      }
      if ((row.setLabel ?? "").toLowerCase().includes("promo")) {
        push("checklist-retail-promo-label", pk, `label=${row.setLabel}`);
      }
      if (isEnSeriesLabel(row.setLabel)) {
        push("checklist-en-set-label", pk, `label=${row.setLabel}`);
      }
    }
  }

  // Tuiles FR de l'admin (catalogue).
  const { listCatalogueCards } = await import("@/lib/admin/catalogueCards");
  for (let offset = 0; ; offset += 1000) {
    const page = await listCatalogueCards({
      pack: "naruto/carddass",
      preferLang: "fr",
      locales: "preferred",
      offset,
      limit: 1000,
    });
    for (const row of page.cards) {
      const pk = row.printKey ?? "";
      const card = row.card ?? "";
      const isPromo =
        (row.set ?? "").toLowerCase() === "promo" ||
        card.includes("-promo") ||
        card.includes("-cdf") ||
        pk.includes(":promo-");
      if (isPromo && !belongsOnNarutoPromoChecklist(card)) {
        push("admin-unattested-promo-tile", pk, `card=${card}`);
      }
      if (
        /^naruto:s[1-6]-/.test(pk) &&
        ((row.label ?? "").includes("promo") ||
          (row.rarity ?? "").toLowerCase() === "promo")
      ) {
        push("admin-retail-promo-label", pk, `label=${row.label}`);
      }
      if (isEnSeriesLabel(row.label)) {
        push("admin-en-set-label", pk, `label=${row.label}`);
      }
    }
    if (page.cards.length < 1000 || offset + 1000 >= page.total) break;
  }

  // Fiche : une promo non attestée se résout, mais sans libellé promo.
  const unattested = new Set(
    findings
      .filter((f) => f.kind === "index-unattested-promo-eu-title")
      .map((f) => f.printKey),
  );
  for (const printKey of unattested) {
    const looked = lookupNarutoPrint(printKey, { language: "fr" });
    if (
      looked &&
      ((looked.setLabel ?? "").includes("Promo") ||
        (looked.reference ?? "").includes("· promo"))
    ) {
      push(
        "item-unattested-promo-still-labeled",
        printKey,
        `ref=${looked.reference}`,
      );
    }
  }
  return findings;
}

export async function auditNarutoSurfaces(): Promise<NarutoSurfaceAudit> {
  return { ...auditFrPhantoms(), findings: await auditSurfaces() };
}

const SAMPLES = 5;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function narutoSurfaceAuditLines(audit: NarutoSurfaceAudit): string[] {
  const phantoms = audit.frPhantoms.length;
  const leaks = audit.frPhantomLeaks.length;
  const phantomPart =
    phantoms === 0
      ? "0 numéro fantôme"
      : `${plural(phantoms, "numéro fantôme", "numéros fantômes")} (${
          leaks === 0 ? "aucun" : leaks
        } dans les check-lists)`;
  const count = audit.findings.length;
  const findingPart =
    count === 0 ? "aucun constat" : plural(count, "constat", "constats");
  const lines = [
    `── contrôle des surfaces FR : ${phantomPart}, ${findingPart}`,
  ];
  if (phantoms) {
    lines.push(`   numéros fantômes : ${audit.frPhantoms.join(", ")}`);
  }
  if (leaks) {
    lines.push(
      `   fuites dans les check-lists FR (${leaks}) : ${audit.frPhantomLeaks.join(" ; ")}`,
    );
  }
  const byKind = new Map<string, NarutoSurfaceFinding[]>();
  for (const finding of audit.findings) {
    byKind.set(finding.kind, [...(byKind.get(finding.kind) ?? []), finding]);
  }
  for (const [kind, list] of [...byKind].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const samples = list
      .slice(0, SAMPLES)
      .map((f) => `${f.printKey} ${f.detail}`);
    const more = list.length > SAMPLES ? ` ; … +${list.length - SAMPLES}` : "";
    lines.push(`   ${kind} (${list.length}) : ${samples.join(" ; ")}${more}`);
  }
  return lines;
}
