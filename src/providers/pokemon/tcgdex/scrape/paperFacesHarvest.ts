/**
 * Paper-face harvest for Pokémon (TCGdex CDN → disk + mcdn encyclopédie +
 * McDo tiles + PokéCardex scans + Coleka + TCGPlayer + pokemontcg.io +
 * pkmcards.fr + Trainers JA + Limitless JA + Dittobase JA + Alamedyang
 * vintage JA + Pokéllector JA-order + CardNexus catalogue CDN).
 *
 * **Local-first contract:** CDN (`assets.tcgdex.net`) is Sync *input* only.
 * Runtime grid / picker / CLIP read disk under `data/pokemon/cards/` (served
 * `/assets/`). Bulk TCGdex dump (`art.tcgdex.*`) runs by default; pass
 * `tcgdexCatalogue: false` for a light specialized-sources-only run.
 *
 * Catalogue Sync / CLI — take every available source face; faceChoice ranks
 * which one the UI shows.
 */
import { syncResumeActive } from "@/lib/http/syncResume";
import { rebuildPokemonCardsIndex } from "@/providers/pokemon/live/pipeline/rebuildCardsIndex";
import { syncTcgdexPrintAssetsFromDisk } from "@/providers/pokemon/tcgdex/indexStore";

import { harvestColekaMcdoFaces } from "./coleka/scrapeColekaPokemonFaces";
import { harvestTcgdexMcdoPrices } from "./tcgdexMcdoPrices";
import {
  fillMcdnGalleryFaces,
  fillPkmcardsFaces,
  fillPokemonComMcdoFaces,
  fillPokemontcgIoFacesForSet,
  fillTcgdexCatalogueFaces,
  fillTcgplayerMcdo2023,
  POKEMONTCG_IO_LANGS,
  POKEMONTCG_MCDO_STEMS,
} from "./faces";
import { fillAlamedyangJaFaces } from "./alamedyang/fillJaFaces";
import { fillCheckedScans } from "./checkedScans";
import { fillPokemonCardnexusFaces } from "./cardnexus/fillFaces";
import { syncForeignFaces } from "./faceLanguage";
import { fillDittobaseJaFaces } from "./dittobase/fillJaFaces";
import { fillLimitlessJaFaces } from "./limitless/fillJaFaces";
import { fillLimitlessPocketMissingFaces } from "./limitless/fillPocketFaces";
import { fillPokecardexGapFaces } from "./pokecardex/fillGapFaces";
import { fillPokecardexJaFaces } from "./pokecardex/fillJaFaces";
import { fillPokecardexMcdoFaces } from "./pokecardex/fillMcdo";
import { fillPokecardexRetailFaces } from "./pokecardex/fillSets";
import { fillPokemontcgGapFaces } from "./pokemontcg/fillGapFaces";
import { learnPkmcardsSetCrosswalk } from "./setCrosswalks";
import { fillPokellectorFoilScans } from "./pokellector/fillFoilScans";
import { fillPokellectorJaFaces } from "./pokellector/fillJaFaces";
import { syncCommunityFoils } from "./communityMasks/syncCommunityFoils";
import { syncReverseFoils } from "./reverses/syncReverseFoils";
import { syncJapaneseFoils } from "./reprints/syncJapaneseFoils";
import { syncReprintFoils } from "./reprints/syncReprintFoils";
import { syncSoldFoils } from "./soldFoils/syncSoldFoils";
import { fillTcgplayerGapFaces } from "./tcgplayer/fillGapFaces";
import { fillTrainersJaFaces } from "./trainers/fillJaFaces";
import { createLog } from "@/lib/log";
import {
  createSourceAttempts,
  type SourceFailure,
} from "@/providers/shared/sourceAttempts";
import type { SyncedListOutcome } from "@/providers/shared/syncedLists";
import { pokemonMcdoLists } from "./mcdo/lists";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

