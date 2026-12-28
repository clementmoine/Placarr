/**
 * Dragon Ball Super Masters pack extract — Catalogue Sync / worker (in-process).
 */
import { fetchDbsCgFaces } from "./disk/fetchFaces";
import { tryBuildDbsCgFacts } from "./harvest/buildMastersFacts";
import { ensureArenaClone, installArenaFaces } from "./install/arena";
import { ensureDbsCgCuratedAssets } from "./install/curated";
import type { DbsCardlistLocaleId } from "./parse/cardlist";
import {
  mergeDbscardsTokensIntoCatalog,
  scrapeDbsCgCardlist,
} from "./scrape/cardlist";
import { scrapeDbscardsIndex } from "@/providers/shared/tcgcards/scrapeList";
import { scrapeTcgCardsProducts } from "@/providers/shared/tcgcards/scrapeProducts";
import { logCatalogueCheckpoint } from "@/lib/admin/catalogueExtractCheckpoint";
import {
  catalogueArgList,
  catalogueArgValue,
  selectCatalogueSteps,
} from "@/providers/shared/cardCatalogue/catalogueSteps";

import { DBS_CG_PACK_ID } from "./indexStore";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const STEPS = [
  "scrape",
  "dbscards",
  "products",
  "arena",
  "faces",
  "tutorial",
  "tcgplus",
  "documents",
] as const;
type Step = (typeof STEPS)[number];
const ONLINE = new Set<Step>([
  "scrape",
  "dbscards",
  "faces",
  "tcgplus",
  "documents",
]);

export function selectDbsCgSteps(argv: readonly string[]): Step[] {
  return selectCatalogueSteps(argv, STEPS, { online: ONLINE });
}

/** `--langs fr,en` (default both). Unknown tokens are dropped. */
export function dbsCgScrapeLangs(
  argv: readonly string[],
): DbsCardlistLocaleId[] {
  const picked = catalogueArgList(argv, "--langs").filter(
    (value): value is DbsCardlistLocaleId => value === "fr" || value === "en",
  );
  return picked.length ? picked : ["fr", "en"];
}

