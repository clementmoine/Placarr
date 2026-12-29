/**
 * Dragon Ball Fusion World pack extract — Catalogue Sync / worker (in-process).
 */
import { DBSCARDS_SITES } from "@/providers/shared/tcgcards/list";
import { scrapeDbscardsIndex } from "@/providers/shared/tcgcards/scrapeList";
import { scrapeTcgCardsProducts } from "@/providers/shared/tcgcards/scrapeProducts";
import { logCatalogueCheckpoint } from "@/lib/admin/catalogueExtractCheckpoint";
import {
  catalogueArgList,
  catalogueArgValue,
} from "@/providers/shared/cardCatalogue/catalogueSteps";

import { packDataDir } from "@/lib/packPaths";
import { DBS_FW_FACE_LANGS, fetchDbsFwFaces } from "./disk/fetchFaces";
import { DBS_FW_PACK_ID } from "./indexStore";

import { ensureDbsFwCuratedAssets } from "./install/curated";
import { scrapeDbsFwCardDetails } from "./scrape/cardDetails";
import { scrapeDbsFwCardlist } from "./scrape/cardlist";
import { selectDbsFwSteps } from "./extractSteps";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export async function runDbsFwPackPipeline(
  argv: readonly string[] = [],
): Promise<void> {
  const dryRun = argv.includes("--dry-run");
  const force = argv.includes("--force");
  const steps = selectDbsFwSteps(argv);
  rawLog.info(
    `── DBS Fusion World — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  rawLog.info(`── curated sync${dryRun ? " (dry run)" : ""}`);
  await ensureDbsFwCuratedAssets({ dryRun, force });

  const langs = catalogueArgList(argv, "--langs").filter((l) =>
    (DBS_FW_FACE_LANGS as readonly string[]).includes(l),
  );

  for (const step of steps) {
    if (step === "documents") {
      try {
        const { loadDbsFwCuratedDocuments } =
          await import("@/providers/dragonball/dbsfw/curated/documents");
        const { harvestPackDocuments } =
          await import("@/providers/shared/documents/harvestPackDocuments");
        const docs = await harvestPackDocuments({
          packId: DBS_FW_PACK_ID,
          curated: loadDbsFwCuratedDocuments(),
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
    if (step === "dbscards") {
      /*
        Fusion World lives on `fw.dbscards.fr`, same software as Masters. One
        request per thirty cards gives the real face URLs this pack has never
        had — it shipped with no local image at all.
      */
      for (const lang of langs.length ? langs : DBS_FW_FACE_LANGS) {
        const result = await scrapeDbscardsIndex({
          packId: DBS_FW_PACK_ID,
          site: DBSCARDS_SITES.fusion,
          lang,
          delayMs: catalogueArgValue(argv, "--delay")
            ? Number(catalogueArgValue(argv, "--delay"))
            : undefined,
          onProgress: (page, total) => {
            if (page % 20 === 0) {
              rawLog.info(
                `   dbscards fw ${lang} — page ${page}, ${total} cartes`,
              );
            }
          },
        });
        rawLog.info(
          `── dbscards fw ${lang} : ${result.cards} cartes sur ${result.pages} pages ` +
            `(${result.withBack} avec verso)`,
        );
      }
    }
    if (step === "products") {
      const result = await scrapeTcgCardsProducts("fusion", {
        force,
        offline: argv.includes("--offline"),
        delayMs: catalogueArgValue(argv, "--delay")
          ? Number(catalogueArgValue(argv, "--delay"))
          : undefined,
        limit: catalogueArgValue(argv, "--limit")
          ? Number(catalogueArgValue(argv, "--limit"))
          : undefined,
        onProgress: (message) => rawLog.info(`   products — ${message}`),
      });
      rawLog.info(
        `── products : ${result.listed} SKU, ${result.detail} fiches, ` +
          `${result.printsLinked} liens carte (${result.fetched} GET, ` +
          `${result.catalogCompleted} complétés catalogue)`,
      );
    }
    if (step === "faces") {
      const sets = catalogueArgList(argv, "--sets");
      const result = await fetchDbsFwFaces({
        force,
        ...(langs.length ? { langs } : {}),
        ...(sets.length ? { setCodes: sets } : {}),
        ...(catalogueArgValue(argv, "--limit")
          ? { limit: Number(catalogueArgValue(argv, "--limit")) }
          : {}),
        ...(catalogueArgValue(argv, "--delay")
          ? { delayMs: Number(catalogueArgValue(argv, "--delay")) }
          : {}),
      });
      rawLog.info(
        `── fw faces : ok=${result.ok} skip=${result.skip} miss=${result.miss} fail=${result.fail}`,
      );
    }
    if (step === "details") {
      /*
        La liste de cartes ne donne qu'un numéro, un nom et une image : 3 962
        tirages sans une seule rareté. La fiche détaillée porte le reste, et
        une seule fiche sert toutes les illustrations d'un numéro — 1 927
        requêtes au lieu de 3 962. Les fiches déjà tenues ne sont pas relues.
      */
      await scrapeDbsFwCardDetails({
        force,
        limit: catalogueArgValue(argv, "--limit")
          ? Number(catalogueArgValue(argv, "--limit"))
          : undefined,
        delayMs: catalogueArgValue(argv, "--delay")
          ? Number(catalogueArgValue(argv, "--delay"))
          : undefined,
      });
    }
    if (step === "scrape") {
      await scrapeDbsFwCardlist({
        force,
        limit: catalogueArgValue(argv, "--limit")
          ? Number(catalogueArgValue(argv, "--limit"))
          : undefined,
        delayMs: catalogueArgValue(argv, "--delay")
          ? Number(catalogueArgValue(argv, "--delay"))
          : undefined,
      });
    }
    if (step === "foil") {
      const { runDbsFwFoilExtract } =
        await import("@/providers/dragonball/dbsfw/extract/foil");
      const match = catalogueArgValue(argv, "--match");
      const result = await runDbsFwFoilExtract({
        force,
        limit: catalogueArgValue(argv, "--limit")
          ? Number(catalogueArgValue(argv, "--limit"))
          : undefined,
        ...(match ? { match } : {}),
      });
      if (result.skipped) {
        rawLog.info(`── foil : skipped (${result.reason})`);
      } else {
        const kit = result.kitSkipped;
        const skippedBits = kit
          ? [
              kit.shaders && "shaders",
              kit.textures && "textures",
              kit.masks && "masks",
              kit.faces && "faces",
            ].filter(Boolean)
          : [];
        rawLog.info(
          `── foil : ok` +
            (result.cdnReused ? " (cdn reused)" : "") +
            (skippedBits.length
              ? ` — kit skip: ${skippedBits.join(", ")}`
              : "") +
            (result.faces
              ? ` — faces written=${result.faces.written} skipped=${result.faces.skipped}`
              : ""),
        );
      }
      const { measureClientFaces } = await import("./disk/clientFaceGaps");
      const client = await measureClientFaces(packDataDir(DBS_FW_PACK_ID));
      rawLog.info(
        `── faces du client : ${client.incomplete} incomplètes sur ${client.total} (${client.measured} mesurées)`,
      );
    }
    logCatalogueCheckpoint(step);
  }
}
