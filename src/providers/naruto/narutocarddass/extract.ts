/**
 * Naruto Carddass pack extract — Catalogue Sync / worker (in-process).
 *
 * Catalogue: data/naruto/carddass/cards/{lang}/{set}/{ni0001|n0001}/
 * Curated tree: src/providers/naruto/narutocarddass/curated/cards/
 * Steps: scrape → reconstruct → index → products → thumbs → checklist → known → sources
 * (resume via --skip / --only from the admin extract plan).
 */
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import "dotenv/config";

import { logCatalogueCheckpoint } from "@/lib/admin/catalogueExtractCheckpoint";
import { runNarutoChecklist } from "./pipeline/coverage";
import { runNarutoSources } from "./pipeline/coverage";
import { runNarutoFixThumbs } from "./pipeline";
import { ensureNarutoCuratedAssets } from "./install/curated";
import { runNarutoKnownCards } from "./identity";
import { scrapeNarutoEnCards } from "./scrape/bandai";
import { scrapeNarutoJpCards } from "./scrape/bandai";
import { scrapeNarutoCards } from "./scrape/scrapeCards";
import { scrapeNarutoColekaCarddassFrCards } from "./scrape/coleka";
import { scrapeNarutoColekaS6ItCards } from "./scrape/coleka";
import {
  scrapeNarutoColekaSagesLegacyCards,
  scrapeNarutoColekaStorm3Cards,
} from "./scrape/coleka";
import { scrapeNarutoStorm3Cards } from "./scrape/marketplace";
import { scrapeCardgameclubItFaces } from "./scrape/cardgameclub";
import { scrapePrimegameIt } from "./scrape/primegame";
import { scrapeGoatEnCcgTitles } from "./scrape/goat";
import { scrapeNarutoCardsCaTitles } from "./scrape/narutocardsCa";
import { scrapeNarutoCardsNetTitles } from "./scrape/narutocardsNet";
import { scrapeCollectorsCometTitles } from "./scrape/collectorsComet";
import { scrapeNarutoZabuzaPromo } from "./scrape/zabuza";
import { scrapeNikitaNrtCards } from "./scrape/nikitaNrt";
import { scrapeHinokunian } from "./scrape/hinokunian";
import { scrapeSurugaCarddassCards } from "./scrape/marketplace";
import { scrapeNarutoChitoroshopCards } from "./scrape/marketplace";
import { scrapeUltrajeuxS5Holes } from "./scrape/marketplace";
import { scrapeVintageNarutoCcgFaces } from "./scrape/vintage";
import {
  installCarddasDoubleIllustrationFaces,
  installCarddasJpStagingFaces,
  installEbayFaces,
  installGoatLocalePromoFaces,
  installLeboncoinFaces,
  installNarutoCcgDriveCardBack,
  installNarutoCcgDriveFaces,
  installNarutoCcgDriveFansetFallbacks,
  installRakutenFaces,
  installSlabzFaces,
  installTvTokyoFaces,
} from "./install/faces";
import { NARUTO_PACK_ID } from "./identity";
import { harvestGgArchivePrices } from "@/providers/naruto/shared/gg/ggArchiveHarvest";
import { scrapeNarutoCardGameGgCards } from "./scrape/narutocardgameGg";
import { harvestSurugaCarddassPrices } from "./harvest/surugaPrices";
import { harvestCarddasVol1Faces } from "./harvest";
import { probeSurugaVol1Listings } from "./pipeline/suruga";
import { probeSurugaMissingVol1 } from "./pipeline/suruga";
import {
  harvestNarutoCcgDriveStaging,
  harvestNarutoProductPackshots,
  driveStagingHubFileCount,
  driveStagingHubPopulated,
} from "./harvest";
import { ingestNarutoCcgDriveLocalExport } from "./pipeline/drive";
import { readNarutoCarddassSyncedSource } from "./syncedSources";
import {
  installCardgameclubPackshots,
  installEbayPackshots,
  installGoatPackshots,
  installGradedcardcenterPackshots,
  installKinkaiPackshots,
  installMicromaniaPackshots,
  installFnacPackshots,
  installLeboncoinPackshots,
  installMangaSanctuaryPackshots,
  installMartinaPackshots,
  installScifiUniversePackshots,
  installSunnystorePackshots,
  installTrictracPackshots,
  installVintedPackshots,
} from "./install/packshots";
import { scrapeNarutoColekaUsPromoCards } from "./sources/promos";
import { scrapeAvalonNarutoFaces } from "./scrape/marketplace";
import { writeNarutoCompleteness } from "./pipeline/coverage";
import { scrapeFrilNarutoFaces } from "./scrape/marketplace";
import {
  scrapeNikitaCardlistFacts,
  scrapeNikitaShippudenFaces,
} from "./scrape/nikita";
import { installVialudibundaPackshots } from "./install/packshots";
import { ingestNarutoSealedProducts } from "./sealed";
import {
  catalogueArgList,
  catalogueArgValue,
  selectCatalogueSteps,
} from "@/providers/shared/cardCatalogue/catalogueSteps";
import { readEnv } from "@/lib/env";
import { packCardsDir, packCatalogDb } from "@/lib/packPaths";
import { runDueCrawl } from "@/providers/shared/crawlCadence";
import { createSourceAttempts } from "@/providers/shared/sourceAttempts";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const driveLedger = readNarutoCarddassSyncedSource("naruto-ccg-drive.json");

