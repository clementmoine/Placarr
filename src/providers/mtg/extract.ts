/**
 * Magic: The Gathering pack extract — Scryfall bulk → local catalogue.
 *
 * 1. Download `all_cards` bulk (cached under staging/scryfall/)
 * 2. Seed printKeys + **every paper lang** titles + finishes + per-lang artUrl
 * 3. Densify Scryfall CDN → `art.scryfall.*` (`scryfall-faces`, on by default)
 * 4. Classic card back → curated/cards/back.webp
 * 5. mtgcards.fr sealed SKUs + optional FR shop faces (TCG Cards family)
 * 6. Masques de foil officiels de Magic Online (`underprint/`)
 *
 * STEPS (`--only` / `--skip` / `--offline`) :
 * `seed` · `scryfall-faces` · `faces` · `products` · `documents` · `foil-masks`.
 * Shop faces (`faces`) stay off by default (opt-in `--mtgcards-faces`).
 **/
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { httpGet, HTTP_DEFAULT_USER_AGENT } from "@/lib/http/httpClient";
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import {
  catalogueArgList,
  selectCatalogueSteps,
} from "@/providers/shared/cardCatalogue/catalogueSteps";
import { runLocalTcgPipeline } from "@/providers/shared/cardCatalogue/localTcgLinePipeline";
import { ensureCardsFrListDump } from "@/providers/shared/tcgcards/ensureListDump";
import { fillMtgcardsFaces } from "@/providers/shared/tcgcards/fillCardsFrFaces";
import {
  MTGCARDS_CARD_SITE,
  mtgcardsIndexPath,
} from "@/providers/shared/tcgcards/scrapeList";

import { MTG_PACK_ID, mtgCuratedDir } from "./pack";
import {
  ensureScryfallBulkFile,
  recordScryfallBulkPromotedAndPurge,
} from "./harvest/scryfallBulk";
import {
  applyMtgScryfallArtUrls,
  seedMtgFromScryfallBulk,
} from "./harvest/seedFromScryfall";
import { scrapeMtgcardsProducts } from "./sources/mtgcards";
import { argvSkips as skipToken } from "@/providers/shared/cliArgs";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

/** Classic Magic sleeve — Scryfall card_back_id 0aeebaf5-… */
const MAGIC_CARD_BACK_URL =
  "https://backs.scryfall.io/large/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg";

const BULK_TYPE = "all_cards" as const;

export const MTG_STEPS = [
  "seed",
  "scryfall-faces",
  "faces",
  "products",
  "documents",
  "foil-masks",
] as const;
export type MtgStep = (typeof MTG_STEPS)[number];

/** Network harvest only — Scryfall seed still runs from staging under `--offline`. */
const MTG_ONLINE = new Set<MtgStep>([
  "scryfall-faces",
  "faces",
  "products",
  "documents",
  "foil-masks",
]);
/** Shop faces remain opt-in (same as former `--mtgcards-faces`). */
const MTG_OFF_BY_DEFAULT = new Set<MtgStep>(["faces"]);

export function selectMtgSteps(argv: readonly string[]): MtgStep[] {
  const steps = selectCatalogueSteps(argv, MTG_STEPS, {
    online: MTG_ONLINE,
    offByDefault: MTG_OFF_BY_DEFAULT,
  });
  /*
    Compat: `--mtgcards-faces` used to force the shop pass without `--only`.
    Honour it unless faces were explicitly skipped or `--offline` dropped them.
  */
  if (
    argv.includes("--mtgcards-faces") &&
    !steps.includes("faces") &&
    !catalogueArgList(argv, "--skip").includes("faces") &&
    !argv.includes("--offline")
  ) {
    return [...steps, "faces"];
  }
  return steps;
}

