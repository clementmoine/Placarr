/**
 * Yu-Gi-Oh! pack extract — Catalogue Sync / worker (in-process).
 *
 * Sources:
 * - YGOPRODeck API — EN (+ FR names) TCG printings (LOB-EN…) + images
 * - ScanFlip FR (pages d'extension) — codes régionaux FR (LDD-F…)
 * - Le Repaire du Dragon — 146 scans français convenus, en dernier
 * - Master Duel — illustrations débordantes et leur détourage, finitions Shine
 *   et Royal du paquet posé dans `staging/apks/`, et le dessin seul de chaque
 *   carte (`foil/textures/illust/<id>.webp`, partagé ; `--skip masterduel-illust`)
 *   (`--skip masterduel`)
 * - Konami — illustrations des pages produit, sans cadre (`--skip konami`)
 * - ygocards.fr — pack sleeve (`cards/original/back.webp`), sealed SKUs,
 *   FR shop faces (`--skip ygocards-faces`)
 *
 * STEPS (`--only` / `--skip` / `--offline`) : `seed` · `faces` · `products` · `documents`.
 * `--skip-faces` remains an alias for `--skip faces`. FR residual fill
 * stays opt-in via `--ygoresources-faces` (artworks.ygoresources.com : 200 × 290,
 * barrées « SAMPLE »). Konami Neuron has no public API.
 */
import {
  catalogueArgList,
  selectCatalogueSteps,
} from "@/providers/shared/cardCatalogue/catalogueSteps";
import { runLocalTcgPipeline } from "@/providers/shared/cardCatalogue/localTcgLinePipeline";
import { ensureCardsFrListDump } from "@/providers/shared/tcgcards/ensureListDump";
import { fillYgocardsFaces } from "@/providers/shared/tcgcards/fillCardsFrFaces";
import {
  YGOCARDS_CARD_SITE,
  ygocardsIndexPath,
} from "@/providers/shared/tcgcards/scrapeList";

import { YUGIOH_PACK_ID, yugiohCuratedDir } from "./pack";
import { fillRepaireDuDragonFrFaces } from "./install/repaireDuDragon";
import {
  applyYugiohScanflipArtUrls,
  harvestYugiohScanflip,
  installYugiohScanflip,
  promoteAndPurgeYugiohScanflipStaging,
} from "./install/scanflip";
import { installMissingYugiohSets } from "./install/missingSets";
import { scrapeYgocardsProducts } from "./sources/ygocards";
import { harvestYgocardsDistinctBacks } from "./ygocardsBacks";
import { fillYgoresourcesFrFaces } from "./install/ygoresources";
import {
  harvestYugiohYgoprodeck,
  installYugiohYgoprodeck,
  loadYgoprodeckLedger,
} from "./ygoprodeck";
import { argvSkips as skipToken } from "@/providers/shared/cliArgs";
import { createLog } from "@/lib/log";
import { foilPackDir, packApksDir } from "@/lib/packPaths";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const YUGIOH_STEPS = [
  "seed",
  "faces",
  "products",
  "documents",
  "neuron",
] as const;
export type YugiohStep = (typeof YUGIOH_STEPS)[number];
/** Seed harvest + face CDN + documents + Neuron need the network; products accept `--offline`. */
const YUGIOH_ONLINE = new Set<YugiohStep>([
  "seed",
  "faces",
  "documents",
  "neuron",
]);

export function selectYugiohSteps(argv: readonly string[]): YugiohStep[] {
  const effective = withSkipFacesAlias(argv);
  return selectCatalogueSteps(effective, YUGIOH_STEPS, {
    online: YUGIOH_ONLINE,
  });
}