const STEPS = [
  "scrape",
  "reconstruct",
  // Checklists officielles EN / JP depuis la Wayback (cache staging, donc
  // aussi en --offline) — avant `index`, qui en fusionne les titres.
  "checklists",
  "index",
  "products",
  "thumbs",
  "checklist",
  "known",
  "sources",
  "documents",
] as const;
type Step = (typeof STEPS)[number];

const ONLINE: ReadonlySet<Step> = new Set<Step>(["scrape", "checklist"]);
/** Not part of a normal pack build — regenerate curated ledgers on demand. */
const OFF_BY_DEFAULT: ReadonlySet<Step> = new Set<Step>(["sources"]);

function unknown(list: string[]): string[] {
  return list.filter((s) => !(STEPS as readonly string[]).includes(s));
}

/** Which steps to run, from --only / --skip / --offline. */
export function selectSteps(argv: readonly string[]): Step[] {
  return selectCatalogueSteps(argv, STEPS, {
    online: ONLINE,
    offByDefault: OFF_BY_DEFAULT,
  });
}

type ScrapeOptions = {
  force: boolean;
  cdxOnly: boolean;
  cardsOnly: boolean;
  limit?: number;
  concurrency?: number;
  delayMs?: number;
};

/** Miroir officiel japonais (Wayback) et faces du volume 1. */
async function scrapeJapaneseCarddass(shared: ScrapeOptions): Promise<void> {
  await scrapeNarutoJpCards(shared);
  if (shared.cdxOnly) return;
  await harvestCarddasVol1Faces({
    force: shared.force,
    delayMs: shared.delayMs,
    limit: shared.limit,
  });
}

/** Faces japonaises de naruto-card.jp, rangées d'après l'index du pack. */
async function installNarutocardjpCarddass(
  shared: ScrapeOptions,
): Promise<void> {
  const { harvestNarutocardjpFaces, installNarutocardjpFaces } =
    await import("@/providers/naruto/shared/narutocardjp/harvest");
  const { narutoDiskCardId, mintNarutoPrintKey } = await import("./identity");
  const { DatabaseSync } = await import("node:sqlite");
  const harvested = await harvestNarutocardjpFaces({
    packId: NARUTO_PACK_ID,
    line: "carddass-ja",
  });
  rawLog.info(
    `── naruto-card.jp Carddass JA — ${harvested.hits} faces → ${harvested.path}`,
  );
  const catalogPath = packCatalogDb(NARUTO_PACK_ID);
  const catalog = existsSync(catalogPath)
    ? new DatabaseSync(catalogPath, { readOnly: true })
    : null;
  try {
    const lookup = catalog?.prepare(
      "SELECT print_key, set_code FROM prints WHERE number = ? ORDER BY set_code LIMIT 8",
    );
    const installed = await installNarutocardjpFaces({
      packId: NARUTO_PACK_ID,
      line: "carddass-ja",
      force: shared.force,
      resolveDest: (hit) => {
        if (!hit.family || !hit.number) return null;
        const card = narutoDiskCardId(`${hit.family}${hit.number}`);
        if (!card) return null;
        const rows = (lookup?.all(card) ?? []) as Array<{
          print_key: string;
          set_code: string;
        }>;
        const preferred =
          rows.find((row) => /^s\d+$/i.test(row.set_code)) ?? rows[0];
        if (preferred) {
          return {
            set: preferred.set_code,
            lang: "ja",
            card,
            printKey: preferred.print_key,
          };
        }
        // Hors index : le dossier où la carte est déjà posée.
        const jaRoot = path.join(packCardsDir(NARUTO_PACK_ID), "ja");
        if (!existsSync(jaRoot)) return null;
        for (const set of readdirSync(jaRoot)) {
          if (!existsSync(path.join(jaRoot, set, card))) continue;
          const printKey = mintNarutoPrintKey(card, set);
          if (printKey) return { set, lang: "ja", card, printKey };
        }
        return null;
      },
    });
    rawLog.info(
      `── naruto-card.jp Carddass JA install — ${installed.written} écrites, ${installed.skipped} skip, ${installed.failed} fail`,
    );
  } finally {
    catalog?.close();
  }
}

