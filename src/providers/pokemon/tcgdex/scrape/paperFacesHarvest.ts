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
import { fillPokellectorJaFaces } from "./pokellector/fillJaFaces";
import { syncCommunityFoils } from "./communityMasks/syncCommunityFoils";
import { syncReverseFoils } from "./reverses/syncReverseFoils";
import { syncReprintFoils } from "./reprints/syncReprintFoils";
import { syncSoldFoils } from "./soldFoils/syncSoldFoils";
import { fillTcgplayerGapFaces } from "./tcgplayer/fillGapFaces";
import { fillTrainersJaFaces } from "./trainers/fillJaFaces";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export type PokemonPaperFacesReport = {
  tcgdex: Awaited<ReturnType<typeof fillTcgdexCatalogueFaces>>;
  mcdn: Awaited<ReturnType<typeof fillMcdnGalleryFaces>>;
  pokemoncom: Awaited<ReturnType<typeof fillPokemonComMcdoFaces>>;
  pokecardex: Awaited<ReturnType<typeof fillPokecardexMcdoFaces>>;
  pokecardexRetail: Awaited<ReturnType<typeof fillPokecardexRetailFaces>>;
  coleka: Awaited<ReturnType<typeof harvestColekaMcdoFaces>>;
  tcgplayer: Awaited<ReturnType<typeof fillTcgplayerMcdo2023>>;
  pokemontcg: Awaited<ReturnType<typeof fillPokemontcgIoFacesForSet>>[];
  pkmcards: Awaited<ReturnType<typeof fillPkmcardsFaces>>;
  trainersJa: Awaited<ReturnType<typeof fillTrainersJaFaces>>;
  limitlessJa: Awaited<ReturnType<typeof fillLimitlessJaFaces>>;
  dittobaseJa: Awaited<ReturnType<typeof fillDittobaseJaFaces>>;
  alamedyangJa: Awaited<ReturnType<typeof fillAlamedyangJaFaces>>;
  pokellectorJa: Awaited<ReturnType<typeof fillPokellectorJaFaces>>;
  pokecardexJa: Awaited<ReturnType<typeof fillPokecardexJaFaces>>;
  pokemontcgGaps: Awaited<ReturnType<typeof fillPokemontcgGapFaces>>;
  cardnexus: Awaited<ReturnType<typeof fillPokemonCardnexusFaces>>;
  pokecardexGaps: Awaited<ReturnType<typeof fillPokecardexGapFaces>>[];
  tcgplayerGaps: Awaited<ReturnType<typeof fillTcgplayerGapFaces>>;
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

  rawLog.info("── Pokémon paper faces — Coleka McDo FR");
  const coleka = await harvestColekaMcdoFaces({
    force: opts.force,
    cardsRoot: opts.cardsRoot,
    lang: "fr",
  });
  for (const row of coleka) {
    rawLog.info(
      `   Coleka ${row.branch}: ${row.written} écrites / ${row.skipped} skip / ${row.failed} fail (${row.cards} cartes, ${row.pages} pages)`,
    );
  }
  try {
    const tcgdexPrices = await harvestTcgdexMcdoPrices();
    rawLog.info(
      `   TCGdex Cardmarket McDo: ${tcgdexPrices.ledger.withPrintKey} printKey (cote ${tcgdexPrices.ledger.withQuotation})`,
    );
  } catch (err) {
    rawLog.warn(
      `   TCGdex Cardmarket McDo: ${err instanceof Error ? err.message : err}`,
    );
  }

  rawLog.info("── Pokémon paper faces — TCGPlayer McDo 2023 EN");
  const tcgplayer = await fillTcgplayerMcdo2023({
    force: opts.force,
    cardsRoot: opts.cardsRoot,
  });
  rawLog.info(
    `   TCGPlayer 2023sv: ${tcgplayer.written} écrites / ${tcgplayer.skipped} skip / ${tcgplayer.failed} fail`,
  );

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

  rawLog.info("── Pokémon paper faces — Limitless Pocket (unprinted gaps)");
  const pocket = [];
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
    pocket.push(row);
  }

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
        const sets = new Set(learned.crosswalk.links.map((l) => l.setId)).size;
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

  rawLog.info("── Pokémon paper faces — pokemontcg.io EN (gaps)");
  const pokemontcgGaps = await fillPokemontcgGapFaces({
    cardsRoot: opts.cardsRoot,
    onProgress: (message) => rawLog.info(`   ${message}`),
  });
  rawLog.info(
    `   pokemontcg.io EN: ${pokemontcgGaps.written} écrites / ${pokemontcgGaps.unmapped} hors map / ${pokemontcgGaps.failed} fail (${pokemontcgGaps.prints} cibles)`,
  );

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

  // Après PokéCardex, plus net que la photo produit de TCGplayer.
  rawLog.info("── Pokémon paper faces — TCGplayer EN (gaps)");
  const tcgplayerGaps = await fillTcgplayerGapFaces({
    cardsRoot: opts.cardsRoot,
    onProgress: (message) => rawLog.info(`   ${message}`),
  });
  rawLog.info(
    `   TCGplayer EN: ${tcgplayerGaps.written} écrites / ${tcgplayerGaps.unmapped} sans identifiant / ${tcgplayerGaps.ambiguous} ambigus / ${tcgplayerGaps.failed} fail (${tcgplayerGaps.prints} cibles)`,
  );

  // Après toutes les faces : part des scans qui viennent d'être écrits.
  if (!opts.cardsRoot) {
    // Avant les foils : un masque se pose sur la face affichée.
    rawLog.info("── Pokémon — faces françaises qui montrent l'anglais");
    const foreign = await syncForeignFaces({
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    const total = Object.values(foreign.foreign).reduce((n, c) => n + c, 0);
    rawLog.info(
      `   langue des faces : ${foreign.faces} relues (${foreign.sets} séries), ${total} anglaises écartées du français`,
    );
    rawLog.info("── Pokémon — foils absents de TCG Live");
    await syncReprintFoils({
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    rawLog.info("── Pokémon — foils d'avant 2011");
    await syncCommunityFoils({
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    rawLog.info("── Pokémon — reverses d'avant 2011");
    await syncReverseFoils({
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
    rawLog.info("── Pokémon — foils vendus sous le même numéro");
    await syncSoldFoils({
      onProgress: (message) => rawLog.info(`   ${message}`),
    });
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

  return {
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
    indexCards: index.cards,
  };
}
