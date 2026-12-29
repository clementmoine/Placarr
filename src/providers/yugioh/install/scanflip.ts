/**
 * Seed Yu-Gi-Oh! local catalogue from ScanFlip FR (titles + faces).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { parsePrintKey } from "@/core/identify/printKey";
import { packCardDir, packLogsDir, packStagingDir } from "@/lib/packPaths";
import { probeLocalArtBasename } from "@/providers/shared/cardCatalogue/localCatalogueFace";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";
import {
  harvestScanflipCards,
  scanflipFaceUrl,
  type ScanflipCardRow,
  type ScanflipGameSpec,
} from "@/providers/shared/scanflip/client";
import {
  hashCatalogArtefactBytes,
  packCatalogIngestLedgerPath,
  recordCatalogPromoteAndPurgeStaging,
} from "@/providers/shared/catalogIngestLedger";

import { YUGIOH_PACK_ID } from "../pack";
import {
  formatYugiohReference,
  parseYugiohPrintedCode,
  yugiohPrintKey,
} from "../printKey";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";

/** Yu-Gi-Oh! sur ScanFlip — spec passée au client partagé. */
const SCANFLIP_GAME: ScanflipGameSpec = {
  sitemap: "/sitemaps/ygo-expansions.xml",
  expansionPath: "/fr/yugioh/expansion/",
};

const LEDGER = "cards-fr.json";
const SCANFLIP_REFERER = "https://www.scanflip.fr/fr/yugioh/cards";
const SCANFLIP_ARTEFACT = "yugioh:scanflip-fr";
const SCANFLIP_ART = "art.scanflip.webp";

export function yugiohScanflipLedgerPath(): string {
  return path.join(packLogsDir(YUGIOH_PACK_ID), "scanflip", LEDGER);
}

function legacyYugiohScanflipLedgerPath(): string {
  return path.join(packStagingDir(YUGIOH_PACK_ID), "scanflip", LEDGER);
}

/**
 * Une moisson ne lit que quelques extensions : elle complète la liste connue,
 * elle ne la remplace pas. Un champ que la page ne donne plus garde sa valeur.
 */
export function mergeScanflipCards(
  known: readonly ScanflipCardRow[],
  fresh: readonly ScanflipCardRow[],
): ScanflipCardRow[] {
  const bySlug = new Map(known.map((card) => [card.slug, card]));
  for (const card of fresh) {
    const attested = Object.fromEntries(
      Object.entries(card).filter(([, value]) => value !== null),
    );
    bySlug.set(card.slug, {
      ...card,
      ...bySlug.get(card.slug),
      ...attested,
    });
  }
  return [...bySlug.values()].sort((a, b) =>
    a.code.localeCompare(b.code, "en"),
  );
}

/**
 * Séries à relire : un tirage français y attend son image, ou n'a pas de
 * rareté — une récolte de tuiles l'avait nommé d'après l'adresse de la page
 * (« maitre kyonshee »). Une série sans manque n'est jamais redemandée.
 */
export function yugiohScanflipSetsToRead(index: LocalPrintsIndex): Set<string> {
  const sets = new Set<string>();
  for (const row of index.listRowsForLanguage("fr")) {
    const set = row.setCode.toLowerCase();
    if (sets.has(set)) continue;
    if (
      !row.rarity ||
      !probeLocalArtBasename(faceDir(row.setCode, row.number), row.art)
    ) {
      sets.add(set);
    }
  }
  return sets;
}

