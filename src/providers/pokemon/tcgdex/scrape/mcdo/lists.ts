/**
 * Listes McDonald's refaites par la Sync (`data/pokemon/sources/`) :
 *
 * - `pokecardex-mcdo.json` : séries « McDonald's » de l'index PokéCardex déjà
 *   relu, rattachées au set catalogue par le crosswalk appris (ADR-029) ;
 * - `pokemoncom-mcdo.json` : vignettes officielles des actualités pokemon.com ;
 * - `coleka-mcdo-fr.json` : feuilles françaises de la rubrique Coleka.
 *
 * Une série suivante (« M27 »…) arrive donc sans changement de code.
 */
import { load } from "cheerio";

import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { packStagingDir } from "@/lib/packPaths";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";
import { COLEKA_ORIGIN } from "@/providers/pokemon/tcgdex/scrape/coleka/parseColekaPokemon";
import { fetchColekaListingHtml } from "@/providers/shared/coleka/listingFetch";
import type { SetCrosswalk } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import { readSetCrosswalk } from "@/providers/shared/setCrosswalk/store";
import {
  defineSyncedLists,
  mergeListRows,
  syncedList,
} from "@/providers/shared/syncedLists";

import type {
  ColekaMcdoBranch,
  ColekaMcdoLedger,
} from "../coleka/scrapeColekaPokemonFaces";
import type { PokemonComMcdoCampaign, PokemonComMcdoLedger } from "../faces";
import type {
  PokecardexMcdoCampaign,
  PokecardexMcdoLedger,
} from "../pokecardex/fillMcdo";
import { POKECARDEX_SCANS_ORIGIN } from "../pokecardex/scanUrl";
import {
  POKECARDEX_SERIES_INDEX_URL,
  refreshPokecardexSeriesIndex,
  type PokecardexSeriesIndex,
} from "../pokecardex/seriesIndex";
import {
  learnPokecardexSetCrosswalk,
  POKECARDEX_CROSSWALK_SOURCE,
} from "../setCrosswalks";

const today = () => new Date().toISOString().slice(0, 10);

// ── PokéCardex ───────────────────────────────────────────────────────────

/**
 * Une campagne FR et une EN par série McDonald's rattachée à un set. Les
 * séries `…US` (jamais imprimées en français) restent au comblement commun.
 */
export function pokecardexMcdoCampaigns(
  index: Pick<PokecardexSeriesIndex, "series">,
  crosswalk: Pick<SetCrosswalk, "links">,
): PokecardexMcdoCampaign[] {
  const setOf = new Map(crosswalk.links.map((link) => [link.code, link.setId]));
  return index.series.flatMap((series) => {
    const setId = setOf.get(series.code);
    const year = /\b(20\d{2})\b/.exec(series.name ?? "")?.[1];
    if (
      !setId ||
      !year ||
      !/mcdonald/i.test(series.group ?? "") ||
      /US$/.test(series.code) ||
      series.cards.length === 0
    ) {
      return [];
    }
    const base = {
      seriesCode: series.code,
      setId,
      cardCount: series.cards.length,
    };
    const id = series.code.toLowerCase();
    return [
      {
        id: `${id}-fr`,
        ...base,
        lang: "fr",
        zone: "FR" as const,
        label: `Promo McDonald's ${year} FR (PokéCardex ${series.code})`,
      },
      {
        id: `${id}-en`,
        ...base,
        lang: "en",
        zone: "US" as const,
        label: `McDonald's Collection ${year} EN (PokéCardex ${series.code})`,
      },
    ];
  });
}

// ── pokemon.com ──────────────────────────────────────────────────────────

/** Actualités officielles qui publient les vignettes d'une campagne. */
const POKEMON_COM_NEWS = [
  {
    id: "mcdo-2023-en",
    setId: "2023sv",
    label: "Match Battle Returns — McDonald's Collection 2023 EN",
    newsUrl:
      "https://www.pokemon.com/us/news/pokemon-tcg-match-battle-returns-to-mcdonalds-happy-meals",
  },
  {
    id: "mcdo-2025-en",
    setId: "2024sv",
    label: "Dragon Discovery — McDonald's Collection 2024 EN",
    newsUrl:
      "https://www.pokemon.com/us/news/mcdonalds-pokemon-happy-meals-collaboration",
  },
] as const;

const POKEMON_COM_TILE =
  /(https:\/\/mcdn\.pokemon\.com\/[^"'\\\s&]*?\/content-assets)\/([^"'\\\s&]*happy-meal\/[^"'\\\s&]*\/full\/)(\d{2})-([a-z]{2})\.png/g;