/** `--skip-faces` → `--skip faces` (legacy smoke flag). */
function withSkipFacesAlias(argv: readonly string[]): readonly string[] {
  if (!argv.includes("--skip-faces")) return argv;
  const skip = catalogueArgList(argv, "--skip");
  if (skip.includes("faces")) return argv;
  const withoutSkipPair: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--skip-faces") continue;
    if (argv[i] === "--skip") {
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        withoutSkipPair.push("--skip", `${next},faces`);
        i += 1;
        continue;
      }
    }
    withoutSkipPair.push(argv[i]!);
  }
  if (!withoutSkipPair.includes("--skip")) {
    withoutSkipPair.push("--skip", "faces");
  }
  return withoutSkipPair;
}

function argValue(argv: readonly string[], flag: string): string | null {
  const i = argv.indexOf(flag);
  if (i < 0) return null;
  return argv[i + 1] ?? null;
}

const passcodeByKonamiId = () =>
  new Map(
    Object.entries(loadYgoprodeckLedger()?.cards ?? {}).flatMap(
      ([passcode, { konamiId }]) =>
        konamiId ? [[konamiId, passcode] as const] : [],
    ),
  );

export async function runYugiohPackPipeline(
  argv: readonly string[] = [],
): Promise<{ cards: number; products: number }> {
  const force = argv.includes("--force");
  const offline = argv.includes("--offline");
  const steps = selectYugiohSteps(argv);
  rawLog.info(
    `── Yu-Gi-Oh! — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  if (steps.includes("documents")) {
    try {
      const { loadYugiohCuratedDocuments } =
        await import("@/providers/yugioh/curated/documents");
      const { harvestPackDocuments } =
        await import("@/providers/shared/documents/harvestPackDocuments");
      const docs = await harvestPackDocuments({
        packId: YUGIOH_PACK_ID,
        curated: loadYugiohCuratedDocuments(),
        force,
      });
      rawLog.info(
        `── documents : ${docs.fetched} fetched, ${docs.skipped} skipped, ` +
          `${docs.urlOnly} url-only, ${docs.failed} failed / ${docs.total}`,
      );
    } catch (err) {
      rawLog.warn(`── documents — ${err instanceof Error ? err.message : err}`);
    }
    if (steps.length === 1) return { cards: 0, products: 0 };
  }

  if (steps.includes("neuron")) {
    try {
      const { installNeuronCardFacts } =
        await import("./sources/neuron/install");
      const res = await installNeuronCardFacts();
      const summary = Object.entries(res.languages)
        .map(([lang, n]) => `${lang} ${n}`)
        .join(", ");
      rawLog.info(
        `── Neuron (Konami) : textes ${summary || "aucun (app non récupérée)"}`,
      );
    } catch (err) {
      rawLog.warn(`── Neuron — ${err instanceof Error ? err.message : err}`);
    }
    if (steps.length === 1) return { cards: 0, products: 0 };
  }

  const skipScanflip = argv.includes("--skip-scanflip");
  const skipYgoprodeck = argv.includes("--skip-ygoprodeck");
  const skipShopFaces = skipToken(argv, "ygocards-faces");
  const wantYgoresourcesFaces = argv.includes("--ygoresources-faces");
  const skipYgocardsList =
    argv.includes("--skip-ygocards-list") || skipToken(argv, "ygocards-list");
  const skipBacks = argv.includes("--skip-backs") || skipToken(argv, "backs");
  const maxPagesRaw = argValue(argv, "--max-pages");
  const maxCardsRaw = argValue(argv, "--max-cards");
  const limitRaw = argValue(argv, "--limit");
  const maxPages = maxPagesRaw ? Number(maxPagesRaw) : undefined;
  const maxCards = maxCardsRaw ? Number(maxCardsRaw) : undefined;
  const limit = limitRaw ? Number(limitRaw) : undefined;
  const downloadFaces = steps.includes("faces");

  if (steps.includes("seed") && !offline && !skipBacks) {
    try {
      const backs = await harvestYgocardsDistinctBacks({ force });
      rawLog.info(
        `── ygocards backs — observés ${backs.observedCount}, défaut=${backs.defaultSlug ?? "—"}, installés [${backs.installed.join(", ") || "—"}], skip défaut [${backs.skippedDefault.join(", ") || "—"}], CDN miss [${backs.missing.join(", ") || "—"}]`,
      );
    } catch (err) {
      rawLog.warn(
        `── ygocards backs — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  if (steps.includes("seed") && !skipYgoprodeck) {
    try {
      const harvested = await harvestYugiohYgoprodeck({
        maxCards: Number.isFinite(maxCards) ? maxCards : undefined,
      });
      rawLog.info(
        `── YGOPRODeck — EN ${harvested.en}, FR ${harvested.fr}, prints ${harvested.prints} → ${harvested.path}`,
      );
    } catch (err) {
      rawLog.warn(
        `── YGOPRODeck — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  // Codes de toutes les langues, séries, cartes citées, decks (ADR-060).
  if (steps.includes("seed") && !offline && !skipToken(argv, "yugipedia")) {
    try {
      const { syncYugipedia } = await import("./sources/yugipedia");
      const ledger = loadYgoprodeckLedger();
      const wiki = await syncYugipedia({
        cards: Object.entries(ledger?.enNames ?? {}).map(
          ([passcode, name]) => ({
            passcode,
            name,
            konamiId: ledger?.cards?.[passcode]?.konamiId,
          }),
        ),
        onProgress: (done, total) =>
          rawLog.info(`   yugipedia ${done}/${total}`),
      });
      rawLog.info(
        `── Yugipedia — ${wiki.read} pages lues, ${wiki.cards} cartes, ${wiki.decks} listes de decks`,
      );
    } catch (err) {
      rawLog.warn(
        `── Yugipedia — relevé précédent gardé : ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  if (steps.includes("seed") && !skipToken(argv, "fullset")) {
    if (!offline) {
      try {
        const { harvestFullsetSets } =
          await import("@/providers/shared/fullset/harvestSets");
        const { installFullsetSetLabelsFromLedger } =
          await import("@/providers/shared/fullset/setLabels");
        const ledger = await harvestFullsetSets({
          packId: YUGIOH_PACK_ID,
          game: "yugioh",
        });
        const installed = installFullsetSetLabelsFromLedger(
          YUGIOH_PACK_ID,
          ledger,
        );
        rawLog.info(
          `── Fullset.fr sets — ${ledger.sets.length} moissonnés, ${installed.codes} libellés → pack_documents`,
        );
      } catch (err) {
        rawLog.warn(
          `── Fullset.fr sets — échec : ${err instanceof Error ? err.message : err}`,
        );
        try {
          const { installFullsetSetLabelsFromDisk } =
            await import("@/providers/shared/fullset/setLabels");
          const fallback = installFullsetSetLabelsFromDisk(YUGIOH_PACK_ID);
          if (fallback) {
            rawLog.info(
              `── Fullset.fr sets — ledger disque : ${fallback.codes} libellés`,
            );
          }
        } catch {
          /* ignore */
        }
      }
    } else {
      try {
        const { installFullsetSetLabelsFromDisk } =
          await import("@/providers/shared/fullset/setLabels");
        const fallback = installFullsetSetLabelsFromDisk(YUGIOH_PACK_ID);
        if (fallback) {
          rawLog.info(
            `── Fullset.fr sets — offline ledger : ${fallback.codes} libellés`,
          );
        }
      } catch (err) {
        rawLog.warn(
          `── Fullset.fr sets — offline : ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  const result = await runLocalTcgPipeline({
    packId: YUGIOH_PACK_ID,
    curatedDir: yugiohCuratedDir(),
    label: "Yu-Gi-Oh!",
    seed: async (index) => {
      let prints = 0;
      let titles = 0;
      let faces = 0;

      if (steps.includes("seed") || downloadFaces) {
        if (!skipYgoprodeck && (steps.includes("seed") || downloadFaces)) {
          const installed = await installYugiohYgoprodeck(index, {
            downloadFaces,
            limit: Number.isFinite(limit) ? limit : undefined,
          });
          if (steps.includes("seed")) {
            prints += installed.prints;
            titles += installed.titles;
          }
          faces += installed.faces;
          rawLog.info(
            `── YGO YGOPRODeck — ${installed.prints} prints, ${installed.titles} titres, ${installed.faces} faces`,
          );
        }

        if (!skipScanflip && (steps.includes("seed") || downloadFaces)) {
          if (steps.includes("seed") && !offline) {
            try {
              const harvested = await harvestYugiohScanflip(index, {
                maxPages: Number.isFinite(maxPages) ? maxPages : undefined,
              });
              rawLog.info(
                `── ScanFlip YGO FR — ${harvested.expansions} extensions à compléter lues, ${harvested.failed} en échec, ${harvested.cards} tirages connus → ${harvested.path}`,
              );
            } catch (err) {
              rawLog.warn(
                `── ScanFlip YGO FR — échec : ${err instanceof Error ? err.message : err}`,
              );
            }
          }
          const installed = await installYugiohScanflip(index, {
            downloadFaces,
            limit: Number.isFinite(limit) ? limit : undefined,
          });
          if (steps.includes("seed")) {
            prints += installed.prints;
            titles += installed.titles;
          }
          faces += installed.faces;
          rawLog.info(
            `── YGO ScanFlip — ${installed.prints} prints, ${installed.titles} titres, ${installed.faces} faces`,
          );
          if (installed.prints > 0) {
            const purged = promoteAndPurgeYugiohScanflipStaging();
            if (purged.purged) {
              rawLog.info("── ScanFlip staging — purgé (ledger → logs/)");
            }
          }
        }
      }

      // Après YGOPRODeck, ScanFlip et Fullset : seulement ce qui manque encore.
      if (steps.includes("seed") && !offline) {
        try {
          const missing = await installMissingYugiohSets(index, {
            downloadFaces,
            limit: Number.isFinite(limit) ? limit : undefined,
            onProgress: (message) => rawLog.info(`   ${message}`),
          });
          prints += missing.prints;
          titles += missing.titles;
          faces += missing.faces;
          rawLog.info(
            `── YGO séries absentes de YGOPRODeck — ${missing.sets.join(", ") || "aucune"} : ${missing.prints} prints, ${missing.faces} faces`,
          );
        } catch (err) {
          rawLog.warn(
            `── YGO séries absentes — échec : ${err instanceof Error ? err.message : err}`,
          );
        }
      }

      if (steps.includes("seed") && !skipYgocardsList && !offline) {
        const list = await ensureCardsFrListDump({
          packId: YUGIOH_PACK_ID,
          site: YGOCARDS_CARD_SITE,
          indexPath: ygocardsIndexPath("fr"),
          force,
          maxPages: Number.isFinite(maxPages) ? maxPages : undefined,
          label: "ygocards.fr",
        });
        rawLog.info(
          `── ygocards.fr list — ${list.cards} tuiles, ${list.priced} cotes, ${list.pages} pages → ${list.file}`,
        );
      }

      if (downloadFaces && !skipShopFaces && !offline) {
        try {
          const shop = await fillYgocardsFaces({
            index,
            force,
            refreshIndex: false,
            maxPages: Number.isFinite(maxPages) ? maxPages : undefined,
            limit: Number.isFinite(limit) ? limit : undefined,
          });
          faces += shop.written;
          rawLog.info(
            `── ygocards.fr faces — ${shop.written} écrites, ${shop.skipped} déjà là, ${shop.unmapped} sans clé, ${shop.unknownPrint} hors catalogue, ${shop.absent} absentes du site, ${shop.failed} échecs (${shop.indexCards} tuiles)`,
          );
        } catch (err) {
          rawLog.warn(
            `── ygocards.fr faces — ${err instanceof Error ? err.message : err}`,
          );
        }
      }

      if (downloadFaces && wantYgoresourcesFaces && !offline) {
        const ygores = await fillYgoresourcesFrFaces(index, {
          force,
          limit: Number.isFinite(limit) ? limit : undefined,
        });
        faces += ygores.written;
        rawLog.info(
          `── ygoresources FR faces — ${ygores.written} écrites, ${ygores.skipped} déjà là, ${ygores.unmapped} sans FR art, ${ygores.failed} échecs (${ygores.tried} tentées)`,
        );
      }

      // En dernier : des tirages convenus, seulement s'ils n'ont toujours rien.
      if (downloadFaces && !offline) {
        try {
          const left = await fillRepaireDuDragonFrFaces(index, {
            limit: Number.isFinite(limit) ? limit : undefined,
          });
          faces += left.written;
          rawLog.info(
            `── lerepairedudragon.fr faces FR — ${left.written}/${left.tried} trouvées${left.missing.length ? ` ; absentes : ${left.missing.join(" ")}` : ""}`,
          );
        } catch (err) {
          rawLog.warn(
            `── lerepairedudragon.fr faces FR — ${err instanceof Error ? err.message : err}`,
          );
        }
      }

      rawLog.info(
        `── YGO seed — ${prints} prints, ${titles} titres, ${faces} faces`,
      );
      return { prints, titles };
    },
    seedProducts: steps.includes("products")
      ? async () => {
          const products = await scrapeYgocardsProducts({
            force,
            offline,
            onProgress: (message) => rawLog.info(`   products — ${message}`),
          });
          return {
            written: products.detail || products.listed,
            skipped: 0,
          };
        }
      : undefined,
  });

  if (steps.includes("seed")) {
    const arts = applyYugiohScanflipArtUrls();
    rawLog.info(
      `── ScanFlip artUrl — ${arts.patched} injecté${arts.patched === 1 ? "" : "s"}`,
    );
  }
  // Une fois le catalogue installé : les codes que rien n'atteste encore.
  if (steps.includes("seed") && !offline && !skipToken(argv, "yugipedia")) {
    try {
      const { syncYugiohPrintCodes } = await import("./cardRelations");
      const codes = await syncYugiohPrintCodes();
      rawLog.info(
        `── Yugipedia codes imprimés — ${codes?.asked ?? 0} demandés, ${codes?.found ?? 0} reliés`,
      );
    } catch (err) {
      rawLog.warn(
        `── Yugipedia codes imprimés — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  if (steps.includes("seed") && !skipToken(argv, "ccgtrader")) {
    const { syncYugiohCcgtraderSets } = await import("./sources/ccgtrader");
    const sets = await syncYugiohCcgtraderSets({ offline });
    if (sets) {
      rawLog.info(
        `── CCG Trader sets — ${sets.codes} reliés au catalogue, ${sets.unmatched} absents${sets.fromDisk ? " (registre disque)" : ""}`,
      );
    }
  }
  if (
    (steps.includes("seed") || downloadFaces) &&
    !offline &&
    !skipToken(argv, "masterduel")
  ) {
    try {
      const { syncMasterDuelOverframes } = await import("./sources/masterduel");
      const run = await syncMasterDuelOverframes(passcodeByKonamiId());
      rawLog.info(
        `── Master Duel — ${run.illustrations} illustrations débordantes, ${run.linked} reliées, ${run.written} écrites, ${run.missing} manquantes`,
      );
    } catch (err) {
      rawLog.warn(
        `── Master Duel — images précédentes gardées ; si les liens ne répondent plus, les relever de nouveau (curated/sources/masterduel-cdn.json) : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  if (
    (steps.includes("seed") || downloadFaces) &&
    !skipToken(argv, "masterduel")
  ) {
    try {
      const { syncMasterDuelKit } = await import("./foil/masterDuelKit");
      const kit = await syncMasterDuelKit({
        apksDir: packApksDir(YUGIOH_PACK_ID),
        foilDir: foilPackDir(YUGIOH_PACK_ID),
      });
      rawLog.info(
        kit.status === "written"
          ? `── Master Duel — finitions ${kit.materials.join(", ")}, ${kit.textures} textures`
          : kit.status === "up-to-date"
            ? "── Master Duel — finitions à jour"
            : "── Master Duel — pas de paquet du jeu, finitions précédentes gardées",
      );
    } catch (err) {
      rawLog.warn(
        `── Master Duel — finitions précédentes gardées : ${err instanceof Error ? err.message : err}`,
      );
    }
    try {
      const { readMasterDuelOverframes } = await import("./sources/masterduel");
      const { syncOverframes } = await import("./foil/overframes");
      const { catalogueFoilPrints } = await import("./foil/syncFoilMasks");
      const names = loadYgoprodeckLedger();
      const run = await syncOverframes({
        illustrations: readMasterDuelOverframes(),
        prints: catalogueFoilPrints(),
        nameOf: (passcode) =>
          names?.frNames[passcode] ?? names?.enNames[passcode],
      });
      rawLog.info(
        `── Master Duel — ${run.linked} illustrations reliées à ${run.prints} tirages, sans tirage prouvé : ${run.apart.join(", ") || "aucune"}`,
      );
    } catch (err) {
      rawLog.warn(
        `── Master Duel — tirages précédents gardés : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  if (
    (steps.includes("seed") || downloadFaces) &&
    !offline &&
    !skipToken(argv, "masterduel") &&
    !skipToken(argv, "masterduel-illust")
  ) {
    try {
      const { runMasterDuelIllustrations } =
        await import("./sources/masterDuelIllustrations");
      const run = await runMasterDuelIllustrations({
        passcodeOf: passcodeByKonamiId(),
      });
      rawLog.info(
        `── Master Duel dessins — ${run.listed} dessins (${run.withPasscode} reliés à une carte), ${run.written} écrits, ${run.kept} déjà là, ${run.missing} écartés`,
      );
    } catch (err) {
      rawLog.warn(
        `── Master Duel dessins — relevé précédent gardé : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  if (
    (steps.includes("seed") || downloadFaces) &&
    !offline &&
    !skipToken(argv, "konami")
  ) {
    const { readKonamiArt, syncKonamiArt } =
      await import("./sources/konamiArt");
    try {
      const run = await syncKonamiArt();
      rawLog.info(
        `── Konami — ${run.listed} illustrations sur ${run.pages} pages produit, ${run.written} écrites, ${run.missing} absentes`,
      );
    } catch (err) {
      rawLog.warn(
        `── Konami — lecture arrêtée, illustrations précédentes gardées : ${err instanceof Error ? err.message : err}`,
      );
    }
    try {
      const { linkKonamiIllustrations } =
        await import("./install/konamiIllustrations");
      const { catalogueFoilPrints } = await import("./foil/syncFoilMasks");
      const run = await linkKonamiIllustrations({
        illustrations: readKonamiArt(),
        passcodeOf: passcodeByKonamiId(),
        prints: catalogueFoilPrints(),
      });
      rawLog.info(
        `── Konami — ${run.linked} illustrations posées chez ${run.prints} tirages, sans tirage prouvé : ${run.apart.map(({ konamiId, why }) => `${konamiId} (${why})`).join(", ") || "aucune"}`,
      );
    } catch (err) {
      rawLog.warn(
        `── Konami — tirages précédents gardés : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  // En dernier : le masque dépend de la face, de la carte et de la date du set.
  if ((steps.includes("seed") || downloadFaces) && !skipToken(argv, "foils")) {
    try {
      const { syncYugiohFoilMasks } = await import("./foil/syncFoilMasks");
      const run = await syncYugiohFoilMasks({
        onProgress: (done, total) => rawLog.info(`   foils ${done}/${total}`),
      });
      if (run) {
        rawLog.info(
          `── Foils — ${Object.keys(run.prints).length} tirages, ${Object.keys(run.choices).length} à plusieurs raretés, ${run.written} masques dessinés, ${run.unnamed} noms illisibles`,
        );
      }
    } catch (err) {
      rawLog.warn(
        `── Foils — relevé précédent gardé : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  return result;
}
