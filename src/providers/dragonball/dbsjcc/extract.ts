/**
 * Dragon Ball JCC (Bandai France 2005-2009) pack extract — Catalogue Sync / worker (in-process).
 *
 * Source : dbzcollection.fr (12 parts, 1 398 cartes, 46 packagings) +
 * carddass.fr/dbz Wayback (FR faces) + nikita DBC (JA titres partiels) +
 * Chitoroshop (JA faces / titres EN) + Hatatoy (JA faces / titres JA) +
 * DeckCardMania (fiches set FR : packshots / rares-holos / samples nommés) +
 * packshots presse / retail (manga-sanctuary, coleka, DCM, fnac, …).
 *
 * STEPS (`--only` / `--skip` / `--offline`) : `seed` · `faces` · `products`.
 * `--skip-faces` aliases `--skip faces`.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import {
  catalogueArgList,
  selectCatalogueSteps,
} from "@/providers/shared/cardCatalogue/catalogueSteps";
import { runLocalTcgPipeline } from "@/providers/shared/cardCatalogue/localTcgLinePipeline";
import {
  packCatalogIngestLedgerPath,
  recordCatalogPromoteAndPurgeStaging,
} from "@/providers/shared/catalogIngestLedger";
import { installProviderProductsContents } from "@/providers/shared/sealedProducts/curatedContents";

import {
  dbzcollectionStagingDir,
  harvestDbzcollection,
  harvestDbzcollectionSuper,
  ingestDbzcollectionSealedProducts,
  installDbzcollectionFaces,
  installDbzcollectionSuperFaces,
  jccDbzcollectionContentHash,
  jccDbzcStagingIsComplete,
} from "./scrape/dbzcollection";
import { harvestCarddassFrDbzNames } from "./harvest/carddassFrNames";
import { harvestDbzcollectionNames } from "./harvest/dbzcollectionNames";
import { harvestCarddassFrDbz } from "./harvest/carddassFr";
import { harvestDbsJccChitoroshopFaces } from "./harvest/chitoroshop";
import { harvestDbsJccDeckcardmania } from "./harvest/deckcardmania";
import { harvestDbsJccHatatoyFaces } from "./harvest/hatatoy";
import { harvestAndInstallDbsJccNikitaBacks } from "./harvest/nikitaBack";
import { harvestDbsJccJaFromNikita } from "./harvest/nikitaDbc";
import { installDbsJccCarddassFr } from "./install/carddassFr";
import { installDbsJccChitoroshopJa } from "./install/chitoroshopJa";
import { installDbsJccDeckcardmania } from "./install/deckcardmania";
import { installDbsJccHatatoyJa } from "./install/hatatoyJa";
import { harvestDbzcollectionContents } from "./harvest/dbzcollectionContents";
import { harvestDbzcollectionPouvoirs } from "./harvest/dbzcollectionPouvoirs";
import { applyDbsjccPouvoirGroupings } from "./install/applyPouvoirGroupings";
import { restoreBorrowedFrenchTitles } from "./install/borrowedFrenchTitles";
import { dedupeDbsjccPrintSets } from "./install/dedupePrintSets";
import { installDbsjccDetecteur } from "./install/detecteur";
import { installDbsjccDeckPosters } from "./install/deckPosters";
import { installDbsJccPressPackshots } from "./install/pressPackshots";
import { writeSealedContentsFromDbzc } from "./install/sealedContentsFromDbzc";
import { installDbsJccJaTitles } from "./install/nikitaJa";
import { DBS_JCC_PACK_ID, dbsJccCuratedDir } from "./pack";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const DBS_JCC_STEPS = [
  "seed",
  "faces",
  "products",
  "documents",
] as const;
export type DbsJccStep = (typeof DBS_JCC_STEPS)[number];
/** Face CDN / Wayback harvests are network; seed from local staging stays. */
const DBS_JCC_ONLINE = new Set<DbsJccStep>(["faces", "documents"]);

export function selectDbsJccSteps(argv: readonly string[]): DbsJccStep[] {
  return selectCatalogueSteps(withSkipFacesAlias(argv), DBS_JCC_STEPS, {
    online: DBS_JCC_ONLINE,
  });
}

