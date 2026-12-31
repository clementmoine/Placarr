/**
 * Moisson dbzcollection.fr — Dragon Ball Cartes À Jouer Et À Collectionner (Bandai France 2005-2009).
 *
 * Page série : `shared/dbzcollection/site`. Ici : 12 parts (idc=1), HD h3000,
 * stats TCG et groupings pouvoir caché tirés des fiches 2v2 archivées
 * (`harvest/dbzcollectionArchive`), install prints + scellés.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { packCardsDir, packStagingDir } from "@/lib/packPaths";
import type {
  LocalPrintsIndex,
  LocalPrintWrite,
} from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  catalogArtefactIsFresh,
  declaredSourceHash,
  packCatalogIngestLedgerPath,
  readCatalogIngestLedger,
  recordCatalogPromoteAndPurgeStaging,
} from "@/providers/shared/catalogIngestLedger";
import {
  downloadDbzcImage,
  loadDbzcListingHtml,
} from "@/providers/dragonball/shared/dbzcollection/site";
import type { SealedKind } from "@/providers/shared/sealedProducts/kinds";
import {
  writeLocalSealedProducts,
  type LocalSealedWrite,
} from "@/providers/shared/sealedProducts/localWrite";
import { sealedSlugHostId } from "@/providers/shared/sealedProducts/rewrite";

import { DBS_JCC_PACK_ID } from "../pack";
import {
  dbzcAbsoluteUrl,
  dbzcSerieUrl,
  parseDbzcollectionListing,
  type DbzcCardDetail,
  type DbzcCardTile,
} from "../parse/dbzcollection";
import { DBZCOLLECTION_JCC, DBZCOLLECTION_SUPER } from "../sources/declared";
import { dbzcDetailForTile } from "../harvest/dbzcollectionArchive";
import pinnedGroupingsLedger from "../curated/sources/dbzcollection-groupings.json";
import {
  buildDbsjccCanonicalMap,
  preferredFaceFile,
  resolveCanonicalForListing,
} from "../canonicalPrint";
import {
  formatDbsjccCollectorReference,
  normalizeGrouping,
  parseDbsjccNumber,
} from "../printKey";
import { foldMarks } from "@/lib/text/fold";
import { enabledDbzcSets } from "@/providers/dragonball/shared/dbzcollection";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { printCardFolder } from "@/core/identify/printKey";
import { sleep } from "@/lib/async";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const STAGING_FOLDER = "dbzcollection";
const SOURCE_ID = "dbzcollection";
const ARTEFACT_ID = "jcc:dbzcollection";
const SUPER_ARTEFACT_ID = "jcc:dbzcollection-super";
const DELAY_MS = 60;

export type DbzcSetSpec = {
  ids: string;
  setCode: string;
  label: string;
  listingPath: string;
  expectedCards?: number;
  cardsPerBooster?: number;
  cardsPerStarter?: number;
  releaseDate?: string;
  note?: string;
};

export type DbzcLedger = {
  source: string;
  sourceId: string;
  lang: string;
  origin: string;
  collectionIdc: string;
  collectionName?: string;
  period?: string;
  publisher?: string;
  dimensions?: string;
  note?: string;
  sets: DbzcSetSpec[];
};

export function readDbzcollectionLedger(): DbzcLedger {
  return DBZCOLLECTION_JCC;
}

export function readDbzcollectionSuperLedger(): DbzcLedger {
  return DBZCOLLECTION_SUPER;
}

export function dbzcollectionStagingDir(): string {
  return path.join(packStagingDir(DBS_JCC_PACK_ID), STAGING_FOLDER);
}

/** Empreinte des séries déclarées : survit à la purge du staging. */
export function jccDbzcollectionContentHash(): string {
  return declaredSourceHash(DBZCOLLECTION_JCC);
}

export function jccDbzcollectionSuperContentHash(): string {
  return declaredSourceHash(DBZCOLLECTION_SUPER);
}

/**
 * Reste-t-il des séries classiques, ou Super, à moissonner ? Installer les
 * classiques retire tout autre tirage : les Super sont alors relues avec elles.
 */