/** Série 6 italienne (Rivalità) : Coleka, CardGameClub, Primegame, eBay. */
async function scrapeItalianCarddass(shared: ScrapeOptions): Promise<void> {
  await scrapeNarutoColekaS6ItCards(shared);
  await scrapeCardgameclubItFaces({
    force: shared.force,
    delayMs: shared.delayMs,
    limit: shared.limit,
    redownloadOnly: true,
  });
  await scrapePrimegameIt({
    force: shared.force,
    delayMs: shared.delayMs,
    limit: shared.limit,
    faces: true,
  });
  const ebayIt = await installEbayFaces({ force: shared.force });
  rawLog.info(
    `── eBay IT faces : ${ebayIt.written.length} écrits, ${ebayIt.skipped.length} sautés, ${ebayIt.failed.length} échecs`,
  );
}

/**
 * Éditions japonaise et italienne : relevées par la Sync ordinaire, une fois
 * par mois au plus (des centaines de pages d'archives).
 */
async function runDueLocaleCrawls(shared: ScrapeOptions): Promise<void> {
  const attempts = createSourceAttempts();
  const due = (source: string, run: () => Promise<void>) =>
    runDueCrawl(attempts, {
      packId: NARUTO_PACK_ID,
      source,
      force: shared.force,
      run,
    });
  await due("Carddass JA (carddas.com)", () => scrapeJapaneseCarddass(shared));
  if (existsSync(packCatalogDb(NARUTO_PACK_ID))) {
    await due("Carddass JA (naruto-card.jp)", () =>
      installNarutocardjpCarddass(shared),
    );
  } else {
    rawLog.info("── naruto-card.jp — après le premier index (Sync suivante)");
  }
  await due("Carddass IT (série 6)", () => scrapeItalianCarddass(shared));
}