export async function harvestYugiohScanflip(
  index: LocalPrintsIndex,
  opts: {
    /** Plafond d'extensions lues. */
    maxPages?: number;
  } = {},
): Promise<{
  cards: number;
  path: string;
  expansions: number;
  failed: number;
}> {
  const known = loadLedger();
  const sets = yugiohScanflipSetsToRead(index);
  // Sans relevé (dossier `data/` neuf), toutes les extensions sont à lire.
  const read = await harvestScanflipCards(SCANFLIP_GAME, {
    wanted: known.length ? (code) => sets.has(code) : undefined,
    limit: opts.maxPages,
  });
  const cards = mergeScanflipCards(known, read.cards);
  const out = yugiohScanflipLedgerPath();
  writeJsonFile(out, {
    source: "scanflip.fr/fr/yugioh/expansion/",
    lang: "fr",
    observed: new Date().toISOString().slice(0, 10),
    count: cards.length,
    note: "Tirages français lus sur les pages d'extension.",
    cards,
  });
  return {
    cards: cards.length,
    path: out,
    expansions: read.expansions,
    failed: read.failed,
  };
}

/** Famille du catalogue, d'après le type précis du site (`magie-continue`). */
function cardFamily(type: string | null, setCode: string): string {
  if (!type) return setCode;
  if (/^monst/i.test(type)) return "monster";
  if (/^(magi|spell)/i.test(type)) return "spell";
  if (/^(pi[eè]ge|trap)/i.test(type)) return "trap";
  return "other";
}

function loadLedger(): ScanflipCardRow[] {
  for (const p of [
    yugiohScanflipLedgerPath(),
    legacyYugiohScanflipLedgerPath(),
  ]) {
    if (!existsSync(p)) continue;
    try {
      const raw = readJsonFile<{
        cards?: ScanflipCardRow[];
      }>(p);
      const cards = raw.cards ?? [];
      if (p === legacyYugiohScanflipLedgerPath() && cards.length) {
        mkdirSync(path.dirname(yugiohScanflipLedgerPath()), {
          recursive: true,
        });
        writeFileSync(yugiohScanflipLedgerPath(), readFileSync(p));
      }
      return cards;
    } catch {
      /* try next */
    }
  }
  return [];
}

/** After install OK: durable under logs/ + purge staging scanflip/. */
export function promoteAndPurgeYugiohScanflipStaging(): {
  purged: boolean;
  contentHash: string | null;
} {
  const durable = yugiohScanflipLedgerPath();
  const legacy = legacyYugiohScanflipLedgerPath();
  if (!existsSync(durable) && existsSync(legacy)) {
    mkdirSync(path.dirname(durable), { recursive: true });
    writeFileSync(durable, readFileSync(legacy));
  }
  if (!existsSync(durable)) return { purged: false, contentHash: null };
  const contentHash = hashCatalogArtefactBytes(readFileSync(durable));
  recordCatalogPromoteAndPurgeStaging({
    ledgerPath: packCatalogIngestLedgerPath(YUGIOH_PACK_ID),
    artefactId: SCANFLIP_ARTEFACT,
    contentHash,
    stagingPath: path.join(packStagingDir(YUGIOH_PACK_ID), "scanflip"),
  });
  return { purged: true, contentHash };
}

/** Le dernier segment de l'adresse est le chemin du fichier, en base64. */
function scanflipImageFile(url: string): string {
  return Buffer.from(url.split("/").pop() ?? "", "base64url").toString();
}

/**
 * Faute de scan français, le site sert une image anglaise ou portugaise : son
 * dossier (`cards/en (monde)`, `fallback-cards-images`) le dit.
 */
export function isFrenchScanflipImage(url: string): boolean {
  return scanflipImageFile(url).includes("/cards/fr%20(");
}

/** `frsp1` → `sp1`, `f001` → `1`, `ENO38` → `o38` : le numéro sans sa langue. */
function numberWithoutLanguage(number: string): string {
  return number
    .toLowerCase()
    .replace(/^(fr|en|f|e)(?=[a-z0-9])/, "")
    .replace(/0+(?=\d)/, "");
}

/**
 * Tirage d'où vient le scan, quand le site montre une réédition à la place de
 * cette carte : le nom du fichier porte le code de la carte photographiée.
 * `null` : c'est bien la sienne, ou l'adresse ne le dit pas.
 */