function withSkipFacesAlias(argv: readonly string[]): readonly string[] {
  if (!argv.includes("--skip-faces")) return argv;
  const skip = catalogueArgList(argv, "--skip");
  if (skip.includes("faces")) {
    return argv.filter((t) => t !== "--skip-faces");
  }
  const next = argv.filter((t) => t !== "--skip-faces");
  const idx = next.indexOf("--skip");
  if (idx >= 0 && next[idx + 1] && !next[idx + 1]!.startsWith("--")) {
    next[idx + 1] = `${next[idx + 1]},faces`;
    return next;
  }
  return [...next, "--skip", "faces"];
}

/**
 * Relève une source secondaire. En panne, elle est signalée et la Sync continue
 * sur son dernier relevé.
 */
export async function harvestOrKeepLast(
  label: string,
  harvest: () => Promise<string>,
): Promise<void> {
  try {
    rawLog.info(`── ${label} — ${await harvest()}`);
  } catch (err) {
    rawLog.warn(
      `── ${label} — skip (${err instanceof Error ? err.message : err})`,
    );
  }
}

export async function runDbsJccPackPipeline(
  argv: readonly string[] = [],
): Promise<{ cards: number; products: number }> {
  const force = argv.includes("--force");
  const offline = argv.includes("--offline");
  const steps = selectDbsJccSteps(argv);
  rawLog.info(
    `── Dragon Ball Carddass / JCC — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  if (steps.includes("documents") && !offline) {
    const { loadDbsJccCuratedDocuments } =
      await import("@/providers/dragonball/dbsjcc/curated/documents");
    const { harvestPackDocuments } =
      await import("@/providers/shared/documents/harvestPackDocuments");
    const docs = await harvestPackDocuments({
      packId: DBS_JCC_PACK_ID,
      curated: loadDbsJccCuratedDocuments(),
      force,
    });
    rawLog.info(
      `── documents : ${docs.fetched} fetched, ${docs.skipped} skipped, ` +
        `${docs.urlOnly} url-only, ${docs.failed} failed / ${docs.total}`,
    );
    if (steps.length === 1) return { cards: 0, products: 0 };
  }

  const wantFaces = steps.includes("faces");
  const downloadFaces = wantFaces;

  if ((steps.includes("seed") || wantFaces) && !offline) {
    const dbzc = await harvestDbzcollection({ force, argv });
    rawLog.info(
      `── dbzc — ${dbzc.sets} set(s), ${dbzc.cards} carte(s), ${dbzc.packs} SKU : ${dbzc.ok} DL, ${dbzc.skip} déjà là, ${dbzc.fail} manqué${dbzc.fail === 1 ? "" : "s"}`,
    );
    const dbzcSuper = await harvestDbzcollectionSuper({ force, argv });
    rawLog.info(
      `── dbzc Super JCC — ${dbzcSuper.sets} set(s), ${dbzcSuper.cards} carte(s), ${dbzcSuper.packs} SKU : ${dbzcSuper.ok} DL, ${dbzcSuper.skip} déjà là, ${dbzcSuper.fail} manqué${dbzcSuper.fail === 1 ? "" : "s"}`,
    );

    const frOfficial = harvestCarddassFrDbz();
    rawLog.info(
      `── carddass.fr/dbz — ${frOfficial.faces} face URL(s) → ${frOfficial.path}`,
    );
    rawLog.info(
      `── carddass.fr pouvoirs — ${frOfficial.pouvoirMarkers} marqueur(s) PA/PB/vc → ${frOfficial.pouvoirMarkersPath}`,
    );
    // Avant les pouvoirs, qui partent de la liste des noms.
    const frNames = await harvestCarddassFrDbzNames();
    rawLog.info(`── carddass.fr names — ${frNames.names} → ${frNames.path}`);
    const dbzcNames = await harvestDbzcollectionNames();
    rawLog.info(
      `── dbzcollection names — ${dbzcNames.named} Nom, ${dbzcNames.missingNom} sans → ${dbzcNames.path}`,
    );
    const dbzcPouvoirs = await harvestDbzcollectionPouvoirs({ force });
    rawLog.info(
      `── dbzcollection pouvoirs — ${dbzcPouvoirs.withPouvoir}/${dbzcPouvoirs.listed} → ${dbzcPouvoirs.path}`,
    );
    rawLog.info(
      "── carddass.com DBC JA — pas de dump faces utilisable (voir curated/BACK.md)",
    );

    await harvestOrKeepLast("nikita DBC JA", async () => {
      const ja = await harvestDbsJccJaFromNikita();
      return `${ja.cards.length} titre(s) → ${ja.outPath}`;
    });
    await harvestOrKeepLast("chitoroshop DBC JA", async () => {
      const chitoro = await harvestDbsJccChitoroshopFaces();
      return `${chitoro.faces} face(s) / ${chitoro.products} produit(s) → ${chitoro.path}`;
    });
    await harvestOrKeepLast("hatatoy DBC JA", async () => {
      const hatatoy = await harvestDbsJccHatatoyFaces();
      return `${hatatoy.faces} face(s) / ${hatatoy.products} produit(s) → ${hatatoy.path}`;
    });
    await harvestOrKeepLast("deckcardmania fiches", async () => {
      const dcm = await harvestDbsJccDeckcardmania();
      return `${dcm.albums} album(s), ${dcm.rares} rare(s), ${dcm.holos} holo(s), ${dcm.named} sample(s) → ${dcm.path}`;
    });

    if (wantFaces) {
      const backs = await harvestAndInstallDbsJccNikitaBacks({ force });
      rawLog.info(
        `── nikita DBC back EN/JA — ${backs.downloaded ? "téléchargé" : "curated"}, ${backs.installed} webp installé(s)`,
      );
    }
  }

  if (steps.includes("products")) {
    installProviderProductsContents(
      DBS_JCC_PACK_ID,
      path.join(dbsJccCuratedDir(), "products-contents.json"),
    );
  }

  return runLocalTcgPipeline({
    packId: DBS_JCC_PACK_ID,
    curatedDir: dbsJccCuratedDir(),
    label: "Dragon Ball Carddass / JCC",
    seed:
      steps.includes("seed") || wantFaces
        ? async (index) => {
            let prints = 0;
            let titles = 0;
            if (steps.includes("seed") || wantFaces) {
              const dbzcFaces = installDbzcollectionFaces(index, { argv });
              rawLog.info(
                `── Faces dbzc — ${dbzcFaces.faces} index, ${dbzcFaces.dumps} dump(s)`,
              );
              const dbzcSuperFaces = installDbzcollectionSuperFaces(index, {
                argv,
              });
              rawLog.info(
                `── Faces dbzc Super JCC — ${dbzcSuperFaces.faces} index, ${dbzcSuperFaces.dumps} dump(s), missing ${dbzcSuperFaces.missing.length}`,
              );
              prints += dbzcFaces.prints;
              titles += dbzcFaces.titles;
            }
            if (steps.includes("seed")) {
              const dedupe = await dedupeDbsjccPrintSets(DBS_JCC_PACK_ID);
              rawLog.info(
                `── dedupe print_sets — ${dedupe.canonical} canonique(s), ${dedupe.aliasesRemoved} alias retiré(s), ${dedupe.printSets} membership(s), items ${dedupe.itemsRemapped}, contents ${dedupe.productsRemapped}`,
              );
              const pouvoirs =
                await applyDbsjccPouvoirGroupings(DBS_JCC_PACK_ID);
              rawLog.info(
                `── pouvoirs groupings — ${pouvoirs.remapped} remap(s), skip ${pouvoirs.skipped}, items ${pouvoirs.itemsRemapped}, aliases +${pouvoirs.aliasesAdded}`,
              );
              const frTitles = restoreBorrowedFrenchTitles(index);
              rawLog.info(
                `── titres français empruntés — ${frTitles.restored} rendu(s), ${frTitles.removed} retiré(s)`,
              );
            }
            const carddassFr = await installDbsJccCarddassFr(index, {
              downloadFaces,
            });
            rawLog.info(
              `── FR carddass.fr — listed ${carddassFr.listed}, candidates ${carddassFr.candidates}, matched ${carddassFr.matched}, faces ${carddassFr.faces}, failed ${carddassFr.failed} (skip ${carddassFr.skipped.length})`,
            );
            const jaInstall = await installDbsJccJaTitles(index, {
              downloadFaces,
            });
            rawLog.info(
              `── JA nikita — ${jaInstall.titles} titres, ${jaInstall.faces} faces (unmatched ${jaInstall.unmatched.length})`,
            );
            titles += jaInstall.titles;
            if (steps.includes("seed")) {
              const detecteur = await installDbsjccDetecteur({ force });
              rawLog.info(
                `── Détecteur — print ${detecteur.print ? "ok" : "ko"}, FR ${detecteur.faceFr ? "ok" : "—"}, JA ${detecteur.faceJa ? "ok" : "—"}, ${detecteur.purgedSealed} SKU scellé(s) retiré(s)`,
              );
            }
            const chitoroInstall = await installDbsJccChitoroshopJa(index, {
              downloadFaces,
            });
            rawLog.info(
              `── JA chitoroshop — listed ${chitoroInstall.listed}, matched ${chitoroInstall.matched}, minted ${chitoroInstall.minted}, titles ${chitoroInstall.titles}, faces ${chitoroInstall.faces} (skip ${chitoroInstall.skipped.length})`,
            );
            const hatatoyInstall = await installDbsJccHatatoyJa(index, {
              downloadFaces,
            });
            rawLog.info(
              `── JA hatatoy — listed ${hatatoyInstall.listed}, matched ${hatatoyInstall.matched}, minted ${hatatoyInstall.minted}, titles ${hatatoyInstall.titles}, faces ${hatatoyInstall.faces} (skip ${hatatoyInstall.skipped.length})`,
            );
            prints += chitoroInstall.minted + hatatoyInstall.minted;
            titles += chitoroInstall.titles + hatatoyInstall.titles;
            const dcmInstall = await installDbsJccDeckcardmania(index, {
              downloadFaces,
              force,
            });
            rawLog.info(
              `── FR deckcardmania — packshots installed ${dcmInstall.packshots.packshotsInstalled} (dl ${dcmInstall.packshots.packshotsDownloaded}, staging-only ${dcmInstall.packshots.stagedOnly}), rarity stamped ${dcmInstall.rarity.stamped}/${dcmInstall.rarity.listed}, faces ${dcmInstall.faces.faces} matched ${dcmInstall.faces.matched} (skip ${dcmInstall.faces.skipped.length}), false SS→part links cleared ${dcmInstall.superSerie.cleared}`,
            );
            return { prints, titles };
          }
        : undefined,
    seedProducts: steps.includes("products")
      ? async () => {
          const sealed = ingestDbzcollectionSealedProducts({ argv });
          const staging = dbzcollectionStagingDir();
          if (
            !force &&
            existsSync(staging) &&
            !jccDbzcStagingIsComplete(argv)
          ) {
            rawLog.warn(
              "── dbzc staging — gardé : moisson incomplète, reprise à la prochaine Sync",
            );
          } else if (!force && existsSync(staging)) {
            recordCatalogPromoteAndPurgeStaging({
              ledgerPath: packCatalogIngestLedgerPath(DBS_JCC_PACK_ID),
              artefactId: "jcc:dbzcollection",
              contentHash: jccDbzcollectionContentHash(),
              stagingPath: staging,
            });
            rawLog.info("── dbzc staging — purgé (ledger frais)");
          }
          const press = await installDbsJccPressPackshots({ force });
          rawLog.info(
            `── press packshots — ${press.installed} installé(s), ${press.renamed} renommé(s), ${press.minted} créé(s), ${press.failed} échec(s)`,
          );
          const contents = await harvestDbzcollectionContents({ force, argv });
          rawLog.info(
            `── dbzc contents — ${contents.cards} carte(s) → ${contents.path}`,
          );
          const sealedLists = writeSealedContentsFromDbzc();
          rawLog.info(
            `── sealed lists — ${sealedLists.decks} deck(s), ${sealedLists.prints} garantie(s), ${sealedLists.boosters} booster pool(s)`,
          );
          const posters = installDbsjccDeckPosters();
          rawLog.info(
            `── deck posters — ${posters.attached} attaché(s), ${posters.purged} SKU retiré(s)${posters.missing.length ? `, manquant: ${posters.missing.join(", ")}` : ""}`,
          );
          return sealed;
        }
      : undefined,
  });
}
