/**
 * Naruto Data Carddass pack extract — Catalogue Sync / worker (in-process).
 *
 * STEPS (`--only` / `--skip` / `--offline`) : `seed` · `faces` · `products` · `documents`.
 * Le relevé Suruga (une centaine de pages) part de lui-même quand sa liste
 * manque ou a plus d'un mois ; `--crawl-suruga` le force.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { selectCatalogueSteps } from "@/providers/shared/cardCatalogue/catalogueSteps";
import { runLocalTcgPipeline } from "@/providers/shared/cardCatalogue/localTcgLinePipeline";

import {
  harvestArcadeDataCarddass,
  installArcadeDataCarddassFaces,
} from "./arcadeGameCards";
import {
  harvestNaoYoshiSeesaa,
  applyNaoYoshiSeesaaToChecklist,
  applyMojibakeRepairToChecklist,
  harvestSurugaDcd,
  writeOfficialDataCarddassChecklist,
} from "./harvest";
import {
  installDataCarddassChitoroshopFaces,
  installDataCarddassEbayFaces,
  installDataCarddassFrilFaces,
  installDataCarddassMercariFaces,
  installDataCarddassReconstructedFaces,
  installDataCarddassSurugaFaces,
  installDataCarddassTvTokyoFaces,
  settleDataCarddassFaces,
} from "./install/faces";
import {
  NARUTO_DATA_CARDDASS_PACK_ID,
  narutoDataCarddassCuratedDir,
  narutoDataCarddassSyncedSourcePath,
} from "./pack";
import { buildDataCarddassFromLedgers } from "./pipeline/ledgers";
import { mergeSurugaHtmlFileIntoListingsTsv } from "./pipeline/surugaPaste";
import { ingestDataCarddassSealedProducts } from "./sealed";
import { dataCarddassFaceLists } from "./sources/lists";
import { runDueCrawl } from "@/providers/shared/crawlCadence";
import { createSourceAttempts } from "@/providers/shared/sourceAttempts";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const NARUTO_DATA_CARDDASS_STEPS = [
  "seed",
  "faces",
  "products",
  "documents",
] as const;
export type NarutoDataCarddassStep =
  (typeof NARUTO_DATA_CARDDASS_STEPS)[number];
const NARUTO_DATA_CARDDASS_ONLINE = new Set<NarutoDataCarddassStep>(["faces"]);

export function selectNarutoDataCarddassSteps(
  argv: readonly string[],
): NarutoDataCarddassStep[] {
  return selectCatalogueSteps(argv, NARUTO_DATA_CARDDASS_STEPS, {
    online: NARUTO_DATA_CARDDASS_ONLINE,
  });
}

/*
 * Hors du pipeline : la fonction est assez longue pour que tsc abandonne le
 * narrowing (`instanceof`) dans ses derniers blocs.
 */