/** `null` = source en échec, détaillée dans `failures`. */
export type PokemonPaperFacesReport = {
  failures: SourceFailure[];
  mcdoLists: SyncedListOutcome[];
  tcgdex: Awaited<ReturnType<typeof fillTcgdexCatalogueFaces>> | null;
  mcdn: Awaited<ReturnType<typeof fillMcdnGalleryFaces>> | null;
  pokemoncom: Awaited<ReturnType<typeof fillPokemonComMcdoFaces>> | null;
  pokecardex: Awaited<ReturnType<typeof fillPokecardexMcdoFaces>> | null;
  pokecardexRetail: Awaited<
    ReturnType<typeof fillPokecardexRetailFaces>
  > | null;
  coleka: Awaited<ReturnType<typeof harvestColekaMcdoFaces>> | null;
  tcgplayer: Awaited<ReturnType<typeof fillTcgplayerMcdo2023>> | null;
  pokemontcg: Awaited<ReturnType<typeof fillPokemontcgIoFacesForSet>>[] | null;
  pkmcards: Awaited<ReturnType<typeof fillPkmcardsFaces>> | null;
  trainersJa: Awaited<ReturnType<typeof fillTrainersJaFaces>> | null;
  limitlessJa: Awaited<ReturnType<typeof fillLimitlessJaFaces>> | null;
  dittobaseJa: Awaited<ReturnType<typeof fillDittobaseJaFaces>> | null;
  alamedyangJa: Awaited<ReturnType<typeof fillAlamedyangJaFaces>> | null;
  pokellectorJa: Awaited<ReturnType<typeof fillPokellectorJaFaces>> | null;
  pokecardexJa: Awaited<ReturnType<typeof fillPokecardexJaFaces>> | null;
  pokemontcgGaps: Awaited<ReturnType<typeof fillPokemontcgGapFaces>> | null;
  cardnexus: Awaited<ReturnType<typeof fillPokemonCardnexusFaces>> | null;
  pokecardexGaps: Awaited<ReturnType<typeof fillPokecardexGapFaces>>[] | null;
  tcgplayerGaps: Awaited<ReturnType<typeof fillTcgplayerGapFaces>> | null;
  checkedScans: Awaited<ReturnType<typeof fillCheckedScans>> | null;
  indexCards: number;
};