function optionalNumber(
  argv: readonly string[],
  name: string,
): number | undefined {
  const raw = catalogueArgValue(argv, name);
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * `--limit` on a full run caps Bandai series, not individual faces.
 * Print cap only applies to `--only faces`.
 */
export function dbsCgFaceDownloadLimit(
  argv: readonly string[],
  steps: readonly string[],
): number | undefined {
  if (steps.includes("scrape")) return undefined;
  return optionalNumber(argv, "--limit");
}

/** Print cap for `--only arena`. A full run ranges the whole dump. */
export function dbsCgArenaLimit(
  argv: readonly string[],
  steps: readonly string[],
): number | undefined {
  if (steps.length !== 1 || steps[0] !== "arena") return undefined;
  return optionalNumber(argv, "--limit");
}

export async function runDbsCgPackPipeline(
  argv: readonly string[] = [],
): Promise<void> {
  const dryRun = argv.includes("--dry-run");
  const force = argv.includes("--force");
  const offline = argv.includes("--offline");
  const langs = dbsCgScrapeLangs(argv);
  const steps = selectDbsCgSteps(argv);
  rawLog.info(
    `── DBS Masters — étapes : ${steps.join(" → ") || "(curated only)"} [${langs.join(",")}]`,
  );

  rawLog.info(`── curated sync${dryRun ? " (dry run)" : ""}`);
  await ensureDbsCgCuratedAssets({ dryRun, force });

  for (const step of steps) {
    if (step === "documents") {
      try {
        const { loadDbsCgCuratedDocuments } =
          await import("@/providers/dragonball/dbscg/curated/documents");
        const { harvestPackDocuments } =
          await import("@/providers/shared/documents/harvestPackDocuments");
        const docs = await harvestPackDocuments({
          packId: DBS_CG_PACK_ID,
          curated: loadDbsCgCuratedDocuments(),
          force,
        });
        rawLog.info(
          `── documents : ${docs.fetched} fetched, ${docs.skipped} skipped, ` +
            `${docs.urlOnly} url-only, ${docs.failed} failed / ${docs.total}`,
        );
      } catch (err) {
        rawLog.warn(
          `── documents — ${err instanceof Error ? err.message : err}`,
        );
      }
      logCatalogueCheckpoint(step);
      continue;
    }
    if (step === "scrape") {
      await scrapeDbsCgCardlist({
        force,
        langs,
        limit: optionalNumber(argv, "--limit"),
        delayMs: optionalNumber(argv, "--delay"),
      });
    }
    if (step === "dbscards") {
      /*
        Their list before the faces pass, which reads it: one request per
        thirty cards, giving real URLs instead of slugs built from printed
        names. `--langs` picks which locales' lists to read.
      */
      for (const lang of langs) {
        const result = await scrapeDbscardsIndex({
          packId: DBS_CG_PACK_ID,
          lang,
          force,
          delayMs: optionalNumber(argv, "--delay"),
          onProgress: (page, total) => {
            if (page % 20 === 0) {
              rawLog.info(
                `   dbscards ${lang} — page ${page}, ${total} cartes`,
              );
            }
          },
        });
        rawLog.info(
          result.pages === 0
            ? `── dbscards ${lang} : ${result.cards} cartes (liste fraîche, crawl sauté)`
            : `── dbscards ${lang} : ${result.cards} cartes sur ${result.pages} pages ` +
                `(${result.priced} cotées, ${result.withBack} avec verso)`,
        );
      }
      const tokens = mergeDbscardsTokensIntoCatalog();
      if (tokens.added) {
        rawLog.info(
          `── jetons TK : +${tokens.added} → ${tokens.printCount} prints`,
        );
      }
    }
    if (step === "products") {
      const result = await scrapeTcgCardsProducts("masters", {
        force,
        offline,
        delayMs: optionalNumber(argv, "--delay"),
        limit: optionalNumber(argv, "--limit"),
        onProgress: (message) => rawLog.info(`   products — ${message}`),
      });
      rawLog.info(
        `── products : ${result.listed} SKU, ${result.detail} fiches, ` +
          `${result.printsLinked} liens carte (${result.fetched} GET, ` +
          `${result.catalogCompleted} complétés catalogue)`,
      );
    }
    if (step === "arena") {
      const ready = ensureArenaClone({ offline });
      if (!ready) {
        rawLog.warn("── arena : rien à ranger");
      } else {
        await installArenaFaces({
          force,
          limit: dbsCgArenaLimit(argv, steps),
        });
        // Le clone porte aussi `masters_superset.json` : texte des cartes,
        // traits, ère, coûts, verso, statut tournoi et errata. Les visuels
        // seuls laissaient tout ça sur le disque sans jamais l'ouvrir.
        const {
          packCatalogIngestLedgerPath,
          recordCatalogPromoteAndPurgeStaging,
        } = await import("@/providers/shared/catalogIngestLedger");
        const { arenaHasMastersSuperset, arenaStagingDir } =
          await import("./install/arena");
        const staging = arenaStagingDir();
        const facts = arenaHasMastersSuperset(staging)
          ? tryBuildDbsCgFacts()
          : null;
        if (!facts) {
          rawLog.warn(
            "── arena : facts non reconstruits (masters_superset / catalogue) — pas de purge staging",
          );
        } else {
          // Prefer git HEAD (stable across re-install); fallback to prior ledger.
          let contentHash: string | null = null;
          try {
            const { execFileSync } = await import("node:child_process");
            contentHash = execFileSync(
              "git",
              ["-C", staging, "rev-parse", "HEAD"],
              { encoding: "utf8" },
            ).trim();
          } catch {
            const prior = (
              await import("@/providers/shared/catalogIngestLedger")
            ).readCatalogIngestLedger(
              packCatalogIngestLedgerPath(DBS_CG_PACK_ID),
            ).entries["dbs-cg:arena-clone"]?.contentHash;
            contentHash = prior ?? null;
          }
          if (contentHash) {
            recordCatalogPromoteAndPurgeStaging({
              ledgerPath: packCatalogIngestLedgerPath(DBS_CG_PACK_ID),
              artefactId: "dbs-cg:arena-clone",
              contentHash,
              stagingPath: staging,
            });
            rawLog.info("── arena staging — purgé (faces + facts promus)");
          }
        }
      }
    }
    if (step === "faces") {
      await fetchDbsCgFaces({
        force,
        langs,
        limit: dbsCgFaceDownloadLimit(argv, steps),
        delayMs: optionalNumber(argv, "--delay"),
        concurrency: optionalNumber(argv, "--concurrency"),
      });
    }
    if (step === "tutorial") {
      // Après les faces : c'est à elles que l'application est comparée.
      const { installDbsCgTutorialFaces } =
        await import("./sources/tutorialApp");
      await installDbsCgTutorialFaces();
    }
    if (step === "tcgplus") {
      const { syncDbsCgTcgPlusFaces } = await import("./sources/bandaiTcgPlus");
      await syncDbsCgTcgPlusFaces({ langs, force });
    }
    logCatalogueCheckpoint(step);
  }
  if (!argv.includes("--skip-ccgtrader")) {
    const { syncDbsCgCcgtraderSets } = await import("./sources/ccgtrader");
    const sets = await syncDbsCgCcgtraderSets({ offline });
    if (sets) {
      rawLog.info(
        `── CCG Trader sets — ${sets.codes} reliés au catalogue, ${sets.unmatched} absents${sets.fromDisk ? " (registre disque)" : ""}`,
      );
    }
  }
}