function pendingDbzcHarvest(): { classic: boolean; super: boolean } {
  const ledger = readCatalogIngestLedger(
    packCatalogIngestLedgerPath(DBS_JCC_PACK_ID),
  );
  const classic = !catalogArtefactIsFresh(
    ledger,
    ARTEFACT_ID,
    jccDbzcollectionContentHash(),
  );
  return {
    classic,
    super:
      classic ||
      !catalogArtefactIsFresh(
        ledger,
        SUPER_ARTEFACT_ID,
        jccDbzcollectionSuperContentHash(),
      ),
  };
}

function setStagingDir(setCode: string, root?: string): string {
  return path.join(
    root ?? dbzcollectionStagingDir(),
    setCode.trim().toLowerCase(),
  );
}

/** Slugifies a power / scouter variant descriptor into a clean grouping segment. */
export function powerToGroupingSlug(power: string): string {
  const clean = foldMarks(power.toLowerCase());
  if (clean.includes("kaio")) return "kaio";
  if (clean.includes("enfer")) return "enfer";
  if (clean.includes("main")) return "main";
  if (clean.includes("nc 7") || clean.includes("nc7")) return "nc7";
  if (clean.includes("pa 1000")) return "pa1000";
  if (clean.includes("pa 12000")) return "pa12000";
  return clean.replace(/[^a-z0-9]+/g, "");
}

function rarityToSlug(rarity: string | null): string {
  const lower = (rarity ?? "").trim().toLowerCase();
  if (lower.includes("prism")) return "prism";
  if (lower.includes("rare")) return "rare";
  if (lower.includes("holo")) return "holo";
  if (lower.includes("commune")) return "commune";
  return "";
}

/**
 * Groupings fixés par les fiches 2v2 sans archive locale (Super JCC) :
 * `curated/sources/dbzcollection-groupings.json`, cardId → grouping.
 */
export function dbzcPinnedGroupings(setCode: string): Map<string, string> {
  const code = setCode.trim().toLowerCase();
  return new Map(
    pinnedGroupingsLedger.groupings
      .filter((row) => row.setCode === code)
      .map((row) => [row.cardId, row.grouping]),
  );
}

/**
 * Attribue à chaque carte du set un `grouping` unique et déterministe.
 * Grouping épinglé (`pinned`) → repris tel quel.
 * Singleton avec pouvoir caché → grouping quand même (`-kaio` / `-main`…).
 * Doublons → pouvoir / rareté / caractéristique pour les distinguer.
 */
export function assignCardGroupings(
  cards: Array<DbzcCardTile & { detail?: DbzcCardDetail | null }>,
  pinned: ReadonlyMap<string, string> = new Map(),
): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const byNumber = new Map<
    string,
    Array<DbzcCardTile & { detail?: DbzcCardDetail | null }>
  >();

  for (const card of cards) {
    const parsed = parseDbsjccNumber(card.printed);
    const key = parsed ?? card.printed.trim().toLowerCase();
    const list = byNumber.get(key) ?? [];
    list.push(card);
    byNumber.set(key, list);
  }

  for (const [, all] of byNumber) {
    const seenSlugs = new Set<string>();
    for (const card of all) {
      const slug = pinned.get(card.cardId);
      if (!slug) continue;
      out.set(card.cardId, slug);
      seenSlugs.add(slug);
    }
    const group = all.filter((card) => !pinned.has(card.cardId));
    if (!group.length) continue;
    if (all.length === 1) {
      const card = group[0]!;
      const pc = card.detail?.pouvoirCache?.trim();
      const slug = pc ? normalizeGrouping(powerToGroupingSlug(pc)) : null;
      out.set(card.cardId, slug);
      continue;
    }

    // Duplicate numbers exist within the set
    const candidates = new Map<string, string>();

    for (const card of group) {
      const pc = card.detail?.pouvoirCache?.trim();
      const rarity = card.detail?.rarity?.trim() || card.rarityTile;
      const char = card.detail?.characteristics?.trim();

      let slug = pc ? powerToGroupingSlug(pc) : "";
      if (!slug || seenSlugs.has(slug)) {
        const rSlug = rarityToSlug(rarity);
        const combined = slug ? `${slug}${rSlug}` : rSlug;
        slug = combined;
      }
      if (!slug || seenSlugs.has(slug)) {
        const cSlug = char ? char.toLowerCase().replace(/[^a-z0-9]+/g, "") : "";
        slug = slug ? `${slug}${cSlug}` : cSlug;
      }

      // Final fallback if collision still occurs
      let finalSlug = normalizeGrouping(slug || `v${card.cardId}`);
      let counter = 1;
      while (!finalSlug || seenSlugs.has(finalSlug)) {
        counter += 1;
        finalSlug = normalizeGrouping(`${slug || "v"}${counter}`);
      }

      seenSlugs.add(finalSlug!);
      candidates.set(card.cardId, finalSlug);
    }

    for (const [cardId, slug] of candidates) {
      out.set(cardId, slug);
    }
  }

  return out;
}