async function runScrape(argv: readonly string[]): Promise<void> {
  const shared = {
    force: argv.includes("--force"),
    cdxOnly: argv.includes("--cdx-only"),
    cardsOnly: argv.includes("--cards-only"),
    limit: catalogueArgValue(argv, "--limit")
      ? Number(catalogueArgValue(argv, "--limit"))
      : undefined,
    concurrency: catalogueArgValue(argv, "--concurrency")
      ? Number(catalogueArgValue(argv, "--concurrency"))
      : undefined,
    delayMs: catalogueArgValue(argv, "--delay")
      ? Number(catalogueArgValue(argv, "--delay"))
      : undefined,
  };
  const asked =
    catalogueArgValue(argv, "--locale") ?? catalogueArgValue(argv, "--lang");
  const raw = asked ?? "fr";
  const locales = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const locale of locales) {
    if (locale === "fr") await scrapeNarutoCards(shared);
    else if (locale === "en") await scrapeNarutoEnCards(shared);
    else if (locale === "jap" || locale === "ja" || locale === "jp") {
      await scrapeJapaneseCarddass(shared);
      if (!shared.cdxOnly && !argv.includes("--skip-narutocardjp")) {
        await installNarutocardjpCarddass(shared);
      }
    } else if (locale === "storm3" || locale === "s28" || locale === "uns3") {
      // Storm 3 runs after this loop (not a Wayback locale).
    } else if (
      locale === "s24" ||
      locale === "sages" ||
      locale === "sageslegacy" ||
      locale === "sage"
    ) {
      // Sage's Legacy FR runs after this loop (Coleka, not Wayback).
    } else if (locale === "s6it" || locale === "ita" || locale === "rivalita") {
      // Italian S6 runs after this loop (Coleka, not Wayback).
    } else if (locale === "colekafr" || locale === "coleka-fr") {
      // French Carddass Coleka leaves run after this loop.
    } else if (locale === "ultrajeux") {
      // S5 hole JPEGs run after this loop.
    } else if (locale === "drive" || locale === "drive-enhanced") {
      // Drive Enhanced runs after this loop.
    } else if (
      locale === "uspromos" ||
      locale === "us-promos" ||
      locale === "coleka-us-promos"
    ) {
      // Coleka EN CCG promos run after this loop.
    } else {
      throw new Error(
        `Unknown --locale ${locale} (expected fr | en | jap | storm3 | s24 | s6it | colekafr | ultrajeux | drive | uspromos).`,
      );
    }
  }
  if (!argv.includes("--cdx-only")) {
    const wayback = locales.some((locale) =>
      ["fr", "en", "jap", "ja", "jp"].includes(locale),
    );
    const storm3 = locales.some((locale) =>
      ["storm3", "s28", "uns3"].includes(locale),
    );
    const sages = locales.some((locale) =>
      ["s24", "sages", "sageslegacy", "sage"].includes(locale),
    );
    const s6it = locales.some((locale) =>
      ["s6it", "ita", "rivalita"].includes(locale),
    );
    const colekafr = locales.some((locale) =>
      ["colekafr", "coleka-fr"].includes(locale),
    );
    const ultrajeux = locales.some((locale) => locale === "ultrajeux");
    const drive = locales.some((locale) =>
      ["drive", "drive-enhanced"].includes(locale),
    );
    const uspromos = locales.some((locale) =>
      ["uspromos", "us-promos", "coleka-us-promos"].includes(locale),
    );
    // Default `--locale fr` still finishes Storm 3 after Wayback (pas l'IT).
    if (wayback || storm3) {
      await scrapeNarutoStorm3Cards(shared);
      await scrapeNarutoColekaStorm3Cards(shared);
    }
    if (wayback || sages) {
      await scrapeNarutoColekaSagesLegacyCards(shared);
    }
    // IT (Rivalità / CardGameClub / Primegame / eBay) — opt-in `--locale s6it|ita`.
    if (s6it) await scrapeItalianCarddass(shared);
    if (wayback || colekafr) {
      await scrapeNarutoColekaCarddassFrCards(shared);
    }
    if (wayback || ultrajeux) {
      await scrapeUltrajeuxS5Holes({ force: shared.force });
    }
    if (wayback || storm3) {
      await scrapeGoatEnCcgTitles({
        force: shared.force,
        delayMs: shared.delayMs,
        concurrency: shared.concurrency,
        limit: shared.limit,
      });
      await scrapeNarutoCardsCaTitles({
        force: shared.force,
        delayMs: shared.delayMs,
      });
      await scrapeNarutoCardsNetTitles({
        force: shared.force,
      });
      await scrapeCollectorsCometTitles({
        force: shared.force,
        delayMs: shared.delayMs,
      });
      await scrapeVintageNarutoCcgFaces({
        force: shared.force,
        delayMs: shared.delayMs,
        concurrency: shared.concurrency,
        limit: shared.limit,
      });
      await scrapeNarutoCardGameGgCards({
        force: shared.force,
        delayMs: shared.delayMs,
        limit: shared.limit,
      });
      try {
        const prices = await harvestGgArchivePrices({
          packId: NARUTO_PACK_ID,
          line: "classic-ccg",
        });
        rawLog.info(
          `── narutocardgame.gg classic prices — ${prices.rows} ligne(s)`,
        );
      } catch (err) {
        rawLog.warn(
          `── narutocardgame.gg prices — ${err instanceof Error ? err.message : err}`,
        );
      }
      try {
        const surugaPrices = await harvestSurugaCarddassPrices();
        rawLog.info(
          `── Suruga yen prices — ${surugaPrices.ledger.cardCount} diskId (${surugaPrices.fetched} fiches)`,
        );
      } catch (err) {
        rawLog.warn(
          `── Suruga yen prices — ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    if (wayback || uspromos) {
      await scrapeNarutoColekaUsPromoCards(shared);
    }
    if (wayback || drive) {
      const stagingOnly = argv.includes("--staging-only");
      const driveLocal =
        catalogueArgValue(argv, "--drive-local") ??
        readEnv("NARUTO_DRIVE_EXPORT_DIR");
      if (driveLocal) {
        const local = await ingestNarutoCcgDriveLocalExport({
          sourceDir: driveLocal.replace(/^~/, homedir()),
          force: shared.force,
        });
        rawLog.info(
          `── Drive local : ${local.extracted || local.skipped} fichiers dans ${local.hubRel}/ (${local.zips.length} zip)`,
        );
      } else if (!shared.force && driveStagingHubPopulated()) {
        rawLog.info(
          `── Drive hub déjà en staging (${driveStagingHubFileCount()} fichiers) — skip harvest HTTP (--force pour re-télécharger)`,
        );
      } else {
        const {
          catalogArtefactIsFresh,
          packCatalogIngestLedgerPath,
          readCatalogIngestLedger,
        } = await import("@/providers/shared/catalogIngestLedger");
        const driveContentHash = `${driveLedger.observed}|${driveLedger.folderId}`;
        const driveLedgerState = readCatalogIngestLedger(
          packCatalogIngestLedgerPath(NARUTO_PACK_ID),
        );
        if (
          !shared.force &&
          catalogArtefactIsFresh(
            driveLedgerState,
            "drive:naruto-ccg",
            driveContentHash,
          )
        ) {
          rawLog.info(
            "── Drive hub — ledger frais, staging purgé → skip harvest HTTP",
          );
        } else {
          const harvest = await harvestNarutoCcgDriveStaging({
            force: shared.force,
            delayMs: shared.delayMs,
            concurrency: shared.concurrency,
            limit: shared.limit,
          });
          if (
            harvest.downloaded.length ||
            harvest.skipped.length ||
            harvest.failed.length
          ) {
            rawLog.info(
              `── Drive staging : ${harvest.downloaded.length} DL, ${harvest.skipped.length} déjà là, ${harvest.failed.length} échecs`,
            );
          }
        }
      }
      if (!stagingOnly) {
        const driveFaces = await installNarutoCcgDriveFaces({
          force: shared.force,
          limit: shared.limit,
          sets: catalogueArgList(argv, "--sets"),
        });
        if (
          driveFaces.written.length ||
          driveFaces.skipped.length ||
          driveFaces.failed.length
        ) {
          rawLog.info(
            `── Drive → cards : ${driveFaces.written.length} écrits, ${driveFaces.skipped.length} sautés, ${driveFaces.failed.length} échecs`,
          );
        }
        const fansetFaces = await installNarutoCcgDriveFansetFallbacks({
          force: shared.force,
          limit: shared.limit,
        });
        if (
          fansetFaces.written.length ||
          fansetFaces.skipped.length ||
          fansetFaces.failed.length
        ) {
          rawLog.info(
            `── Drive fanset fallback : ${fansetFaces.written.length} écrits, ${fansetFaces.skipped.length} sautés, ${fansetFaces.failed.length} échecs`,
          );
        }
        const driveBack = await installNarutoCcgDriveCardBack({
          force: shared.force,
        });
        if (driveBack === "ok") {
          rawLog.info("── Drive EN card back → back.en.webp");
        }
      }
    }
    if (wayback) {
      await scrapeNikitaNrtCards({
        force: shared.force,
        delayMs: shared.delayMs,
        concurrency: shared.concurrency,
        limit: shared.limit,
      });
      await probeSurugaVol1Listings({
        force: shared.force,
        delayMs: shared.delayMs,
      });
      await probeSurugaMissingVol1({
        force: shared.force,
        delayMs: shared.delayMs,
      });
      await scrapeSurugaCarddassCards({
        force: shared.force,
        delayMs: shared.delayMs,
        concurrency: shared.concurrency,
        limit: shared.limit,
      });
      try {
        await scrapeNarutoChitoroshopCards({
          force: shared.force,
          delayMs: shared.delayMs,
          limit: shared.limit,
        });
      } catch (err) {
        rawLog.warn(
          `── chitoroshop JA — ${err instanceof Error ? err.message : err}`,
        );
      }
      await scrapeNikitaCardlistFacts({});
      await scrapeHinokunian({ limit: shared.limit });
      await scrapeNikitaShippudenFaces({});
      await scrapeFrilNarutoFaces({
        force: shared.force,
        delayMs: shared.delayMs,
      });
      await scrapeAvalonNarutoFaces({
        force: shared.force,
        delayMs: shared.delayMs,
        limit: shared.limit,
      });
      await scrapeNarutoZabuzaPromo({ force: shared.force });
      await installEbayFaces({ force: shared.force });
      await installLeboncoinFaces({ force: shared.force });
      await installRakutenFaces({ force: shared.force });
      await installSlabzFaces({ force: shared.force });
      await installTvTokyoFaces({ force: shared.force });
      await installGoatLocalePromoFaces({ force: shared.force });
      await installCarddasJpStagingFaces({ force: shared.force });
      await installCarddasDoubleIllustrationFaces({ force: shared.force });
    }
  }
  if (asked == null && !shared.cdxOnly && shared.limit == null) {
    await runDueLocaleCrawls(shared);
  }
}

/** Programmatic entry (Catalogue refresh / worker) — same steps as CLI. */
export async function runNarutoPackPipeline(
  argv: readonly string[] = [],
): Promise<void> {
  const bad = unknown([
    ...catalogueArgList(argv, "--only"),
    ...catalogueArgList(argv, "--skip"),
  ]);
  if (bad.length) {
    throw new Error(
      `Unknown step(s): ${bad.join(", ")}. Expected: ${STEPS.join(" | ")}`,
    );
  }

  const dryRun = argv.includes("--dry-run");
  const force = argv.includes("--force");
  const steps = selectSteps(argv);
  rawLog.info(`── Naruto pack — étapes : ${steps.join(" → ") || "(aucune)"}`);

  // Always sync curated → data first (mtime), even for `--only index`.
  // Edits under curated/cards/ must not wait for `--only reconstruct`.
  rawLog.info(`── curated sync${dryRun ? " (dry run)" : ""}`);
  await ensureNarutoCuratedAssets({ dryRun, force });

  for (const step of steps) {
    switch (step) {
      case "scrape":
        await runScrape(argv);
        break;
      case "reconstruct":
        // Already handled by curated sync above; keep step for `--only reconstruct`.
        break;
      case "thumbs":
        await runNarutoFixThumbs({ dryRun });
        break;
      case "checklists": {
        if (dryRun) break;
        const { syncOfficialChecklists } =
          await import("./sources/officialChecklists");
        await syncOfficialChecklists({ offline: argv.includes("--offline") });
        break;
      }
      case "index": {
        await scrapeNarutoCards({ indexOnly: true });
        const { runDataPackCardIdentifyIndexes } =
          await import("@/providers/shared/cardCatalogue/identifyIndexesStep");
        await runDataPackCardIdentifyIndexes("naruto/carddass");
        try {
          const { auditNarutoSurfaces, narutoSurfaceAuditLines } =
            await import("./pipeline/surfaceAudit");
          for (const line of narutoSurfaceAuditLines(
            await auditNarutoSurfaces(),
          )) {
            rawLog.info(line);
          }
        } catch (err) {
          rawLog.warn(
            `── contrôle des surfaces FR — ${err instanceof Error ? err.message : err}`,
          );
        }
        break;
      }
      case "products": {
        if (!argv.includes("--offline")) {
          await harvestNarutoProductPackshots({ force });
        }
        const trictrac = await installTrictracPackshots({ force });
        if (trictrac.written.length || trictrac.skipped.length) {
          rawLog.info(
            `── Tric Trac : ${trictrac.written.length} écrits, ${trictrac.skipped.length} sautés`,
          );
        }
        const shop = await installVialudibundaPackshots({ force });
        if (shop.written.length || shop.skipped.length) {
          rawLog.info(
            `── Via Ludibunda : ${shop.written.length} écrits, ${shop.skipped.length} sautés`,
          );
        }
        const ebay = await installEbayPackshots({ force });
        if (ebay.written.length || ebay.skipped.length) {
          rawLog.info(
            `── eBay packshots : ${ebay.written.length} écrits, ${ebay.skipped.length} sautés`,
          );
        }
        const ebayFaces = await installEbayFaces({ force });
        if (
          ebayFaces.written.length ||
          ebayFaces.skipped.length ||
          ebayFaces.failed.length
        ) {
          rawLog.info(
            `── eBay faces : ${ebayFaces.written.length} écrits, ${ebayFaces.skipped.length} sautés, ${ebayFaces.failed.length} échecs`,
          );
        }
        const rakutenFaces = await installRakutenFaces({ force });
        if (
          rakutenFaces.written.length ||
          rakutenFaces.skipped.length ||
          rakutenFaces.failed.length
        ) {
          rawLog.info(
            `── Rakuten faces : ${rakutenFaces.written.length} écrits, ${rakutenFaces.skipped.length} sautés, ${rakutenFaces.failed.length} échecs`,
          );
        }
        const slabzFaces = await installSlabzFaces({ force });
        if (
          slabzFaces.written.length ||
          slabzFaces.skipped.length ||
          slabzFaces.failed.length
        ) {
          rawLog.info(
            `── Slabz faces : ${slabzFaces.written.length} écrits, ${slabzFaces.skipped.length} sautés, ${slabzFaces.failed.length} échecs`,
          );
        }
        const tvtokyoFaces = await installTvTokyoFaces({ force });
        if (
          tvtokyoFaces.written.length ||
          tvtokyoFaces.skipped.length ||
          tvtokyoFaces.failed.length
        ) {
          rawLog.info(
            `── TV Tokyo faces : ${tvtokyoFaces.written.length} écrits, ${tvtokyoFaces.skipped.length} sautés, ${tvtokyoFaces.failed.length} échecs`,
          );
        }
        const carddasDoubles = await installCarddasDoubleIllustrationFaces({
          force,
        });
        if (
          carddasDoubles.written.length ||
          carddasDoubles.skipped.length ||
          carddasDoubles.failed.length
        ) {
          rawLog.info(
            `── Carddas doubles : ${carddasDoubles.written.length} écrits, ${carddasDoubles.skipped.length} sautés, ${carddasDoubles.failed.length} échecs`,
          );
        }
        const lbcFaces = await installLeboncoinFaces({ force });
        if (
          lbcFaces.written.length ||
          lbcFaces.skipped.length ||
          lbcFaces.failed.length
        ) {
          rawLog.info(
            `── Leboncoin faces : ${lbcFaces.written.length} écrits, ${lbcFaces.skipped.length} sautés, ${lbcFaces.failed.length} échecs`,
          );
        }
        const goatLocaleFaces = await installGoatLocalePromoFaces({ force });
        if (
          goatLocaleFaces.written.length ||
          goatLocaleFaces.skipped.length ||
          goatLocaleFaces.failed.length
        ) {
          rawLog.info(
            `── Goat locale promos : ${goatLocaleFaces.written.length} écrits, ${goatLocaleFaces.skipped.length} sautés, ${goatLocaleFaces.failed.length} échecs`,
          );
        }
        const cgc = await installCardgameclubPackshots({ force });
        if (cgc.written.length || cgc.skipped.length) {
          rawLog.info(
            `── CardGameClub : ${cgc.written.length} écrits, ${cgc.skipped.length} sautés`,
          );
        }
        const martina = await installMartinaPackshots({ force });
        if (martina.written.length || martina.skipped.length) {
          rawLog.info(
            `── Martina : ${martina.written.length} écrits, ${martina.skipped.length} sautés`,
          );
        }
        const mangaSanctuary = await installMangaSanctuaryPackshots({ force });
        if (mangaSanctuary.written.length || mangaSanctuary.skipped.length) {
          rawLog.info(
            `── Manga Sanctuary : ${mangaSanctuary.written.length} écrits, ${mangaSanctuary.skipped.length} sautés`,
          );
        }
        const vinted = await installVintedPackshots({ force });
        if (vinted.written.length || vinted.skipped.length) {
          rawLog.info(
            `── Vinted : ${vinted.written.length} écrits, ${vinted.skipped.length} sautés`,
          );
        }
        const lbcPack = await installLeboncoinPackshots({ force });
        if (lbcPack.written.length || lbcPack.skipped.length) {
          rawLog.info(
            `── Leboncoin packshots : ${lbcPack.written.length} écrits, ${lbcPack.skipped.length} sautés`,
          );
        }
        const kinkai = await installKinkaiPackshots({ force });
        if (kinkai.written.length || kinkai.skipped.length) {
          rawLog.info(
            `── Kinkai packshots : ${kinkai.written.length} écrits, ${kinkai.skipped.length} sautés`,
          );
        }
        const micromania = await installMicromaniaPackshots({ force });
        if (micromania.written.length || micromania.skipped.length) {
          rawLog.info(
            `── Micromania packshots : ${micromania.written.length} écrits, ${micromania.skipped.length} sautés`,
          );
        }
        const fnac = await installFnacPackshots({ force });
        if (fnac.written.length || fnac.skipped.length) {
          rawLog.info(
            `── Fnac packshots : ${fnac.written.length} écrits, ${fnac.skipped.length} sautés`,
          );
        }
        const sunny = await installSunnystorePackshots({ force });
        if (sunny.written.length || sunny.skipped.length) {
          rawLog.info(
            `── Sunny Store : ${sunny.written.length} écrits, ${sunny.skipped.length} sautés`,
          );
        }
        const gcc = await installGradedcardcenterPackshots({ force });
        if (gcc.written.length || gcc.skipped.length) {
          rawLog.info(
            `── Graded Card Center : ${gcc.written.length} écrits, ${gcc.skipped.length} sautés`,
          );
        }
        const goat = await installGoatPackshots({ force });
        if (goat.written.length || goat.skipped.length) {
          rawLog.info(
            `── Goat EN boxes : ${goat.written.length} écrits, ${goat.skipped.length} sautés`,
          );
        }
        const scifi = await installScifiUniversePackshots({ force });
        if (scifi.written.length || scifi.skipped.length) {
          rawLog.info(
            `── SciFi-Universe : ${scifi.written.length} écrits, ${scifi.skipped.length} sautés`,
          );
        }
        const result = await ingestNarutoSealedProducts();
        rawLog.info(
          `── products : ${result.written} SKU (${result.skipped} sans packshot)`,
        );
        break;
      }
      case "checklist":
        await runNarutoChecklist({
          forceFetch: force,
        });
        break;
      case "known": {
        runNarutoKnownCards();
        const completeness = writeNarutoCompleteness();
        const ja = completeness.report.locales.ja;
        rawLog.info(
          `── complétude → ${path.basename(completeness.mdPath)} (JA image ${ja?.image.pct ?? "—"}, titre ${ja?.title.pct ?? "—"}, détail ${ja?.detail.pct ?? "—"})`,
        );
        break;
      }
      case "sources":
        runNarutoSources({ dryRun });
        break;
      case "documents": {
        const {
          loadCarddassCuratedDocuments,
          stageCarddassCuratedDocumentFiles,
        } = await import("@/providers/naruto/narutocarddass/curated/documents");
        const staged = stageCarddassCuratedDocumentFiles();
        if (staged.staged.length) {
          rawLog.info(
            `── curated documents staged : ${staged.staged.length} → sources/curated-documents/`,
          );
        }
        const { harvestPackDocuments } =
          await import("@/providers/shared/documents/harvestPackDocuments");
        const docs = await harvestPackDocuments({
          packId: "naruto/carddass",
          curated: loadCarddassCuratedDocuments(),
          force,
        });
        rawLog.info(
          `── documents : ${docs.fetched} fetched, ${docs.skipped} skipped, ` +
            `${docs.urlOnly} url-only, ${docs.failed} failed / ${docs.total}`,
        );
        break;
      }
    }
    logCatalogueCheckpoint(step);
  }
}