export function scanflipFaceDonor(
  printKey: string,
  sourceUrl: string | null | undefined,
): string | null {
  if (!sourceUrl || !isFrenchScanflipImage(sourceUrl)) return null;
  const file = scanflipImageFile(sourceUrl).split("?")[0]!.split("/").pop()!;
  const donor = /^([a-z0-9]+)-([a-z]*\d+)/i.exec(file);
  const own = parsePrintKey(printKey);
  if (!donor || !own) return null;
  const set = donor[1]!.toLowerCase();
  if (
    set === own.set &&
    numberWithoutLanguage(donor[2]!) === numberWithoutLanguage(own.number)
  ) {
    return null;
  }
  return yugiohPrintKey(set, donor[2]!);
}

function faceDir(set: string, card: string): string {
  return packCardDir(YUGIOH_PACK_ID, { set, lang: "fr", card });
}

export async function installYugiohScanflip(
  index: LocalPrintsIndex,
  opts: {
    downloadFaces?: boolean;
    limit?: number;
    /** Couture de test. */
    fetchImage?: (url: string) => Promise<Buffer | null>;
  } = {},
): Promise<{ prints: number; titles: number; faces: number }> {
  let cards = loadLedger();
  if (opts.limit && opts.limit > 0) cards = cards.slice(0, opts.limit);

  const batch = createPrintInstallBatch(index);
  const installFace = (
    printKey: string,
    set: string,
    number: string,
    url: string,
  ) =>
    batch.installFace({
      printKey,
      lang: "fr",
      destDir: faceDir(set, number),
      artName: SCANFLIP_ART,
      url,
      webpQuality: 85,
      referer: SCANFLIP_REFERER,
      fetchImage: opts.fetchImage,
    });

  for (const card of cards) {
    const parsed = parseYugiohPrintedCode(card.code);
    // Une extension française range parfois une carte anglaise (`EP1-EN000`).
    if (!parsed || /^en/i.test(parsed.number)) continue;
    const printKey = yugiohPrintKey(parsed.set, parsed.number);
    if (!printKey) continue;

    const fullName = card.version?.trim()
      ? `${card.name.trim()} — ${card.version.trim()}`
      : card.name.trim();

    batch.addPrint({
      printKey,
      setCode: parsed.set,
      number: parsed.number,
      cardType: cardFamily(card.generalType, parsed.set),
      titles: [
        {
          lang: "fr",
          fullName:
            fullName || formatYugiohReference(parsed.set, parsed.number),
          rarity: card.rarityName ?? card.rarityCode,
        },
      ],
    });

    const faceUrl = scanflipFaceUrl(card);
    if (opts.downloadFaces === false || !faceUrl) continue;
    if (!isFrenchScanflipImage(faceUrl)) continue;

    await installFace(printKey, parsed.set, parsed.number, faceUrl);
  }

  // Une face notée dans l'index a été écrite un jour. Si son fichier a disparu,
  // son adresse suffit à le refaire : la liste du site ne la redonne plus.
  if (opts.downloadFaces !== false) {
    const lost = index
      .listRowsForLanguage("fr")
      .filter(
        (row) =>
          row.art === SCANFLIP_ART &&
          row.sourceUrl != null &&
          isFrenchScanflipImage(row.sourceUrl) &&
          !existsSync(
            path.join(faceDir(row.setCode, row.number), SCANFLIP_ART),
          ),
      );
    for (const row of opts.limit ? lost.slice(0, opts.limit) : lost) {
      await installFace(row.printKey, row.setCode, row.number, row.sourceUrl!);
    }
  }

  return batch.commit();
}

/**
 * ScanFlip CDN URLs — catalogue identity is sqlite; no cards-index patch.
 */
export function applyYugiohScanflipArtUrls(): { patched: number } {
  return { patched: 0 };
}