export function cardFolderName(
  number: string,
  grouping: string | null,
): string {
  const num = number.trim().toLowerCase();
  return printCardFolder(num, grouping);
}

function packSlug(setCode: string, label: string, packId: string): string {
  const base = setCode.trim().toLowerCase();
  const slug = foldMarks(label.trim().toLowerCase())
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base}-${slug || "pack"}-${packId}`;
}

function packKind(label: string): { kind: SealedKind; category: string } {
  const lower = label.trim().toLowerCase();
  if (lower === "booster") return { kind: "booster", category: "booster" };
  if (lower.includes("booster box") || lower === "boosterbox") {
    return { kind: "display", category: "booster-box" };
  }
  if (lower.includes("starter box")) {
    return { kind: "display", category: "starter-box" };
  }
  if (lower.includes("starter"))
    return { kind: "deck", category: "starter-deck" };
  if (lower.includes("box"))
    return { kind: "collector_box", category: "tin-box" };
  if (lower.includes("scouter") || lower.includes("tecteur")) {
    return { kind: "ephemera", category: "scouter" };
  }
  if (lower.includes("poster")) {
    return { kind: "ephemera", category: "poster" };
  }
  return { kind: "ephemera", category: "sealed" };
}

export type DbzcHarvest = {
  sets: number;
  cards: number;
  packs: number;
  ok: number;
  skip: number;
  fail: number;
};

export async function harvestSet(
  set: DbzcSetSpec,
  ledger: DbzcLedger,
  opts: { force?: boolean; stagingRoot?: string },
): Promise<{
  cards: number;
  packs: number;
  ok: number;
  skip: number;
  fail: number;
}> {
  const staging = setStagingDir(set.setCode, opts.stagingRoot);
  mkdirSync(staging, { recursive: true });
  const idc = ledger.collectionIdc;
  const listingUrl = dbzcSerieUrl(set.ids);
  // `listing.html` = capture du site 2v2 : gardée telle quelle.
  const listingDest = path.join(staging, "serie.html");
  const html = await loadDbzcListingHtml({
    listingUrl,
    dest: listingDest,
    force: opts.force,
    delayMs: DELAY_MS,
  });
  if (!html) return { cards: 0, packs: 0, ok: 0, skip: 0, fail: 1 };

  const parsed = parseDbzcollectionListing(html);

  // 1. Fiche de chaque carte : page série + archive 2v2 (stats TCG).
  const cardsWithDetails: Array<
    DbzcCardTile & { detail?: DbzcCardDetail | null }
  > = parsed.cards.map((card) => ({
    ...card,
    detail: dbzcDetailForTile(set.setCode, card, {
      ownCache: path.join(staging, `detail_${card.cardId}.json`),
    }),
  }));

  // 2. Assign unique grouping to duplicate card numbers
  const groupings = assignCardGroupings(
    cardsWithDetails,
    dbzcPinnedGroupings(set.setCode),
  );

  // 3. Write cards manifest
  writeJsonFile(path.join(staging, "cards.json"), {
    setCode: set.setCode,
    ids: set.ids,
    idc,
    lang: "fr",
    listingUrl,
    cards: cardsWithDetails.map((c) => ({
      cardId: c.cardId,
      printed: c.printed,
      normalizedNumber: parseDbsjccNumber(c.printed),
      grouping: groupings.get(c.cardId) ?? null,
      name: c.detail?.name ?? null,
      rarity: c.detail?.rarity ?? c.rarityTile,
      pouvoirCache: c.detail?.pouvoirCache ?? null,
    })),
    packs: parsed.packs,
    harvestedAt: new Date().toISOString(),
  });

  let ok = 0;
  let skip = 0;
  let fail = 0;

  // 4. Download images and write per-card manifest
  for (const card of cardsWithDetails) {
    const normalizedNumber =
      parseDbsjccNumber(card.printed) ?? card.printed.trim().toLowerCase();
    const grouping = groupings.get(card.cardId) ?? null;
    const folder = cardFolderName(normalizedNumber, grouping);
    const dest = path.join(staging, `${folder}.jpg`);
    const manifestDest = path.join(staging, `${folder}.json`);

    const hasFace = existsSync(dest);
    if (!opts.force && hasFace && existsSync(manifestDest)) {
      skip += 1;
      continue;
    }

    let buf: Buffer | null = null;
    let chosenFacePath = card.hdFacePath;

    if (opts.force || !hasFace) {
      // Try HD version first
      buf = await downloadDbzcImage(
        dbzcAbsoluteUrl(card.hdFacePath),
        listingUrl,
      );
      if (!buf) {
        // Fallback to standard 400px version
        chosenFacePath = card.facePath;
        buf = await downloadDbzcImage(
          dbzcAbsoluteUrl(card.facePath),
          listingUrl,
        );
      }
      if (!buf) {
        fail += 1;
        continue;
      }
      writeFileSync(dest, buf);
      await sleep(DELAY_MS);
    }

    const characterName = card.detail?.name?.trim() || "";
    const rarity = card.detail?.rarity?.trim() || card.rarityTile;
    const pouvoirCache = card.detail?.pouvoirCache?.trim() || null;
    const title = characterName
      ? characterName
      : formatDbsjccCollectorReference(set.setCode, card.printed);

    writeJsonFile(manifestDest, {
      setCode: set.setCode,
      lang: "fr",
      cardId: card.cardId,
      printed: card.printed,
      normalizedNumber,
      grouping,
      rarity,
      name: characterName || null,
      title,
      cost: card.detail?.cost ?? null,
      characteristics: card.detail?.characteristics ?? null,
      power: card.detail?.power ?? null,
      pouvoirCache,
      nature: card.detail?.nature ?? null,
      otherInfo: card.detail?.otherInfo ?? null,
      faceUrl: dbzcAbsoluteUrl(chosenFacePath),
      listingUrl,
    });
    ok += 1;
  }

  // 5. Download packagings
  const packsDir = path.join(staging, "packs");
  mkdirSync(packsDir, { recursive: true });

  for (const pack of parsed.packs) {
    const slug = packSlug(set.setCode, pack.label, pack.packId);
    const dest = path.join(packsDir, `${slug}.jpg`);
    const packManifestDest = path.join(packsDir, `${slug}.json`);

    if (!opts.force && existsSync(dest) && existsSync(packManifestDest)) {
      skip += 1;
      continue;
    }

    let buf: Buffer | null = null;
    let chosenPath = pack.hdFacePath;

    buf = await downloadDbzcImage(dbzcAbsoluteUrl(pack.hdFacePath), listingUrl);
    if (!buf) {
      chosenPath = pack.facePath;
      buf = await downloadDbzcImage(dbzcAbsoluteUrl(pack.facePath), listingUrl);
    }

    if (!buf) {
      fail += 1;
      continue;
    }

    writeFileSync(dest, buf);
    writeJsonFile(packManifestDest, {
      setCode: set.setCode,
      lang: "fr",
      slug,
      packId: pack.packId,
      label: pack.label,
      otherInfo: pack.otherInfo,
      faceUrl: dbzcAbsoluteUrl(chosenPath),
      listingUrl,
    });
    ok += 1;
    await sleep(DELAY_MS);
  }

  return {
    cards: parsed.cards.length,
    packs: parsed.packs.length,
    ok,
    skip,
    fail,
  };
}

/**
 * Tout ce que la page série annonce est-il en staging ? Une carte manquée par
 * une panne ne doit ni quitter le catalogue ni clore la moisson.
 */
export function dbzcStagingIsComplete(
  sets: readonly DbzcSetSpec[],
  stagingRoot: string = dbzcollectionStagingDir(),
): boolean {
  return sets.every((set) => {
    const staging = setStagingDir(set.setCode, stagingRoot);
    const listing = path.join(staging, "cards.json");
    if (!existsSync(listing)) return false;
    const { cards, packs } = readJsonFile<{
      cards: {
        printed: string;
        normalizedNumber: string | null;
        grouping: string | null;
      }[];
      packs: { label: string; packId: string }[];
    }>(listing);
    const names = [
      ...cards.map((card) =>
        cardFolderName(
          card.normalizedNumber ?? card.printed.trim().toLowerCase(),
          card.grouping,
        ),
      ),
      ...packs.map((pack) =>
        path.join("packs", packSlug(set.setCode, pack.label, pack.packId)),
      ),
    ];
    return (
      cards.length > 0 &&
      names.every(
        (name) =>
          existsSync(path.join(staging, `${name}.jpg`)) &&
          existsSync(path.join(staging, `${name}.json`)),
      )
    );
  });
}

/**
 * Séries JCC classiques et Super : même staging, purgé d'un seul coup. Celles
 * déjà enregistrées comme lues n'y sont plus : on ne les attend pas.
 */
export function jccDbzcStagingIsComplete(
  argv: readonly string[] = [],
): boolean {
  const pending = pendingDbzcHarvest();
  return dbzcStagingIsComplete([
    ...(pending.classic
      ? enabledDbzcSets(readDbzcollectionLedger(), argv)
      : []),
    ...(pending.super
      ? enabledDbzcSets(readDbzcollectionSuperLedger(), argv)
      : []),
  ]);
}

/** Enregistre les deux moissons comme lues, puis purge leur staging commun. */
export function promoteJccDbzcStaging(): void {
  const common = {
    ledgerPath: packCatalogIngestLedgerPath(DBS_JCC_PACK_ID),
    stagingPath: dbzcollectionStagingDir(),
  };
  recordCatalogPromoteAndPurgeStaging({
    ...common,
    artefactId: SUPER_ARTEFACT_ID,
    contentHash: jccDbzcollectionSuperContentHash(),
    purge: false,
  });
  recordCatalogPromoteAndPurgeStaging({
    ...common,
    artefactId: ARTEFACT_ID,
    contentHash: jccDbzcollectionContentHash(),
  });
}

export async function harvestDbzcollection(
  opts: {
    force?: boolean;
    stagingDir?: string;
    argv?: readonly string[];
  } = {},
): Promise<DbzcHarvest> {
  if (!opts.force && !pendingDbzcHarvest().classic) {
    return { sets: 0, cards: 0, packs: 0, ok: 0, skip: 0, fail: 0 };
  }

  const ledger = readDbzcollectionLedger();
  const sets = enabledDbzcSets(ledger, opts.argv ?? []);
  const stagingRoot = opts.stagingDir ?? dbzcollectionStagingDir();
  mkdirSync(stagingRoot, { recursive: true });

  let cards = 0;
  let packs = 0;
  let ok = 0;
  let skip = 0;
  let fail = 0;

  for (const set of sets) {
    rawLog.info(`── dbzc ${set.setCode} — ${set.label}`);
    const report = await harvestSet(set, ledger, {
      force: opts.force,
      stagingRoot,
    });
    cards += report.cards;
    packs += report.packs;
    ok += report.ok;
    skip += report.skip;
    fail += report.fail;
    rawLog.info(
      `── dbzc ${set.setCode} — ${report.cards} carte(s), ${report.packs} SKU : ${report.ok} DL, ${report.skip} déjà là, ${report.fail} manqué${report.fail === 1 ? "" : "s"}`,
    );
  }

  return { sets: sets.length, cards, packs, ok, skip, fail };
}

/**
 * Super JCC / SJCC (dbzc idc=112) — Parts 1–6 → setCodes ss1–ss6, printed DB-###.
 */
export async function harvestDbzcollectionSuper(
  opts: {
    force?: boolean;
    stagingDir?: string;
    argv?: readonly string[];
  } = {},
): Promise<DbzcHarvest> {
  if (!opts.force && !pendingDbzcHarvest().super) {
    return { sets: 0, cards: 0, packs: 0, ok: 0, skip: 0, fail: 0 };
  }

  const ledger = readDbzcollectionSuperLedger();
  const sets = enabledDbzcSets(ledger, opts.argv ?? []);
  const stagingRoot = opts.stagingDir ?? dbzcollectionStagingDir();
  mkdirSync(stagingRoot, { recursive: true });

  let cards = 0;
  let packs = 0;
  let ok = 0;
  let skip = 0;
  let fail = 0;

  for (const set of sets) {
    rawLog.info(`── dbzc Super ${set.setCode} — ${set.label}`);
    const report = await harvestSet(set, ledger, {
      force: opts.force,
      stagingRoot,
    });
    cards += report.cards;
    packs += report.packs;
    ok += report.ok;
    skip += report.skip;
    fail += report.fail;
    rawLog.info(
      `── dbzc Super ${set.setCode} — ${report.cards} carte(s), ${report.packs} SKU : ${report.ok} DL, ${report.skip} déjà là, ${report.fail} manqué${report.fail === 1 ? "" : "s"}`,
    );
  }

  return { sets: sets.length, cards, packs, ok, skip, fail };
}

type CardManifest = {
  setCode: string;
  lang: string;
  cardId: string;
  printed: string;
  normalizedNumber: string;
  grouping: string | null;
  rarity: string | null;
  name: string | null;
  title: string;
  pouvoirCache: string | null;
  faceUrl: string;
};

function readCardManifests(staging: string): CardManifest[] {
  if (!existsSync(staging)) return [];
  const out: CardManifest[] = [];
  for (const name of readdirSync(staging)) {
    if (
      !name.endsWith(".json") ||
      name === "cards.json" ||
      name.startsWith("detail_")
    ) {
      continue;
    }
    try {
      out.push(readJsonFile<CardManifest>(path.join(staging, name)));
    } catch {
      /* skip */
    }
  }
  return out;
}

export type DbzcFaceInstall = {
  prints: number;
  titles: number;
  faces: number;
  dumps: number;
  missing: string[];
};

export function installDbzcollectionFaces(
  index: LocalPrintsIndex,
  opts: {
    stagingDir?: string;
    argv?: readonly string[];
    ledger?: DbzcLedger;
    artefactId?: string;
    contentHash?: string;
    /** When false, do not drop unrelated prints (Super JCC install). Default true. */
    prune?: boolean;
  } = {},
): DbzcFaceInstall {
  const contentHash = opts.contentHash ?? jccDbzcollectionContentHash();
  const artefactId = opts.artefactId ?? ARTEFACT_ID;
  const stagingRoot = opts.stagingDir ?? dbzcollectionStagingDir();
  if (
    !opts.stagingDir &&
    !opts.ledger &&
    !existsSync(stagingRoot) &&
    catalogArtefactIsFresh(
      readCatalogIngestLedger(packCatalogIngestLedgerPath(DBS_JCC_PACK_ID)),
      artefactId,
      contentHash,
    )
  ) {
    return { prints: 0, titles: 0, faces: 0, dumps: 0, missing: [] };
  }

  const ledger = opts.ledger ?? readDbzcollectionLedger();
  const sets = enabledDbzcSets(ledger, opts.argv ?? []);

  let dumps = 0;
  const missingList: string[] = [];
  /** Titles / rarities harvested per listing set — merged onto canonical keys. */
  type ListingMeta = {
    setCode: string;
    number: string;
    grouping: string | null;
    fullName: string;
    rarity: string | null;
    faceUrl: string;
  };
  const listings: ListingMeta[] = [];

  for (const set of sets) {
    const lang = "fr";
    const staging = setStagingDir(set.setCode, stagingRoot);
    const manifests = readCardManifests(staging);

    for (const row of manifests) {
      const folder = cardFolderName(row.normalizedNumber, row.grouping);
      const src = path.join(staging, `${folder}.jpg`);
      if (!existsSync(src)) {
        missingList.push(`${row.setCode}:${folder}`);
        continue;
      }

      const fullName =
        row.name?.trim() ||
        formatDbsjccCollectorReference(row.setCode, row.printed);

      listings.push({
        setCode: row.setCode.trim().toLowerCase(),
        number: row.normalizedNumber,
        grouping: row.grouping ?? null,
        fullName,
        rarity: row.rarity ?? null,
        faceUrl: row.faceUrl,
      });

      /*
        Dump under the listing set first — the face hash scan clusters
        identical arts across series afterwards.
      */
      const destDir = path.join(
        packCardsDir(DBS_JCC_PACK_ID),
        row.setCode.trim().toLowerCase(),
        lang,
        folder,
      );
      mkdirSync(destDir, { recursive: true });
      copyFileSync(src, path.join(destDir, `art.${SOURCE_ID}.jpg`));
      dumps += 1;
    }
  }

  const catalogue = buildDbsjccCanonicalMap();
  const printByKey = new Map<
    string,
    LocalPrintWrite & { sourceUrl: string | null }
  >();
  const assets: {
    printKey: string;
    lang: string;
    art: string;
    sourceUrl: string;
  }[] = [];

  for (const listing of listings) {
    const canonical = resolveCanonicalForListing({
      setCode: listing.setCode,
      number: listing.number,
      powerGrouping: listing.grouping,
      catalogue,
    });
    if (!canonical) {
      missingList.push(`${listing.setCode}:${listing.number}:no-canonical`);
      continue;
    }

    const cardType = canonical.number.startsWith("sp")
      ? "sp"
      : canonical.number.startsWith("db")
        ? "db"
        : "d";
    const prev = printByKey.get(canonical.printKey);
    const titles = [...(prev?.titles ?? [])];
    if (!titles.some((t) => t.lang === "fr")) {
      titles.push({
        lang: "fr",
        fullName: listing.fullName,
        rarity: listing.rarity,
      });
    } else if (listing.rarity && /holo|prism/i.test(listing.rarity)) {
      /*
        Prefer a foil rarity stamp when the same face was listed as Rare in
        one set and Holo in another — finishes read the title rarity.
      */
      const fr = titles.find((t) => t.lang === "fr");
      if (
        fr &&
        !dbsjccFinishWorthy(fr.rarity) &&
        dbsjccFinishWorthy(listing.rarity)
      ) {
        fr.rarity = listing.rarity;
      }
    }

    printByKey.set(canonical.printKey, {
      printKey: canonical.printKey,
      setCode: canonical.homeSet,
      setCodes: canonical.setCodes,
      number: canonical.number,
      cardType,
      grouping: canonical.grouping,
      sourceUrl: listing.faceUrl,
      titles,
    });
  }

  /*
    Place the preferred face under the home set + lettered card id so
    `cardDiskIdFromPrintKey` resolves.
  */
  for (const print of printByKey.values()) {
    const card = printCardFolder(print.number, print.grouping);
    const homeDir = path.join(
      packCardsDir(DBS_JCC_PACK_ID),
      "fr",
      print.setCode,
      card,
    );
    mkdirSync(homeDir, { recursive: true });
    let artName: string | null = null;
    const sourceUrl = print.sourceUrl ?? "";
    for (const setCode of print.setCodes ?? [print.setCode]) {
      const baseNum = print.number.replace(/[a-z]+$/i, "");
      const candidates = [
        path.join(packCardsDir(DBS_JCC_PACK_ID), "fr", setCode, card),
        path.join(
          packCardsDir(DBS_JCC_PACK_ID),
          "fr",
          setCode,
          printCardFolder(baseNum, print.grouping),
        ),
      ];
      for (const dir of candidates) {
        const face = preferredFaceFile(dir);
        if (!face) continue;
        artName = path.basename(face);
        if (path.resolve(dir) !== path.resolve(homeDir)) {
          copyFileSync(face, path.join(homeDir, artName));
        }
        break;
      }
      if (artName) break;
    }
    if (artName) {
      assets.push({
        printKey: print.printKey,
        lang: "fr",
        art: artName,
        sourceUrl,
      });
    }
  }

  const printRows = [...printByKey.values()];
  let prints = 0;
  let titles = 0;
  if (printRows.length) {
    const written = index.writePrints(printRows);
    prints = written.prints;
    titles = written.titles;
  }
  if (assets.length) index.writeAssets(assets);

  // Moisson incomplète : le tirage manqué reste au catalogue.
  if (opts.prune !== false && dbzcStagingIsComplete(sets, stagingRoot)) {
    const keep = new Set(printRows.map((row) => row.printKey));
    if (keep.size) index.prunePrintsExcept(keep);
  }

  return {
    prints,
    titles,
    faces: assets.length,
    dumps,
    missing: missingList,
  };
}

/** Install Super JCC (ss1–ss6 / DB-###) without pruning classic partN prints. */
export function installDbzcollectionSuperFaces(
  index: LocalPrintsIndex,
  opts: { stagingDir?: string; argv?: readonly string[] } = {},
): DbzcFaceInstall {
  return installDbzcollectionFaces(index, {
    ...opts,
    ledger: readDbzcollectionSuperLedger(),
    artefactId: SUPER_ARTEFACT_ID,
    contentHash: jccDbzcollectionSuperContentHash(),
    prune: false,
  });
}

function dbsjccFinishWorthy(rarity: string | null | undefined): boolean {
  const key = rarity?.trim().toLowerCase() ?? "";
  return key.includes("holo") || key === "prism";
}

type PackManifest = {
  setCode: string;
  lang: string;
  slug: string;
  packId: string;
  label: string;
  otherInfo: string | null;
  faceUrl: string;
  listingUrl: string;
};

/**
 * Même libellé + même set sur deux packIds dbzc = recto puis verso.
 * On garde le plus petit id comme face, l'autre devient `imageBackPath`.
 */
export function pairDbzcFaceBackPackWrites(
  products: readonly LocalSealedWrite[],
): LocalSealedWrite[] {
  const groups = new Map<string, LocalSealedWrite[]>();
  for (const product of products) {
    const key = [
      (product.setCode ?? "").trim().toLowerCase(),
      product.kind,
      product.lang.trim().toLowerCase(),
      foldMarks(product.name.trim().toLowerCase())
        .replace(/[\s—–_-]+/g, " ")
        .trim(),
    ].join("\0");
    const list = groups.get(key) ?? [];
    list.push(product);
    groups.set(key, list);
  }

  const out: LocalSealedWrite[] = [];
  for (const list of groups.values()) {
    if (list.length !== 2) {
      out.push(...list);
      continue;
    }
    const ranked = [...list].sort((a, b) => {
      const idA = sealedSlugHostId(a.slug);
      const idB = sealedSlugHostId(b.slug);
      if (idA != null && idB != null && idA !== idB) return idA - idB;
      return a.slug.localeCompare(b.slug, "en");
    });
    const front = ranked[0]!;
    const back = ranked[1]!;
    if (!front.artPath || !back.artPath) {
      out.push(...list);
      continue;
    }
    out.push({
      ...front,
      imageBackPath: front.imageBackPath ?? back.artPath,
    });
  }
  return out;
}

export function ingestDbzcollectionSealedProducts(
  opts: { stagingDir?: string; argv?: readonly string[] } = {},
): { written: number; skipped: number } {
  const contentHash = jccDbzcollectionContentHash();
  const stagingRoot = opts.stagingDir ?? dbzcollectionStagingDir();
  if (
    !opts.stagingDir &&
    !existsSync(stagingRoot) &&
    catalogArtefactIsFresh(
      readCatalogIngestLedger(packCatalogIngestLedgerPath(DBS_JCC_PACK_ID)),
      ARTEFACT_ID,
      contentHash,
    )
  ) {
    return { written: 0, skipped: 0 };
  }

  const ledger = readDbzcollectionLedger();
  const sets = enabledDbzcSets(ledger, opts.argv ?? []);
  const products: LocalSealedWrite[] = [];

  for (const set of sets) {
    const packsDir = path.join(
      setStagingDir(set.setCode, stagingRoot),
      "packs",
    );
    if (!existsSync(packsDir)) continue;

    for (const name of readdirSync(packsDir)) {
      if (!name.endsWith(".json")) continue;
      let row: PackManifest;
      try {
        row = readJsonFile<PackManifest>(path.join(packsDir, name));
      } catch {
        continue;
      }
      const artPath = path.join(packsDir, `${row.slug}.jpg`);
      if (!existsSync(artPath)) continue;

      const { kind, category } = packKind(row.label);
      // Détecteur = carte catalogue ; poster checklist = champ `poster` du deck.
      if (category === "scouter" || category === "poster") continue;
      const cardsPerPack =
        kind === "booster"
          ? (set.cardsPerBooster ?? 8)
          : kind === "deck"
            ? (set.cardsPerStarter ?? 32)
            : null;

      products.push({
        slug: row.slug,
        kind,
        category,
        name: `${set.label} — ${row.label}`,
        source: SOURCE_ID,
        setCode: set.setCode,
        lang: "fr",
        releaseDate: set.releaseDate ?? null,
        declaredCardCount: null,
        cardsPerPack,
        path: row.listingUrl || dbzcSerieUrl(set.ids),
        artPath,
      });
    }
  }

  if (!products.length) return { written: 0, skipped: 0 };
  return writeLocalSealedProducts({
    packId: DBS_JCC_PACK_ID,
    source: SOURCE_ID,
    products: pairDbzcFaceBackPackWrites(products),
  });
}