export async function runPokemonPaperFacesHarvest(
  opts: {
    force?: boolean;
    cardsRoot?: string;
    /** Default true for standalone harvest; extract runner rebuilds once after. */
    rebuildIndex?: boolean;
    /**
     * Bulk-download TCGdex catalogue CDN → `art.tcgdex.*` (Sync densify).
     * Default **true** — CDN is Sync input; disk is runtime. Pass `false` to
     * skip the bulk mirror (specialized sources still run).
     */
    tcgdexCatalogue?: boolean;
  } = {},
): Promise<PokemonPaperFacesReport> {
  const { attempt, failures } = createSourceAttempts();
  // Avant les faces : elles suivent ces listes.
  const mcdoLists = opts.cardsRoot ? [] : await pokemonMcdoLists.refresh();

  const tcgdex = await attempt("TCGdex", async () => {
    let tcgdex: Awaited<ReturnType<typeof fillTcgdexCatalogueFaces>> = {
      langs: [],
      prints: 0,
      tried: 0,
      written: 0,
      skipped: 0,
      failed: 0,
    };

    const runTcgdexCatalogue = opts.tcgdexCatalogue !== false;
    if (runTcgdexCatalogue) {
      rawLog.info("── Pokémon paper faces — TCGdex catalogue CDN → disk");
      let lastLog = 0;
      tcgdex = await fillTcgdexCatalogueFaces({
        force: opts.force,
        cardsRoot: opts.cardsRoot,
        // Mirror FR+EN+JA — JA catalogue gaps are mostly empty `print_assets`
        // despite TCGdex `/ja/` CDN existing for shared sets.
        langs: ["fr", "en", "ja"],
        // assets.tcgdex.net 503s hard above ~2–3 parallel GETs from this egress.
        concurrency: 2,
        onProgress: (done, total) => {
          if (done - lastLog < 500 && done !== total) return;
          lastLog = done;
          rawLog.info(`   tcgdex progress ${done}/${total}`);
        },
      });
      rawLog.info(
        `   tcgdex: ${tcgdex.written} écrites / ${tcgdex.skipped} skip / ${tcgdex.failed} fail (${tcgdex.prints} tirages × ${tcgdex.langs.join("+")})`,
      );
      if (tcgdex.interrupted === "circuit-open") {
        // La couche réseau a noté le CDN coupé : dans une Sync, le worker la
        // remet dans la file pour l'heure où le circuit rouvre.
        rawLog.warn(
          `   tcgdex: CDN coupé (circuit ouvert) après ${tcgdex.tried} faces — ` +
            (syncResumeActive()
              ? "reprise automatique quand le circuit rouvre"
              : "reprise à la prochaine Sync"),
        );
      }
    } else {
      rawLog.info(
        "── Pokémon paper faces — TCGdex catalogue skipped (tcgdexCatalogue: false)",
      );
    }
    return tcgdex;
  });

  const mcdn = await attempt("pokemon.com encyclopédie", async () => {
    rawLog.info("── Pokémon paper faces — mcdn encyclopédie (cms3/cms2)");
    const mcdn = await fillMcdnGalleryFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
    });
    for (const row of mcdn) {
      rawLog.info(
        `   mcdn ${row.campaignId}: ${row.written} écrites / ${row.skipped} skip / ${row.failed} fail (${row.setId}/${row.lang} → ${row.galleryCode ?? "?"})`,
      );
    }
    return mcdn;
  });

  const pokemoncom = await attempt("pokemon.com McDonald's", async () => {
    rawLog.info("── Pokémon paper faces — pokemon.com McDo (official tiles)");
    const pokemoncom = await fillPokemonComMcdoFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
    });
    for (const row of pokemoncom) {
      rawLog.info(
        `   pokemon.com ${row.campaignId}: ${row.written} écrites / ${row.skipped} skip / ${row.failed} fail (${row.setId}/${row.lang})`,
      );
    }
    return pokemoncom;
  });

  const pokecardex = await attempt("PokéCardex McDonald's", async () => {
    rawLog.info("── Pokémon paper faces — PokéCardex McDo (scans)");
    const pokecardex = await fillPokecardexMcdoFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
    });
    for (const row of pokecardex) {
      rawLog.info(
        `   pokecardex ${row.campaignId}: ${row.written} écrites / ${row.skipped} skip / ${row.failed} fail (${row.seriesCode} → ${row.setId}/${row.lang})`,
      );
    }
    return pokecardex;
  });

  const pokecardexRetail = await attempt("PokéCardex", async () => {
    rawLog.info(
      "── Pokémon paper faces — PokéCardex retail (kits / POP / sans CDN)",
    );
    const pokecardexRetail = await fillPokecardexRetailFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      language: "fr",
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    const retailWritten = pokecardexRetail.reduce((n, r) => n + r.written, 0);
    const retailSkipped = pokecardexRetail.reduce((n, r) => n + r.skipped, 0);
    const retailFailed = pokecardexRetail.reduce((n, r) => n + r.failed, 0);
    rawLog.info(
      `   pokecardex retail: ${retailWritten} écrites / ${retailSkipped} skip / ${retailFailed} fail (${pokecardexRetail.length} sets)`,
    );
    return pokecardexRetail;
  });

  const coleka = await attempt("Coleka McDonald's", async () => {
    rawLog.info("── Pokémon paper faces — Coleka McDo FR");
    const coleka = await harvestColekaMcdoFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
    });
    for (const row of coleka) {
      rawLog.info(
        `   Coleka ${row.branch}: ${row.written} écrites / ${row.skipped} skip / ${row.failed} fail (${row.cards} cartes, ${row.pages} pages)`,
      );
    }
    return coleka;
  });

  await attempt("TCGdex prix McDonald's", async () => {
    const tcgdexPrices = await harvestTcgdexMcdoPrices();
    rawLog.info(
      `   TCGdex Cardmarket McDo: ${tcgdexPrices.ledger.withPrintKey} printKey (cote ${tcgdexPrices.ledger.withQuotation})`,
    );
  });

  const tcgplayer = await attempt("TCGplayer McDonald's 2023", async () => {
    rawLog.info("── Pokémon paper faces — TCGPlayer McDo 2023 EN");
    const tcgplayer = await fillTcgplayerMcdo2023({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
    });
    rawLog.info(
      `   TCGPlayer 2023sv: ${tcgplayer.written} écrites / ${tcgplayer.skipped} skip / ${tcgplayer.failed} fail`,
    );
    return tcgplayer;
  });

  const pokemontcg = await attempt("pokemontcg.io McDonald's", async () => {
    const pokemontcg = [];
    for (const setId of Object.keys(POKEMONTCG_MCDO_STEMS)) {
      const count = setId === "2021swsh" ? 25 : /swsh$/.test(setId) ? 15 : 12;
      const localIds = Array.from({ length: count }, (_, i) => String(i + 1));
      for (const lang of POKEMONTCG_IO_LANGS) {
        const row = await fillPokemontcgIoFacesForSet({
          setId,
          localIds,
          lang,
          force: opts.force,
          cardsRoot: opts.cardsRoot,
        });
        if (row.written + row.skipped > 0 || row.failed < row.tried) {
          rawLog.info(
            `   pokemontcg.io ${setId}/${lang}: ${row.written} écrites / ${row.skipped} skip / ${row.failed} fail`,
          );
        }
        pokemontcg.push(row);
      }
    }
    return pokemontcg;
  });

  await attempt("Limitless Pocket", async () => {
    rawLog.info("── Pokémon paper faces — Limitless Pocket (unprinted gaps)");
    for (const lang of ["fr", "en"]) {
      const row = await fillLimitlessPocketMissingFaces({
        lang,
        force: opts.force,
        cardsRoot: opts.cardsRoot,
        // Final sync-from-disk below covers all langs.
        syncAssets: false,
      });
      for (const set of row.sets) {
        rawLog.info(
          `   limitless pocket ${set.setId}/${lang}: ${set.written} écrites / ${set.skipped} skip / ${set.failed} fail`,
        );
      }
      if (row.sets.length === 0) {
        rawLog.info(`   limitless pocket ${lang}: 0 gaps`);
      }
    }
  });

  const pkmcards = await attempt("pkmcards", async () => {
    rawLog.info("── Pokémon paper faces — pkmcards.fr");
    const pkmcards = await fillPkmcardsFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      lang: "fr",
      onProgress: (message) => rawLog.info(`   ${message}`),
      // Tuile → tirage par le contenu (ADR-029), plus par l'abréviation.
      resolveCrosswalk: (entries) => {
        const learned = learnPkmcardsSetCrosswalk({ entries, lang: "fr" });
        if (learned) {
          const sets = new Set(learned.crosswalk.links.map((l) => l.setId))
            .size;
          rawLog.info(
            `   pkmcards crosswalk : ${sets} sets rattachés, ${learned.crosswalk.cards.length} tuiles attestées`,
          );
        }
        return learned?.crosswalk ?? null;
      },
    });
    rawLog.info(
      `   pkmcards: ${pkmcards.written} écrites / ${pkmcards.skipped} skip / ${pkmcards.unmapped} hors map / ${pkmcards.failed} fail (${pkmcards.indexCards} tuiles)`,
    );
    return pkmcards;
  });

  const trainersJa = await attempt("Trainers Website JA", async () => {
    rawLog.info(
      "── Pokémon paper faces — Trainers Website JA (pokemon-card.com)",
    );
    const trainersJa = await fillTrainersJaFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      onProgress: (done, total) => {
        if (done !== total && done % 25 !== 0) return;
        rawLog.info(`   trainers JA progress ${done}/${total}`);
      },
    });
    rawLog.info(
      `   trainers JA: ${trainersJa.written} écrites / ${trainersJa.skipped} skip / ${trainersJa.unmapped} hors map / ${trainersJa.failed} fail (${trainersJa.prints} cibles, ${trainersJa.products} produits → assets ${trainersJa.assetsSynced})`,
    );
    return trainersJa;
  });

  const limitlessJa = await attempt("Limitless JA", async () => {
    rawLog.info("── Pokémon paper faces — Limitless JA (TCGdex sans image)");
    let lastLimitlessLog = 0;
    const limitlessJa = await fillLimitlessJaFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      onProgress: (done, total) => {
        if (done - lastLimitlessLog < 250 && done !== total) return;
        lastLimitlessLog = done;
        rawLog.info(`   limitless JA progress ${done}/${total}`);
      },
    });
    rawLog.info(
      `   limitless JA: ${limitlessJa.written} écrites / ${limitlessJa.skipped} skip / ${limitlessJa.failed} fail (${limitlessJa.prints} sans CDN → assets ${limitlessJa.assetsSynced})`,
    );
    return limitlessJa;
  });

  const dittobaseJa = await attempt("Dittobase JA", async () => {
    rawLog.info("── Pokémon paper faces — Dittobase JA (collector-order CDN)");
    let lastDittobaseLog = 0;
    const dittobaseJa = await fillDittobaseJaFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      onProgress: (done, total) => {
        if (done - lastDittobaseLog < 50 && done !== total) return;
        lastDittobaseLog = done;
        rawLog.info(`   dittobase JA progress ${done}/${total}`);
      },
    });
    rawLog.info(
      `   dittobase JA: ${dittobaseJa.written} écrites / ${dittobaseJa.skipped} skip / ${dittobaseJa.unmapped} hors map / ${dittobaseJa.failed} fail (${dittobaseJa.prints} cibles → assets ${dittobaseJa.assetsSynced})`,
    );
    return dittobaseJa;
  });

  const alamedyangJa = await attempt("Alamedyang JA", async () => {
    rawLog.info("── Pokémon paper faces — Alamedyang vintage JA");
    let lastAlamedyangLog = 0;
    const alamedyangJa = await fillAlamedyangJaFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      onProgress: (done, total) => {
        if (done - lastAlamedyangLog < 50 && done !== total) return;
        lastAlamedyangLog = done;
        rawLog.info(`   alamedyang JA progress ${done}/${total}`);
      },
    });
    rawLog.info(
      `   alamedyang JA: ${alamedyangJa.written} écrites / ${alamedyangJa.skipped} skip / ${alamedyangJa.unmapped} hors map / ${alamedyangJa.failed} fail (${alamedyangJa.prints} cibles → assets ${alamedyangJa.assetsSynced})`,
    );
    return alamedyangJa;
  });

  const pokellectorJa = await attempt("Pokéllector JA", async () => {
    rawLog.info("── Pokémon paper faces — Pokéllector JA-order sets");
    const pokellectorJa = await fillPokellectorJaFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      onProgress: (done, total) => {
        if (done !== total && done % 50 !== 0) return;
        rawLog.info(`   pokellector JA progress ${done}/${total}`);
      },
    });
    rawLog.info(
      `   pokellector JA: ${pokellectorJa.written} écrites / ${pokellectorJa.skipped} skip / ${pokellectorJa.unmapped} hors map / ${pokellectorJa.failed} fail (${pokellectorJa.prints} cibles → assets ${pokellectorJa.assetsSynced})`,
    );
    return pokellectorJa;
  });

  const pokecardexJa = await attempt("PokéCardex JA", async () => {
    rawLog.info("── Pokémon paper faces — PokéCardex JA (gaps)");
    const pokecardexJa = await fillPokecardexJaFaces({
      cardsRoot: opts.cardsRoot,
      onProgress: (done, total) => {
        if (done !== total && done % 100 !== 0) return;
        rawLog.info(`   pokecardex JA progress ${done}/${total}`);
      },
    });
    rawLog.info(
      `   pokecardex JA: ${pokecardexJa.written} écrites / ${pokecardexJa.skipped} skip / ${pokecardexJa.unmapped} hors map / ${pokecardexJa.failed} fail (${pokecardexJa.prints} cibles → assets ${pokecardexJa.assetsSynced})`,
    );
    return pokecardexJa;
  });

  const pokemontcgGaps = await attempt("pokemontcg.io", async () => {
    rawLog.info("── Pokémon paper faces — pokemontcg.io EN (gaps)");
    const pokemontcgGaps = await fillPokemontcgGapFaces({
      cardsRoot: opts.cardsRoot,
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    rawLog.info(
      `   pokemontcg.io EN: ${pokemontcgGaps.written} écrites / ${pokemontcgGaps.unmapped} hors map / ${pokemontcgGaps.failed} fail (${pokemontcgGaps.prints} cibles)`,
    );
    return pokemontcgGaps;
  });

  const cardnexus = await attempt("CardNexus", async () => {
    rawLog.info("── Pokémon paper faces — CardNexus catalogue CDN (gaps)");
    let lastCardnexusLog = 0;
    const cardnexus = await fillPokemonCardnexusFaces({
      force: opts.force,
      cardsRoot: opts.cardsRoot,
      onProgress: (done, total) => {
        if (done - lastCardnexusLog < 50 && done !== total) return;
        lastCardnexusLog = done;
        rawLog.info(`   cardnexus progress ${done}/${total}`);
      },
    });
    rawLog.info(
      `   cardnexus: ${cardnexus.written} écrites / ${cardnexus.skipped} skip / ${cardnexus.unmapped} hors map / ${cardnexus.failed} fail (${cardnexus.prints} cibles → assets ${cardnexus.assetsSynced})`,
    );
    return cardnexus;
  });

  const pokecardexGaps = await attempt("PokéCardex FR + EN", async () => {
    rawLog.info("── Pokémon paper faces — PokéCardex FR + EN (gaps)");
    const pokecardexGaps = [];
    for (const lang of ["fr", "en"] as const) {
      const row = await fillPokecardexGapFaces({
        lang,
        cardsRoot: opts.cardsRoot,
      });
      rawLog.info(
        `   pokecardex gaps ${lang}: ${row.written} écrites / ${row.unmapped} hors map / ${row.failed} fail (${row.prints} cibles)`,
      );
      pokecardexGaps.push(row);
    }
    return pokecardexGaps;
  });

  // Après PokéCardex, plus net que la photo produit de TCGplayer.
  const tcgplayerGaps = await attempt("TCGplayer EN", async () => {
    rawLog.info("── Pokémon paper faces — TCGplayer EN (gaps)");
    const tcgplayerGaps = await fillTcgplayerGapFaces({
      cardsRoot: opts.cardsRoot,
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    rawLog.info(
      `   TCGplayer EN: ${tcgplayerGaps.written} écrites / ${tcgplayerGaps.unmapped} sans identifiant / ${tcgplayerGaps.ambiguous} ambigus / ${tcgplayerGaps.failed} fail (${tcgplayerGaps.prints} cibles)`,
    );
    return tcgplayerGaps;
  });

  // En dernier : ne comble que ce qu'aucune autre source n'a.
  const checkedScans = await attempt("Images relevées une à une", async () => {
    rawLog.info("── Pokémon paper faces — images relevées une à une (gaps)");
    const checkedScans = await fillCheckedScans({
      cardsRoot: opts.cardsRoot,
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    rawLog.info(
      `   images relevées : ${checkedScans.written} écrites / ${checkedScans.failed} fail` +
        (checkedScans.waiting > 0
          ? ` / ${checkedScans.waiting} en attente d'accord (${checkedScans.waitingSources.join(", ")})`
          : ""),
    );
    return checkedScans;
  });

  await attempt("Pokéllector, scans où le foil se voit", async () => {
    const scans = await fillPokellectorFoilScans({ cardsRoot: opts.cardsRoot });
    rawLog.info(
      `   Pokéllector EN, scans de foil : ${scans.written} écrits / ${scans.failed} fail`,
    );
  });

  // Après toutes les faces : part des scans qui viennent d'être écrits.
  if (!opts.cardsRoot) {
    // Avant les foils : un masque se pose sur la face affichée.
    await attempt("Langue des faces", async () => {
      rawLog.info("── Pokémon — faces françaises qui montrent l'anglais");
      const foreign = await syncForeignFaces({
        onProgress: (message) => rawLog.info(`   ${message}`),
      });
      const total = Object.values(foreign.foreign).reduce((n, c) => n + c, 0);
      rawLog.info(
        `   langue des faces : ${foreign.faces} relues (${foreign.sets} séries), ${total} anglaises écartées du français`,
      );
    });
    const foils = [
      ["foils absents de TCG Live", syncReprintFoils],
      ["finitions et foils des cartes japonaises", syncJapaneseFoils],
      ["foils d'avant 2011", syncCommunityFoils],
      ["reverses d'avant 2011", syncReverseFoils],
      ["foils vendus sous le même numéro", syncSoldFoils],
    ] as const;
    for (const [label, sync] of foils) {
      await attempt(`Pokémon ${label}`, async () => {
        rawLog.info(`── Pokémon — ${label}`);
        await sync({ onProgress: (message) => rawLog.info(`   ${message}`) });
      });
    }
  }

  // Index new faces + clear ghost `print_assets.art` (basename without file).
  const assetsSynced = syncTcgdexPrintAssetsFromDisk({
    cardsRoot: opts.cardsRoot,
    languages: ["fr", "en", "ja"],
  });
  rawLog.info(`── print_assets sync-from-disk — ${assetsSynced} rows`);

  // Rebuild only the live data root index (custom cardsRoot = tests).
  const shouldRebuild = opts.rebuildIndex !== false && !opts.cardsRoot;
  const index = shouldRebuild ? rebuildPokemonCardsIndex() : { cards: 0 };
  if (shouldRebuild) {
    rawLog.info(`── cards-index.json — ${index.cards} bundles`);
  }

  if (failures.length > 0) {
    rawLog.warn(
      `── Pokémon paper faces — ${failures.length} source(s) en échec : ${failures.map((f) => f.source).join(", ")}`,
    );
  }

  return {
    failures,
    mcdoLists,
    tcgdex,
    mcdn,
    pokemoncom,
    pokecardex,
    pokecardexRetail,
    coleka,
    tcgplayer,
    pokemontcg,
    pkmcards,
    trainersJa,
    limitlessJa,
    dittobaseJa,
    alamedyangJa,
    pokellectorJa,
    pokecardexJa,
    pokemontcgGaps,
    cardnexus,
    pokecardexGaps,
    tcgplayerGaps,
    checkedScans,
    indexCards: index.cards,
  };
}