async function ensureClassicCardBack(force: boolean): Promise<boolean> {
  const curatedCards = path.join(mtgCuratedDir(), "cards");
  const destJpg = path.join(curatedCards, "back.jpg");
  if (!force && existsSync(destJpg)) return false;
  mkdirSync(curatedCards, { recursive: true });
  const res = await httpGet<ArrayBuffer>(MAGIC_CARD_BACK_URL, {
    headers: {
      "User-Agent": `${HTTP_DEFAULT_USER_AGENT} Scryfall-back`,
      Accept: "image/*",
    },
    responseType: "arraybuffer",
    timeout: 60_000,
    hostProfile: "api",
  });
  writeFileSync(destJpg, Buffer.from(res.data));
  return true;
}

async function findOfflineBulk(): Promise<string | null> {
  const { scryfallStagingDir } = await import("./harvest/scryfallBulk");
  const { readdirSync } = await import("node:fs");
  const dir = scryfallStagingDir();
  if (!existsSync(dir)) return null;
  const prefer = readdirSync(dir)
    .filter(
      (f) =>
        f.startsWith(`${BULK_TYPE}-`) &&
        (f.endsWith(".json") || f.endsWith(".jsonl")),
    )
    .sort()
    .reverse();
  if (prefer[0]) return path.join(dir, prefer[0]);
  // Legacy EN-only dump still usable for offline smoke.
  const legacy = readdirSync(dir)
    .filter(
      (f) =>
        f.startsWith("default_cards-") &&
        (f.endsWith(".json") || f.endsWith(".jsonl")),
    )
    .sort()
    .reverse();
  return legacy[0] ? path.join(dir, legacy[0]) : null;
}