function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function runNarutoDataCarddassPackPipeline(
  argv: readonly string[] = [],
): Promise<{ cards: number; products: number }> {
  const force = argv.includes("--force");
  const offline = argv.includes("--offline");
  const steps = selectNarutoDataCarddassSteps(argv);
  rawLog.info(
    `── Naruto Data Carddass — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  const skipArcade = argv.includes("--skip-arcade");
  const wantFaces = steps.includes("faces");

  if (wantFaces && !offline && !skipArcade) {
    try {
      const arcade = await harvestArcadeDataCarddass({ force });
      rawLog.info(
        `── arcadegamecards DCD — ${arcade.cards} fiche(s) : ${arcade.ok} JPEG, ${arcade.skip} déjà là, ${arcade.fail} manqué${arcade.fail === 1 ? "" : "s"}`,
      );
    } catch (err) {
      rawLog.warn(
        `── arcadegamecards DCD — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  if (!offline) {
    if (wantFaces) await dataCarddassFaceLists.refresh();
    if (steps.includes("seed") || wantFaces) {
      const target = narutoDataCarddassSyncedSourcePath(
        "suruga-ya-data-carddass-listings.tsv",
      );
      const crawled = await runDueCrawl(createSourceAttempts(), {
        packId: NARUTO_DATA_CARDDASS_PACK_ID,
        source: "Suruga-ya — annonces Data Carddass",
        target,
        force: argv.includes("--crawl-suruga"),
        run: () => harvestSurugaDcd(),
      });
      if (crawled) {
        rawLog.info(
          `── Suruga — ${crawled.pages} page(s), +${crawled.added} annonce(s)`,
        );
      }
    }
  }
  if (
    steps.includes("seed") &&
    !offline &&
    !argv.includes("--skip-suruga-prices")
  ) {
    try {
      const { harvestSurugaDataCarddassPrices } = await import(
        /* webpackIgnore: true */
        "./harvest/surugaPrices"
      );
      const surugaPrices = await harvestSurugaDataCarddassPrices();
      rawLog.info(
        `── Suruga yen prices — ${surugaPrices.ledger.cardCount} diskId (${surugaPrices.fetched} fiches)`,
      );
    } catch (err) {
      rawLog.warn(
        `── Suruga yen prices — ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  const surugaHtml = (() => {
    const i = argv.indexOf("--merge-suruga-html");
    return i >= 0 ? argv[i + 1] : undefined;
  })();
  if (steps.includes("seed") && surugaHtml) {
    try {
      const merged = mergeSurugaHtmlFileIntoListingsTsv(surugaHtml);
      rawLog.info(
        `── Suruga paste — ${merged.added} ajouté(s) (${merged.before}→${merged.after}) → ${merged.path}`,
      );
    } catch (err) {
      rawLog.warn(
        `── Suruga paste — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  if (steps.includes("seed")) {
    // Checklists officielles d'époque (carddass.com / fudanin) depuis la
    // Wayback : la checklist se reconstruit à la source, pas d'un miroir manuel.
    try {
      const { harvestDataCarddassOfficialMirror } =
        await import("./harvest/officialMirror");
      const mirror = await harvestDataCarddassOfficialMirror({
        force,
        log: (line) => rawLog.info(line),
      });
      rawLog.info(
        `── checklists officielles (Wayback) : ${mirror.fetched} récupérée(s), ${mirror.kept} déjà là, ${mirror.missing.length} jamais archivée(s)`,
      );
    } catch (err) {
      rawLog.warn(
        `── checklists officielles (Wayback) — échec : ${errorMessage(err)}`,
      );
    }
    try {
      const assembled = writeOfficialDataCarddassChecklist();
      rawLog.info(
        `── Data Carddass checklist — ${assembled.cards.length} fiche(s) (${Object.entries(
          assembled.byPrefix,
        )
          .map(([k, v]) => `${k}:${v}`)
          .join(", ")})`,
      );
    } catch (err) {
      rawLog.warn(
        `── Data Carddass checklist — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
    try {
      const forceSeesaa = argv.includes("--force-seesaa") || force;
      const ledger = await harvestNaoYoshiSeesaa({ force: forceSeesaa });
      const applied = applyNaoYoshiSeesaaToChecklist({ ledger });
      rawLog.info(
        `── nao-yoshi Seesaa — ${ledger.rows.length} refs : ${applied.nameFixed} nom(s), ${applied.raritySet} rareté(s)`,
      );
      const mojibake = applyMojibakeRepairToChecklist();
      rawLog.info(
        `── mojibake repair — ${mojibake.repaired}/${mojibake.scanned} nom(s)${
          mojibake.unresolved.length
            ? ` ; non résolu : ${mojibake.unresolved.join(", ")}`
            : ""
        }`,
      );
    } catch (err) {
      rawLog.warn(
        `── nao-yoshi Seesaa — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  return runLocalTcgPipeline({
    packId: NARUTO_DATA_CARDDASS_PACK_ID,
    curatedDir: narutoDataCarddassCuratedDir(),
    label: "Naruto Data Carddass",
    seed: async (index) => {
      let prints = 0;
      let titles = 0;
      if (steps.includes("seed")) {
        const built = buildDataCarddassFromLedgers({ index });
        prints = built.prints;
        titles = built.titles;
        if (built.skipped.length) {
          rawLog.info(
            `── Data Carddass — ${built.skipped.length} écartée(s) : ${built.skipped.join(", ")}`,
          );
        }
      }
      if (wantFaces) {
        const tvtokyo = await installDataCarddassTvTokyoFaces({ index, force });
        if (
          tvtokyo.written.length ||
          tvtokyo.skipped.length ||
          tvtokyo.failed.length
        ) {
          rawLog.info(
            `── Data Carddass TV Tokyo : ${tvtokyo.written.length} écrits, ${tvtokyo.skipped.length} sautés, ${tvtokyo.failed.length} échecs`,
          );
        }
        const suruga = await installDataCarddassSurugaFaces({ index });
        if (
          suruga.written.length ||
          suruga.skipped.length ||
          suruga.failed.length
        ) {
          rawLog.info(
            `── Data Carddass Suruga : ${suruga.listed} listés, ${suruga.written.length} écrits, ${suruga.skipped.length} sautés, ${suruga.failed.length} échecs`,
          );
        }
        const chito = await installDataCarddassChitoroshopFaces({ index });
        if (
          chito.written.length ||
          chito.skipped.length ||
          chito.failed.length
        ) {
          rawLog.info(
            `── Data Carddass Chitoroshop : ${chito.written.length} écrits, ${chito.skipped.length} sautés, ${chito.failed.length} échecs`,
          );
        }
        const mercari = await installDataCarddassMercariFaces({
          index,
          force,
        });
        if (
          mercari.written.length ||
          mercari.skipped.length ||
          mercari.failed.length
        ) {
          rawLog.info(
            `── Data Carddass Mercari : ${mercari.written.length} écrits, ${mercari.skipped.length} sautés, ${mercari.failed.length} échecs`,
          );
        }
        const fril = await installDataCarddassFrilFaces({ index, force });
        if (fril.written.length || fril.skipped.length || fril.failed.length) {
          rawLog.info(
            `── Data Carddass Fril : ${fril.written.length} écrits, ${fril.skipped.length} sautés, ${fril.failed.length} échecs`,
          );
        }
        const faces = await installDataCarddassEbayFaces({ index });
        if (
          faces.written.length ||
          faces.skipped.length ||
          faces.failed.length
        ) {
          rawLog.info(
            `── Data Carddass eBay : ${faces.written.length} écrits, ${faces.skipped.length} sautés, ${faces.failed.length} échecs`,
          );
        }
        const reconstructed = await installDataCarddassReconstructedFaces({
          index,
          force,
        });
        if (
          reconstructed.written.length ||
          reconstructed.skipped.length ||
          reconstructed.failed.length
        ) {
          rawLog.info(
            `── Data Carddass reconstructed : ${reconstructed.written.length} écrits, ${reconstructed.skipped.length} sautés, ${reconstructed.failed.length} échecs`,
          );
        }
        const arcadeFaces = installArcadeDataCarddassFaces();
        if (arcadeFaces.faces || arcadeFaces.missing.length) {
          rawLog.info(
            `── Data Carddass arcade : ${arcadeFaces.faces} face(s)${arcadeFaces.missing.length ? `, ${arcadeFaces.missing.length} manquante(s)` : ""}`,
          );
        }
        if (!offline && !argv.includes("--skip-narutocardjp")) {
          try {
            const { harvestNarutocardjpFaces, installNarutocardjpFaces } =
              await import("@/providers/naruto/shared/narutocardjp/harvest");
            const { dataCarddassPrintKey, parseDataCarddassPrinted } =
              await import("./printKey");
            const harvested = await harvestNarutocardjpFaces({
              packId: NARUTO_DATA_CARDDASS_PACK_ID,
              line: "data-carddass",
            });
            rawLog.info(
              `── naruto-card.jp Data — ${harvested.hits} faces → ${harvested.path}`,
            );
            const installed = await installNarutocardjpFaces({
              packId: NARUTO_DATA_CARDDASS_PACK_ID,
              line: "data-carddass",
              force,
              resolveDest: (hit) => {
                const parsed = parseDataCarddassPrinted(hit.printedRef);
                if (!parsed) return null;
                const printKey = dataCarddassPrintKey(
                  parsed.set,
                  parsed.number,
                );
                if (!printKey) return null;
                return {
                  set: parsed.set,
                  lang: "ja",
                  card: parsed.number,
                  printKey,
                };
              },
              writeAsset: (row) => {
                index.writeAssets([
                  {
                    printKey: row.printKey,
                    lang: row.lang,
                    art: row.art,
                    sourceUrl: row.sourceUrl,
                  },
                ]);
              },
            });
            rawLog.info(
              `── naruto-card.jp Data install — ${installed.written} écrites, ${installed.skipped} skip, ${installed.failed} fail`,
            );
          } catch (err) {
            rawLog.warn(
              `── naruto-card.jp Data — ${err instanceof Error ? err.message : err}`,
            );
          }
        }
        const settled = await settleDataCarddassFaces({ index });
        if (settled.settled) {
          rawLog.info(
            `── Data Carddass faceChoice : ${settled.settled} face(s) tranchée(s), ${settled.assets} index`,
          );
        }
      }
      return { prints, titles };
    },
    seedProducts: steps.includes("products")
      ? async () => ingestDataCarddassSealedProducts()
      : undefined,
  });

  if (steps.includes("documents")) {
    try {
      const { loadDataCarddassCuratedDocuments } =
        await import("@/providers/naruto/narutodatacarddass/curated/documents");
      const { harvestPackDocuments } =
        await import("@/providers/shared/documents/harvestPackDocuments");
      const docs = await harvestPackDocuments({
        packId: NARUTO_DATA_CARDDASS_PACK_ID,
        curated: loadDataCarddassCuratedDocuments(),
        force,
      });
      rawLog.info(
        `── documents : ${docs.fetched} fetched, ${docs.skipped} skipped, ` +
          `${docs.urlOnly} url-only, ${docs.failed} failed / ${docs.total}`,
      );
    } catch (err) {
      rawLog.warn(`── documents — ${errorMessage(err)}`);
    }
  }
}

const isDirectCli =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  runNarutoDataCarddassPackPipeline(process.argv.slice(2)).catch((err) => {
    rawLog.error(err);
    process.exit(1);
  });
}
