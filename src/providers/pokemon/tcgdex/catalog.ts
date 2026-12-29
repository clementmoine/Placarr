/**
 * Catalogue hooks for TCGdex identity harvest (`prints.sqlite`).
 *
 * Separate last-run stamp from Live extract (`last-run.json`) so foil sync
 * does not fake-fresh the paper catalogue, and vice versa.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { packLogsDir } from "@/lib/packPaths";
import { catalogMaxAgeMs } from "@/providers/shared/catalogCorpus";
import type {
  ProviderCatalogHooks,
  ProviderCatalogRefreshOpts,
  ProviderCatalogStatus,
} from "@/types/providerModule";

import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";
import { listTcgdexLocalSets, tcgdexDbPath } from "./indexStore";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";
import { hubHooks } from "./catalogueHubHooks";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const tcgdexLog = createLog("tcgdex");

const PRINTS_LAST_RUN = "tcgdex-prints-last-run.json";

function printsLastRunPath(): string {
  return path.join(packLogsDir("pokemon"), PRINTS_LAST_RUN);
}

function printsLastSyncAt(): string | null {
  const file = printsLastRunPath();
  if (!existsSync(file)) return null;
  try {
    const parsed = readJsonFile<{
      finishedAt?: string;
    }>(file);
    return typeof parsed.finishedAt === "string" ? parsed.finishedAt : null;
  } catch {
    return null;
  }
}

function printsDbEmpty(): boolean {
  if (!existsSync(tcgdexDbPath())) return true;
  try {
    return listTcgdexLocalSets("fr").length === 0;
  } catch {
    // Locked by another process — not empty; do not force a sync stampede.
    return false;
  }
}

export function tcgdexCatalogStatus(): ProviderCatalogStatus {
  try {
    if (printsDbEmpty()) {
      return { empty: true, stale: true, lastSyncAt: null };
    }
    const lastSyncAt = printsLastSyncAt();
    if (!lastSyncAt) {
      // DB exists from an old harvest without stamp → stale so auto-sync picks
      // up new sets (e.g. me05.5) instead of sitting forever on aged data.
      return { empty: false, stale: true, lastSyncAt: null };
    }
    const t = Date.parse(lastSyncAt);
    if (!Number.isFinite(t)) {
      return { empty: false, stale: true, lastSyncAt };
    }
    return {
      empty: false,
      stale: Date.now() - t > catalogMaxAgeMs(),
      lastSyncAt,
    };
  } catch (error) {
    tcgdexLog.warn(
      "catalog status skipped (sqlite busy or unreadable):",
      error instanceof Error ? error.message : error,
    );
    return { empty: false, stale: false, lastSyncAt: null };
  }
}

export async function refreshTcgdexCatalog(
  opts?: ProviderCatalogRefreshOpts,
): Promise<void> {
  const { harvestTcgdexCatalogue } = await import("./scrapeCards");
  const { ensureTcgdexSetLogoIndex } = await import("./setLogos");
  const {
    enrichTcgdexCardDetails,
    TCGDEX_DETAIL_ENRICH_AUTO_LIMIT,
    TCGDEX_DETAIL_ENRICH_FORCE_LIMIT,
  } = await import("./enrichCardDetails");
  /*
    Every line goes to the console, which the job runner tees into the admin
    Logs. Each step announces itself and relays the progress the harvest
    already reports: a silent step cannot be told apart from a stuck one.
  */
  const log = (line: string) => rawLog.info(line);
  const progress = (message: string) => log(`   ${message}`);
  const reason = (error: unknown) =>
    error instanceof Error ? error.message : String(error);
  const checkpoint = () => opts?.signal?.throwIfAborted();

  // Manual refresh forces a full re-check; auto only fills gaps / new sets.
  log(`── tcgdex : sets et tirages (${opts?.auto ? "lacunes" : "complet"})`);
  const harvest = await harvestTcgdexCatalogue({
    force: !opts?.auto,
    onProgress: progress,
  });
  checkpoint();

  // Séries que TCGdex ne publie pas encore, attestées par deux autres sources.
  log("── tcgdex : séries absentes de TCGdex");
  let discovered: string[] = [];
  try {
    const { syncDiscoveredPokemonSets } = await import("./discoveredSets");
    const report = await syncDiscoveredPokemonSets({
      signal: opts?.signal,
      onProgress: progress,
    });
    discovered = report.sets;
    progress(
      report.sets.length > 0
        ? `${report.sets.join(", ")} — ${report.added.length} nouvelle(s)`
        : "aucune",
    );
  } catch (error) {
    progress(`découverte ignorée : ${reason(error)}`);
  }
  checkpoint();

  log("── tcgdex : séries japonaises absentes de TCGdex");
  try {
    const { syncJapaneseSets } = await import("./japaneseSets");
    const report = await syncJapaneseSets({
      signal: opts?.signal,
      onProgress: progress,
    });
    progress(`${report.sets} séries, ${report.cards} cartes`);
    if (report.completed.length > 0) {
      progress(`complétées : ${report.completed.join(", ")}`);
    }
    if (report.unattested.length > 0) {
      progress(`une seule source, laissées : ${report.unattested.join(", ")}`);
    }
  } catch (error) {
    progress(`séries japonaises ignorées : ${reason(error)}`);
  }
  checkpoint();

  log("── tcgdex : logos de set");
  try {
    await ensureTcgdexSetLogoIndex({ force: !opts?.auto });
  } catch (error) {
    // Logos are nice-to-have for wordmarks; prints matter more.
    progress(`logos ignorés : ${reason(error)}`);
  }
  checkpoint();

  // Set briefs omit rarity — budgeted per-card fill (autonomie living).
  log("── tcgdex : détails (rareté)");
  const details = await enrichTcgdexCardDetails({
    limit: opts?.auto
      ? TCGDEX_DETAIL_ENRICH_AUTO_LIMIT
      : TCGDEX_DETAIL_ENRICH_FORCE_LIMIT,
    onProgress: progress,
  });
  checkpoint();

  // Fullset.fr FR set titles — HTML index only (`/api` disallowed).
  log("── tcgdex : titres FR (Fullset)");
  let fullsetTitles: {
    matched: number;
    updated: number;
    unmatched: number;
  } | null = null;
  try {
    const { harvestFullsetSets } =
      await import("@/providers/shared/fullset/harvestSets");
    const { applyFullsetPokemonSetTitles } =
      await import("./scrape/fullset/applyFullsetSetTitles");
    await harvestFullsetSets({
      packId: POKEMON_PACK_ID,
      game: "pokemon",
      signal: opts?.signal,
    });
    const applied = applyFullsetPokemonSetTitles();
    fullsetTitles = {
      matched: applied.matched,
      updated: applied.updated,
      unmatched: applied.unmatched,
    };
  } catch (error) {
    progress(`index Fullset indisponible (${reason(error)}) — titres en cache`);
    try {
      const { applyFullsetPokemonSetTitles } =
        await import("./scrape/fullset/applyFullsetSetTitles");
      const applied = applyFullsetPokemonSetTitles();
      fullsetTitles = {
        matched: applied.matched,
        updated: applied.updated,
        unmatched: applied.unmatched,
      };
    } catch (fallbackError) {
      /* overlay is optional — TCGdex identity still stands */
      progress(`titres FR ignorés : ${reason(fallbackError)}`);
    }
  }
  if (fullsetTitles) {
    progress(
      `titres FR : ${fullsetTitles.updated} mis à jour, ${fullsetTitles.matched} reconnus, ${fullsetTitles.unmatched} sans correspondance`,
    );
  }
  try {
    const { syncPokemonCcgtraderSets } = await import("./sources/ccgtrader");
    const sets = await syncPokemonCcgtraderSets({ signal: opts?.signal });
    if (sets) {
      progress(
        `CCG Trader : ${sets.codes} sets reliés, ${sets.unmatched} absents du catalogue`,
      );
    }
  } catch (error) {
    progress(`CCG Trader indisponible (${reason(error)})`);
  }
  checkpoint();

  // Sources des liens entre cartes : le job les range juste après (ADR-060).
  // Un échec garde le relevé précédent.
  const DAY_MS = 86_400_000;
  log("── tcgdex : fiches pour les liens entre cartes");
  try {
    const { syncTcgdexCardFacts } = await import("./cardFacts");
    await syncTcgdexCardFacts({
      maxAgeMs: opts?.auto ? 7 * DAY_MS : DAY_MS,
      signal: opts?.signal,
      onProgress: progress,
    });
  } catch (error) {
    progress(`fiches ignorées : ${reason(error)}`);
  }
  checkpoint();

  log("── tcgdex : Pokémon visibles sur les illustrations (Elite Fourum)");
  try {
    const { syncPokemonCameos } = await import("./scrape/elitefourum/cameos");
    progress(`${await syncPokemonCameos()} cartes`);
  } catch (error) {
    progress(`apparitions ignorées : ${reason(error)}`);
  }
  checkpoint();

  log("── tcgdex : decks officiels (pokemon-tcg-data)");
  try {
    const { syncPokemontcgDecks } = await import("./scrape/pokemontcg/decks");
    progress(`${await syncPokemontcgDecks()} decks`);
  } catch (error) {
    progress(`decks officiels ignorés : ${reason(error)}`);
  }
  checkpoint();

  log("── tcgdex : decks de tournoi (Limitless)");
  try {
    const { syncLimitlessDecks } =
      await import("./scrape/limitless/tournamentDecks");
    progress(`${await syncLimitlessDecks({ signal: opts?.signal })} decks`);
  } catch (error) {
    progress(`decks de tournoi ignorés : ${reason(error)}`);
  }
  checkpoint();

  log(
    `── tcgdex : terminé — ${harvest.sets} sets, ${harvest.prints} tirages, ${details.patched} détails`,
  );

  const logs = packLogsDir("pokemon");
  mkdirSync(logs, { recursive: true });
  writeFileSync(
    printsLastRunPath(),
    `${JSON.stringify({
      finishedAt: new Date().toISOString(),
      auto: Boolean(opts?.auto),
      sets: harvest.sets,
      prints: harvest.prints,
      titles: harvest.titles,
      detailsPatched: details.patched,
      discoveredSets: discovered,
      fullsetTitles,
    })}\n`,
  );
}

export const tcgdexCatalog: ProviderCatalogHooks = {
  dataPack: "pokemon",
  hubHooks,
  status: tcgdexCatalogStatus,
  refresh: refreshTcgdexCatalog,
};