/** Vignettes d'une actualité : dossier, langue et nombre de cartes suivies. */
export function parsePokemonComMcdoTiles(html: string): {
  baseUrl: string;
  pathTemplate: string;
  lang: string;
  cardCount: number;
} | null {
  const numbers = new Set<number>();
  let first: RegExpMatchArray | null = null;
  for (const tile of html.matchAll(POKEMON_COM_TILE)) {
    first ??= tile;
    if (tile[2] === first[2] && tile[4] === first[4]) {
      numbers.add(Number(tile[3]));
    }
  }
  // Une suite trouée donnerait des numéros faux : la page est écartée.
  if (!first || Math.max(...numbers) !== numbers.size) return null;
  return {
    baseUrl: first[1]!,
    pathTemplate: `${first[2]}{nn}-${first[4]}.png`,
    lang: first[4]!,
    cardCount: numbers.size,
  };
}

// ── Coleka ───────────────────────────────────────────────────────────────

const COLEKA_MCDO_URL = `${COLEKA_ORIGIN}/fr/cartes-de-collection/cartes-pokemon/cartes-mc-donald-s_r241`;

/**
 * Feuilles françaises (« Promo 2023 M23fr ») de la rubrique, chacune avec le
 * set de la série PokéCardex de même code.
 */
export function parseColekaMcdoBranches(
  html: string,
  setIdByCode: ReadonlyMap<string, string>,
): ColekaMcdoBranch[] {
  const $ = load(html);
  return $("li.r25p-tuile a[href]")
    .toArray()
    .flatMap((node) => {
      const listingPath = $(node).attr("href") ?? "";
      const code = /\/promo-\d{4}-(m\d{2})fr_r\d+$/.exec(listingPath)?.[1];
      const setId = code && setIdByCode.get(code.toUpperCase());
      const listedCount = Number($(node).closest("li").attr("data-nbi"));
      if (!code || !setId || !listedCount) return [];
      return [
        {
          id: `${code}fr`,
          setId,
          lang: "fr",
          label: $(node).find(".r25p-titre").text().trim(),
          url: `${COLEKA_ORIGIN}${listingPath}`,
          listingPath,
          listedCount,
          scrape: true,
        },
      ];
    });
}

// ── Déclaration ──────────────────────────────────────────────────────────

const byId = (row: { id: string }) => row.id;

export const pokemonMcdoLists = defineSyncedLists(POKEMON_PACK_ID, [
  syncedList<PokecardexMcdoLedger>({
    file: "pokecardex-mcdo.json",
    label: "PokéCardex McDonald's",
    url: POKECARDEX_SERIES_INDEX_URL,
    refresh: async (previous) => {
      // Index gardé 30 jours : le plus souvent aucune requête.
      const index = await refreshPokecardexSeriesIndex();
      const learned = learnPokecardexSetCrosswalk({ index });
      const campaigns = learned
        ? pokecardexMcdoCampaigns(index, learned.crosswalk)
        : [];
      if (campaigns.length === 0) return null;
      return {
        ...previous,
        source: "PokéCardex — scans McDonald's",
        observed: today(),
        scansOrigin: POKECARDEX_SCANS_ORIGIN,
        campaigns: mergeListRows(previous?.campaigns, campaigns, byId),
      };
    },
  }),
  syncedList<PokemonComMcdoLedger>({
    file: "pokemoncom-mcdo.json",
    label: "pokemon.com McDonald's",
    url: POKEMON_COM_NEWS[0].newsUrl,
    refresh: async (previous) => {
      const campaigns: PokemonComMcdoCampaign[] = [];
      let baseUrl = previous?.baseUrl;
      for (const news of POKEMON_COM_NEWS) {
        const html = await fetchHtmlPage(news.newsUrl);
        const tiles = html ? parsePokemonComMcdoTiles(html) : null;
        if (!tiles) continue;
        const { baseUrl: origin, ...facts } = tiles;
        baseUrl = origin;
        campaigns.push({ ...news, ...facts });
      }
      if (!baseUrl || campaigns.length === 0) return null;
      return {
        ...previous,
        source: "pokemon.com — actualités Happy Meal",
        observed: today(),
        baseUrl,
        campaigns: mergeListRows(previous?.campaigns, campaigns, byId),
      };
    },
  }),
  syncedList<ColekaMcdoLedger>({
    file: "coleka-mcdo-fr.json",
    label: "Coleka McDonald's",
    url: COLEKA_MCDO_URL,
    refresh: async (previous) => {
      const html = await fetchColekaListingHtml(
        COLEKA_MCDO_URL,
        `${packStagingDir(POKEMON_PACK_ID)}/coleka-mcdo-index.html`,
        false,
      );
      const crosswalk = readSetCrosswalk(
        POKEMON_PACK_ID,
        POKECARDEX_CROSSWALK_SOURCE,
        "fr",
      );
      const branches = html
        ? parseColekaMcdoBranches(
            html,
            new Map(crosswalk?.links.map((link) => [link.code, link.setId])),
          )
        : [];
      if (branches.length === 0) return null;
      return {
        ...previous,
        source: "Coleka — Cartes Mc Donald's (FR)",
        observed: today(),
        branches: mergeListRows(previous?.branches, branches, byId),
      };
    },
  }),
]);
