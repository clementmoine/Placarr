/**
 * One Piece Card Game pack extract — Catalogue Sync / worker (in-process).
 *
 * 1. punk-records (JA original + FR + EN) → titres + printKeys
 * 2. don-cardlist.pdf extract → DON!! printKeys + art.don-cardlist.webp, et le
 *    masque mesuré des versions foil et dorées
 * 3. faces Bandai (img_url) → art.bandai.webp ; opecards.fr → art.opecards.webp
 * 4. BANDAI TCG+ → promos absentes de punk-records, art.tcgplus-sample.webp
 * 5. opecards.fr → produits scellés
 * 6. decks conseillés Bandai (quantités) → liens entre cartes
 *
 * STEPS (`--only` / `--skip` / `--offline`) : `seed` · `faces` · `products` · `decks` · `documents`.
 */
import { scrapeTcgCardsProducts } from "@/providers/shared/tcgcards/scrapeProducts";
import { selectCatalogueSteps } from "@/providers/shared/cardCatalogue/catalogueSteps";
import { runLocalTcgPipeline } from "@/providers/shared/cardCatalogue/localTcgLinePipeline";
import { installProviderProductsContents } from "@/providers/shared/sealedProducts/curatedContents";
import { ensureCardsFrListDump } from "@/providers/shared/tcgcards/ensureListDump";
import { fillOpecardsFaces } from "@/providers/shared/tcgcards/fillCardsFrFaces";
import {
  OPECARDS_CARD_SITE,
  opecardsIndexPath,
} from "@/providers/shared/tcgcards/scrapeList";
import path from "node:path";

import {
  installOnepieceDonCardlistFaces,
  loadDonCardlistLedger,
  seedOnepieceDonFromCardlist,
} from "./donCardlist";
import { syncOnepieceDonFoils } from "./donFoils";
import { migrateOnepieceCardLayout } from "./migrateCardLayout";
import { harvestOnepieceDecks } from "./decks";
import { harvestOpecardsDistinctBacks } from "./opecardsBacks";
import { ONEPIECE_PACK_ID, onepieceCuratedDir } from "./pack";
import {
  harvestPunkRecords,
  installOnepieceBandaiFaces,
  promoteAndPurgePunkRecordsStaging,
  seedOnepieceFromPunkRecords,
} from "./punkRecords";
import { argvSkips } from "@/providers/shared/cliArgs";
import { createLog } from "@/lib/log";
import { createSourceAttempts } from "@/providers/shared/sourceAttempts";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const ONEPIECE_PRODUCTS_CONTENTS = path.join(
  onepieceCuratedDir(),
  "products-contents.json",
);

export const ONEPIECE_STEPS = [
  "seed",
  "faces",
  "products",
  "decks",
  "documents",
] as const;
export type OnepieceStep = (typeof ONEPIECE_STEPS)[number];
/*
  Decks and documents need the network. `--offline` skips punk-records / backs harvest
  (gated below) and documents; seed from local staging, Bandai install, and
  products (`offline: true`) still run.
*/
const ONEPIECE_ONLINE = new Set<OnepieceStep>(["decks", "documents"]);

export function selectOnepieceSteps(argv: readonly string[]): OnepieceStep[] {
  return selectCatalogueSteps(argv, ONEPIECE_STEPS, {
    online: ONEPIECE_ONLINE,
  });
}