export async function runMtgPackPipeline(
  argv: readonly string[] = [],
): Promise<{ cards: number; products: number }> {
  const force = argv.includes("--force");
  const offline = argv.includes("--offline");
  const steps = selectMtgSteps(argv);
  rawLog.info(
    `── Magic: The Gathering — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  if (steps.includes("documents")) {
    try {
      const { loadMtgCuratedDocuments } =
        await import("@/providers/mtg/curated/documents");
      const { harvestPackDocuments } =
        await import("@/providers/shared/documents/harvestPackDocuments");
      const docs = await harvestPackDocuments({
        packId: MTG_PACK_ID,
        curated: loadMtgCuratedDocuments(),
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

  const skipBacks = argv.includes("--skip-backs") || skipToken(argv, "backs");
  const skipMtgcardsList =
    argv.includes("--skip-mtgcards-list") || skipToken(argv, "mtgcards-list");
  const maxPagesRaw = (() => {
    const i = argv.indexOf("--max-pages");
    return i >= 0 ? Number(argv[i + 1]) : undefined;
  })();
  const faceLimitRaw = (() => {
    const i = argv.indexOf("--limit");
    return i >= 0 ? Number(argv[i + 1]) : undefined;
  })();

  let bulkPath: string | null = null;
  let bulkUpdatedAt: string | null = null;
  let skipScryfallSeed = false;

  if (steps.includes("seed")) {
    if (!offline) {
      rawLog.info(
        `── Scryfall — bulk ${BULK_TYPE} (en original + fr, exclusives hors EN/FR)…`,
      );
      const bulk = await ensureScryfallBulkFile(BULK_TYPE, { force });
      bulkUpdatedAt = bulk.updatedAt;
      if (bulk.skippedFresh && !bulk.path) {
        skipScryfallSeed = true;
        rawLog.info(
          `── Scryfall — ledger frais (${bulk.updatedAt}) ; staging purgé, seed sauté`,
        );
      } else if (!bulk.path) {
        throw new Error(`Scryfall bulk ${BULK_TYPE} : chemin absent`);
      } else {
        bulkPath = bulk.path;
        rawLog.info(`── Scryfall — ${bulk.path} (updated ${bulk.updatedAt})`);
      }
      if (!skipBacks) {
        const wrote = await ensureClassicCardBack(force);
        rawLog.info(
          wrote
            ? "── Scryfall — dos classique posé (curated/cards/back.jpg)"
            : "── Scryfall — dos déjà présent",
        );
      }
      try {
        const { fetchScryfallSetRows } =
          await import("./harvest/listScryfallSets");
        const { installScryfallSetLabels, scryfallSetLabelsFromRows } =
          await import("./harvest/scryfallSetLabels");
        const installed = installScryfallSetLabels(
          scryfallSetLabelsFromRows(
            await fetchScryfallSetRows(),
            new Date().toISOString(),
          ),
        );
        rawLog.info(
          `── Scryfall sets — ${installed.codes} noms d'extensions → pack_documents`,
        );
      } catch (err) {
        rawLog.warn(
          `── Scryfall sets — échec : ${err instanceof Error ? err.message : err}`,
        );
      }
      if (!skipToken(argv, "fullset")) {
        try {
          const { harvestFullsetSets } =
            await import("@/providers/shared/fullset/harvestSets");
          const { installFullsetSetLabelsFromLedger } =
            await import("@/providers/shared/fullset/setLabels");
          const ledger = await harvestFullsetSets({
            packId: MTG_PACK_ID,
            game: "magic",
          });
          const installed = installFullsetSetLabelsFromLedger(
            MTG_PACK_ID,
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
            const fallback = installFullsetSetLabelsFromDisk(MTG_PACK_ID);
            if (fallback) {
              rawLog.info(
                `── Fullset.fr sets — ledger disque : ${fallback.codes} libellés`,
              );
            }
          } catch {
            /* ignore */
          }
        }
      }
    } else {
      bulkPath = await findOfflineBulk();
      if (!bulkPath) {
        throw new Error(
          `Mode --offline : aucun bulk ${BULK_TYPE} (ni default_cards) en staging/scryfall/`,
        );
      }
      if (!skipToken(argv, "fullset")) {
        try {
          const { installFullsetSetLabelsFromDisk } =
            await import("@/providers/shared/fullset/setLabels");
          const fallback = installFullsetSetLabelsFromDisk(MTG_PACK_ID);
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
  }

  const result = await runLocalTcgPipeline({
    packId: MTG_PACK_ID,
    curatedDir: mtgCuratedDir(),
    label: "Magic: The Gathering",
    seed: async (index) => {
      let seeded = {
        prints: 0,
        titles: 0,
        langs: 0,
        artUrls: 0,
        skipped: 0,
      };

      if (steps.includes("seed")) {
        if (skipScryfallSeed) {
          rawLog.info("── Scryfall seed — skip (catalogue déjà à jour)");
        } else {
          seeded = await seedMtgFromScryfallBulk(index, bulkPath!);
          rawLog.info(
            `── Scryfall seed — ${seeded.prints} tirages, ${seeded.titles} titres, ${seeded.langs} langues, ${seeded.artUrls} artUrl, ${seeded.skipped} ignorés`,
          );
          if (bulkPath && bulkUpdatedAt) {
            recordScryfallBulkPromotedAndPurge({
              type: BULK_TYPE,
              updatedAt: bulkUpdatedAt,
              stagingPath: bulkPath,
            });
            rawLog.info(
              `── Scryfall — ledger + purge staging (${bulkUpdatedAt})`,
            );
          }
        }
        if (!skipMtgcardsList && !offline) {
          const list = await ensureCardsFrListDump({
            packId: MTG_PACK_ID,
            site: MTGCARDS_CARD_SITE,
            indexPath: mtgcardsIndexPath("fr"),
            force,
            maxPages: Number.isFinite(maxPagesRaw) ? maxPagesRaw : undefined,
            label: "mtgcards.fr",
          });
          rawLog.info(
            `── mtgcards.fr list — ${list.cards} tuiles, ${list.priced} cotes, ${list.pages} pages → ${list.file}`,
          );
        }
      }

      if (steps.includes("scryfall-faces") && !offline) {
        const { fillScryfallCatalogueFaces } =
          await import("./harvest/fillScryfallFaces");
        let lastLog = 0;
        const scryfall = await fillScryfallCatalogueFaces({
          index,
          force,
          limit: Number.isFinite(faceLimitRaw) ? faceLimitRaw : undefined,
          onProgress: (done, total) => {
            if (done - lastLog < 500 && done !== total) return;
            lastLog = done;
            rawLog.info(`   scryfall-faces progress ${done}/${total}`);
          },
        });
        rawLog.info(
          `── Scryfall faces — ${scryfall.written} écrites, ${scryfall.skipped} déjà là, ${scryfall.unknownPrint} hors catalogue, ${scryfall.failed} échecs (${scryfall.tried} tentées / ${scryfall.slots} slots)`,
        );
      }

      if (steps.includes("faces") && !offline) {
        const shop = await fillMtgcardsFaces({
          index,
          force,
          refreshIndex: false,
          maxPages: Number.isFinite(maxPagesRaw) ? maxPagesRaw : undefined,
          limit: Number.isFinite(faceLimitRaw) ? faceLimitRaw : undefined,
        });
        rawLog.info(
          `── mtgcards.fr faces — ${shop.written} écrites, ${shop.skipped} déjà là, ${shop.unmapped} sans clé, ${shop.unknownPrint} hors catalogue, ${shop.absent} absentes du site, ${shop.failed} échecs (${shop.indexCards} tuiles)`,
        );
      }

      return seeded;
    },
    seedProducts: steps.includes("products")
      ? async () => {
          const products = await scrapeMtgcardsProducts({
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
    const arts = applyMtgScryfallArtUrls();
    rawLog.info(
      `── Scryfall — ${arts.patched} artUrl CDN dans curated/art-urls.json (browse join)`,
    );
  }

  // Personnages des illustrations et decks officiels (ADR-060).
  if (steps.includes("seed") && !offline && !skipToken(argv, "relations")) {
    const keepPrevious = (what: string, err: unknown) =>
      rawLog.warn(
        `── ${what} — relevé précédent gardé : ${err instanceof Error ? err.message : err}`,
      );
    try {
      const { syncMtgArtCharacters } = await import("./harvest/artCharacters");
      const characters = await syncMtgArtCharacters();
      rawLog.info(
        `── Scryfall personnages — ${characters ?? "relevé déjà du jour"}`,
      );
    } catch (err) {
      keepPrevious("Scryfall personnages", err);
    }
    try {
      const { syncMtgDecks } = await import("./harvest/mtgjsonDecks");
      const decks = await syncMtgDecks({
        onProgress: (done, total) => rawLog.info(`   mtgjson ${done}/${total}`),
      });
      rawLog.info(
        `── MTGJSON decks — ${decks.added} ajoutés, ${decks.failed} échecs, ${decks.total} au total`,
      );
    } catch (err) {
      keepPrevious("MTGJSON decks", err);
    }
  }

  if (steps.includes("seed") && !skipToken(argv, "ccgtrader")) {
    const { syncMtgCcgtraderSets } = await import("./sources/ccgtrader");
    const sets = await syncMtgCcgtraderSets({ offline });
    if (sets) {
      rawLog.info(
        `── CCG Trader sets — ${sets.codes} reliés au catalogue, ${sets.unmatched} absents${sets.fromDisk ? " (registre disque)" : ""}`,
      );
    }
  }

  if (steps.includes("foil-masks")) {
    try {
      const { syncMtgUnderprints } =
        await import("./underprint/syncUnderprints");
      const masks = await syncMtgUnderprints({
        onProgress: (done, total) =>
          rawLog.info(`   foil-masks progress ${done}/${total}`),
      });
      const refused = Object.entries(masks.refused)
        .map(([reason, count]) => `${reason} ${count}`)
        .join(", ");
      rawLog.info(
        `── Masques de foil — ${masks.written} posés, ${masks.kept} déjà là, ${masks.failed} échecs, ${masks.surge} surge (carte entière) ; sans masque : ${refused}`,
      );
      const { fracture } = masks;
      if (fracture) {
        rawLog.info(
          `── Fracture foil sans masque officiel — ${fracture.written} zones mesurées, ${fracture.kept} déjà là, extensions illisibles : ${fracture.refused.join(", ") || "aucune"}`,
        );
      }
    } catch (err) {
      throwIfJobAborted();
      rawLog.warn(
        `── Masques de foil — masques précédents gardés : ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  return result;
}