export async function runOnepiecePackPipeline(
  argv: readonly string[] = [],
): Promise<{ cards: number; products: number }> {
  const force = argv.includes("--force");
  const offline = argv.includes("--offline");
  const steps = selectOnepieceSteps(argv);
  rawLog.info(
    `── One Piece Card Game — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  if (steps.includes("documents")) {
    try {
      const { loadOnepieceCuratedDocuments } =
        await import("@/providers/onepiece/curated/documents");
      const { harvestPackDocuments } =
        await import("@/providers/shared/documents/harvestPackDocuments");
      const docs = await harvestPackDocuments({
        packId: ONEPIECE_PACK_ID,
        curated: loadOnepieceCuratedDocuments(),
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

  if (steps.includes("decks")) {
    const decks = await harvestOnepieceDecks({ force });
    rawLog.info(
      `── decks Bandai — ${decks.total} decks, ${decks.read} page${decks.read === 1 ? "" : "s"} lue${decks.read === 1 ? "" : "s"}, ${decks.failed} manquée${decks.failed === 1 ? "" : "s"}`,
    );
    if (steps.length === 1) return { cards: 0, products: 0 };
  }

  const skipBacks = argv.includes("--skip-backs") || argvSkips(argv, "backs");
  const skipOpecardsList =
    argv.includes("--skip-opecards-list") || argvSkips(argv, "opecards-list");
  const maxPagesRaw = (() => {
    const i = argv.indexOf("--max-pages");
    return i >= 0 ? Number(argv[i + 1]) : undefined;
  })();
  const faceLimitRaw = (() => {
    const i = argv.indexOf("--face-limit");
    return i >= 0 ? Number(argv[i + 1]) : undefined;
  })();

  if (steps.includes("seed") && !offline) {
    const harvested = await harvestPunkRecords({ force });
    rawLog.info(
      `── punk-records — ${harvested.ok} mis à jour, ${harvested.skip} inchangé${harvested.skip === 1 ? "" : "s"}, ${harvested.fail} manqué${harvested.fail === 1 ? "" : "s"} (${harvested.cards} cartes brutes)`,
    );
    if (!skipBacks) {
      const backs = await harvestOpecardsDistinctBacks({ force });
      rawLog.info(
        `── opecards backs — observés ${backs.observedCount}, défaut=${backs.defaultSlug ?? "—"}, installés [${backs.installed.join(", ") || "—"}], skip défaut [${backs.skippedDefault.join(", ") || "—"}], CDN miss [${backs.missing.join(", ") || "—"}]`,
      );
    }
  }

  return runLocalTcgPipeline({
    packId: ONEPIECE_PACK_ID,
    curatedDir: onepieceCuratedDir(),
    label: "One Piece Card Game",
    seed: async (index) => {
      let seeded = { prints: 0, titles: 0 };
      if (steps.includes("seed")) {
        seeded = seedOnepieceFromPunkRecords(index);
        rawLog.info(
          `── punk-records seed — ${seeded.prints} tirage${seeded.prints === 1 ? "" : "s"}, ${seeded.titles} titre${seeded.titles === 1 ? "" : "s"}`,
        );
        if (seeded.prints > 0) {
          const purged = promoteAndPurgePunkRecordsStaging();
          if (purged.purged) {
            rawLog.info("── punk-records staging — purgé (indexes → logs/)");
          }
        }
        const { refreshDonCardlist } = await import("./donCardlistPdf");
        const read = await createSourceAttempts().attempt("DON!! (PDF)", () =>
          refreshDonCardlist({ force }),
        );
        if (read != null) rawLog.info(`── DON!! (PDF) — ${read} faces lues`);
        const don = seedOnepieceDonFromCardlist(index);
        if (don.skipped) {
          rawLog.info(
            "── don-cardlist seed — skip (PDF absent, posé par l'étape documents)",
          );
        } else {
          rawLog.info(
            `── don-cardlist seed — ${don.prints} tirage${don.prints === 1 ? "" : "s"}, ${don.titles} titre${don.titles === 1 ? "" : "s"}`,
          );
          seeded = {
            prints: seeded.prints + don.prints,
            titles: seeded.titles + don.titles,
          };
        }
        if (!skipOpecardsList && !offline) {
          const list = await ensureCardsFrListDump({
            packId: ONEPIECE_PACK_ID,
            site: OPECARDS_CARD_SITE,
            indexPath: opecardsIndexPath("fr"),
            force,
            maxPages: Number.isFinite(maxPagesRaw) ? maxPagesRaw : undefined,
            label: "opecards.fr",
          });
          rawLog.info(
            `── opecards.fr list — ${list.cards} tuiles, ${list.priced} cotes, ${list.pages} pages → ${list.file}`,
          );
        }
      }

      if (steps.includes("faces")) {
        const layout = migrateOnepieceCardLayout();
        if (layout.moved || layout.skippedExisting) {
          rawLog.info(
            `── layout cards — ${layout.moved} déplacé${layout.moved === 1 ? "" : "s"} set/lang→lang/set, ${layout.skippedExisting} déjà canonique${layout.skippedExisting === 1 ? "" : "s"}`,
          );
        }
        rawLog.info("── faces Bandai — téléchargement / pose en cours…");
        const faces = await installOnepieceBandaiFaces(index, {
          force,
          // offline : on pose seulement les fichiers déjà téléchargés / skip
        });
        rawLog.info(
          `── faces Bandai — ${faces.faces} écrites, ${faces.skip} déjà là, ${faces.fail} manquée${faces.fail === 1 ? "" : "s"}`,
        );
        const donFaces = await installOnepieceDonCardlistFaces(index, {
          force,
        });
        rawLog.info(
          `── faces don-cardlist — ${donFaces.faces} écrites, ${donFaces.skip} déjà là, ${donFaces.fail} manquée${donFaces.fail === 1 ? "" : "s"}, ${donFaces.dropped} copies japonaises retirées de l'anglais et du français`,
        );
        const donLedger = loadDonCardlistLedger();
        if (donLedger) {
          const foils = await syncOnepieceDonFoils(donLedger);
          rawLog.info(
            `── DON!! brillantes — ${foils.written} masques mesurés, ${foils.kept} déjà là, ${foils.unmeasured} sans zone lisible, ${foils.refused} refusées`,
          );
        }
        if (!offline) {
          const shop = await fillOpecardsFaces({
            index,
            force,
            refreshIndex: false,
            maxPages: Number.isFinite(maxPagesRaw) ? maxPagesRaw : undefined,
            limit: Number.isFinite(faceLimitRaw) ? faceLimitRaw : undefined,
          });
          rawLog.info(
            `── opecards.fr faces — ${shop.written} écrites, ${shop.skipped} déjà là, ${shop.unmapped} sans clé, ${shop.unknownPrint} hors catalogue, ${shop.absent} absentes du site, ${shop.failed} échecs (${shop.indexCards} tuiles)`,
          );
          const { syncOnepieceTcgPlusPromos } =
            await import("./sources/bandaiTcgPlus");
          const promos = await syncOnepieceTcgPlusPromos(index, { force });
          seeded = {
            prints: seeded.prints + promos.prints,
            titles: seeded.titles + promos.titles,
          };
        }
      }

      if (steps.includes("faces")) {
        const { installOnepieceTeachingFaces } =
          await import("./sources/teachingApp");
        await installOnepieceTeachingFaces(index);
      }

      return seeded;
    },
    seedProducts: steps.includes("products")
      ? async () => {
          installProviderProductsContents(
            ONEPIECE_PACK_ID,
            ONEPIECE_PRODUCTS_CONTENTS,
          );
          const products = await scrapeTcgCardsProducts("opecards", {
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
}
