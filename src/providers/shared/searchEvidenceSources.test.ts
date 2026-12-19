import { beforeEach, describe, expect, it, vi } from "vitest";

const getFreshProviderEvidence = vi.fn();
const putProviderEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", () => ({
  PROVIDER_EVIDENCE_DETAIL_KIND: "detail",
  PROVIDER_EVIDENCE_SEARCH_KIND: "search",
  PROVIDER_EVIDENCE_SEARCH_TTL_MS: 30 * 60 * 1000,
  getFreshProviderEvidence: (...args: unknown[]) =>
    getFreshProviderEvidence(...args),
  putProviderEvidence: (...args: unknown[]) => putProviderEvidence(...args),
}));

import * as babelio from "@/providers/babelio/durableEvidence";
import * as backmarket from "@/providers/backmarket/durableEvidence";
import * as bdovore from "@/providers/bdovore/durableEvidence";
import * as bedetheque from "@/providers/bedetheque/durableEvidence";
import * as booknode from "@/providers/booknode/durableEvidence";
import * as chasse from "@/providers/chasseauxlivres/durableEvidence";
import * as chocobonplan from "@/providers/chocobonplan/durableEvidence";
import * as ebay from "@/providers/commerce/ebay/durableEvidence";
import * as pricecharting from "@/providers/commerce/pricecharting/durableEvidence";
import * as decitre from "@/providers/decitre/durableEvidence";
import * as freakxy from "@/providers/freakxy/durableEvidence";
import * as fullset from "@/providers/fullset/durableEvidence";
import * as howlongtobeat from "@/providers/howlongtobeat/durableEvidence";
import * as izneo from "@/providers/izneo/durableEvidence";
import * as ledenicheur from "@/providers/ledenicheur/durableEvidence";
import * as okkazeo from "@/providers/okkazeo/durableEvidence";
import * as planetebd from "@/providers/planetebd/durableEvidence";
import * as senscritique from "@/providers/senscritique/durableEvidence";

type Row = Record<string, unknown>;
type Source = {
  id: string;
  read: (url: string) => Promise<unknown>;
  promote: (url: string, rows: never) => Promise<void>;
  /** URL de recherche reconnues, y compris non analysables. */
  accepted: string[];
  refused: string[];
  row: Row;
  /** Modifications de `row` qui rendent la preuve irrecevable. */
  badFields: Row[];
  /** Modifications de `row` sans effet sur la validité. */
  goodFields?: Row[];
};

/** Ce que chaque source accepte de relire et d'écrire, figé par source. */
const SOURCES: Source[] = [
  {
    id: "babelio",
    read: babelio.babelioSearchEvidence.read,
    promote: babelio.babelioSearchEvidence.promote,
    accepted: [babelio.babelioSearchEvidenceUrl(" naruto ")],
    refused: ["https://www.babelio.com/recherche.php?term=%20"],
    row: { id: "1", title: "", url: "/l/1", authors: ["A"], copies: 3 },
    badFields: [
      { id: " " },
      { url: "" },
      { authors: "A" },
      { authors: [1] },
      { authors: null },
      { copies: "3" },
      { ratingValue: "4" },
      { coverUrl: null },
    ],
    goodFields: [{ authors: [] }, { authors: undefined }],
  },
  {
    id: "backmarket",
    read: backmarket.backMarketSearchEvidence.read,
    promote: backmarket.backMarketSearchEvidence.promote,
    accepted: ["https://www.backmarket.fr/fr-fr/search?q=wii", "/search"],
    refused: ["https://www.backmarket.fr/fr-fr/p/wii"],
    row: { title: "", priceCents: 100, currency: "EUR", sourceUrl: "/p" },
    badFields: [
      { priceCents: Number.NaN },
      { priceCents: "100" },
      { currency: null },
      { sourceUrl: " " },
    ],
    goodFields: [{ grade: null }, { grade: 1 }],
  },
  {
    id: "bdovore",
    read: bdovore.bdovoreSeriesEvidence.read,
    promote: bdovore.bdovoreSeriesEvidence.promote,
    accepted: [
      "https://www.bdovore.com/getjson?data=Serie&term=x",
      "/getjson?data=serie&term=x",
    ],
    refused: [
      "https://www.bdovore.com/getjson?data=Album&term=x",
      "https://www.bdovore.com/getjson?data=Serie&term=",
    ],
    row: { id: "1", label: "Naruto" },
    badFields: [{ id: 1 }, { id: " " }, { label: "" }],
  },
  {
    id: "bedetheque",
    read: bedetheque.bedethequeSeriesEvidence.read,
    promote: bedetheque.bedethequeSeriesEvidence.promote,
    accepted: ["https://www.bedetheque.com/ajax/tout?term=x"],
    refused: ["https://www.bedetheque.com/ajax/tout?q=x"],
    row: { id: 1, label: "Naruto" },
    badFields: [{ id: "1" }, { id: Number.POSITIVE_INFINITY }, { label: " " }],
  },
  {
    id: "booknode",
    read: booknode.booknodeSearchEvidence.read,
    promote: booknode.booknodeSearchEvidence.promote,
    accepted: [
      "https://booknode.com/qsearch/ajax_quicksearch.php?search=x",
      "/qsearch/ajax_quicksearch.php?search=x",
    ],
    refused: [
      "https://booknode.com/qsearch/ajax_quicksearch.php?search=",
      "https://booknode.com/search?q=x",
    ],
    row: { title: "", url: "/l" },
    badFields: [{ title: null }, { url: " " }],
  },
  {
    id: "chasseauxlivres",
    read: chasse.readChasseSearchEvidence,
    promote: chasse.promoteChasseSearchEvidence,
    accepted: [
      "https://www.chasse-aux-livres.fr/search?query=x&catalog=fr",
      "/search?query=x",
    ],
    refused: ["https://www.chasse-aux-livres.fr/prix/1/x", "/search/?query=x"],
    row: { name: "", productUrl: "/p" },
    badFields: [{ name: 1 }, { productUrl: "" }],
    goodFields: [{ coverUrl: 1 }],
  },
  {
    id: "chocobonplan",
    read: chocobonplan.readChocoBonPlanSearchEvidence,
    promote: chocobonplan.promoteChocoBonPlanSearchEvidence,
    accepted: [
      chocobonplan.chocoBonPlanSearchEvidenceUrl("x"),
      "chocobonplan.com?q=x",
    ],
    refused: [
      "https://autre.example/search?q=x",
      "https://www.chocobonplan.com/x?q=x",
    ],
    row: { title: "a", url: "/p", image: "", objectID: "" },
    badFields: [{ title: " " }, { url: "" }, { image: null }, { objectID: 1 }],
  },
  {
    id: "ebay",
    read: ebay.readEbayBrowseSearchEvidence,
    promote: ebay.promoteEbayBrowseSearchEvidence,
    accepted: [
      ebay.ebayBrowseSearchEvidenceUrl({ gtin: "123" }),
      ebay.ebayBrowseSearchEvidenceUrl({ q: "x" }),
      ebay.ebayBrowseSearchEvidenceUrl({ epid: "9" }),
      "item_summary/search?q=x",
    ],
    refused: [
      ebay.ebayBrowseSearchEvidenceUrl({}),
      "https://api.ebay.com/item/1?q=x",
    ],
    row: {
      title: null,
      image: { imageUrl: "i" },
      price: { value: "1", currency: "EUR" },
      thumbnailImages: [{ imageUrl: null }],
    },
    badFields: [
      { title: 1 },
      { image: "i" },
      { price: { value: 1 } },
      { thumbnailImages: {} },
      { thumbnailImages: [{ imageUrl: 1 }] },
    ],
  },
  {
    id: "pricecharting",
    read: pricecharting.readPriceChartingSearchEvidence,
    promote: pricecharting.promotePriceChartingSearchEvidence,
    accepted: ["https://www.pricecharting.com/search-products?q=x"],
    refused: ["https://www.pricecharting.com/game/wii/x"],
    row: { id: "", gamePath: "", title: "", platform: "" },
    badFields: [{ id: 1 }, { gamePath: null }, { platform: undefined }],
  },
  {
    id: "decitre",
    read: decitre.decitreSearchEvidence.read,
    promote: decitre.decitreSearchEvidence.promote,
    accepted: ["https://www.decitre.fr/search?search=x", "/search?search=x"],
    refused: ["https://www.decitre.fr/search/plus?search=x"],
    row: { title: "", productUrl: "/p", priceCents: 1, author: "A" },
    badFields: [{ productUrl: " " }, { priceCents: "1" }, { author: null }],
  },
  {
    id: "freakxy",
    read: freakxy.freakxySearchEvidence.read,
    promote: freakxy.freakxySearchEvidence.promote,
    accepted: ["https://www.freakxy.fr/catalogsearch/result/?q=x"],
    refused: ["https://www.freakxy.fr/catalogsearch/result/?q="],
    row: { name: "a", coverUrl: null, priceCents: null },
    badFields: [{ name: " " }, { priceCents: "1" }],
  },
  {
    id: "fullset",
    read: fullset.fullSetSearchEvidence.read,
    promote: fullset.fullSetSearchEvidence.promote,
    accepted: [fullset.fullSetSearchEvidenceUrl("x"), "full-set.net?q=x"],
    refused: ["https://autre.example/recherche.php?q=x", "/recherche.php?q=x"],
    row: { url: "/p", title: "a", year: "1999" },
    badFields: [{ title: "" }, { year: 1999 }],
  },
  {
    id: "howlongtobeat",
    read: howlongtobeat.readHowLongToBeatSearchEvidence,
    promote: howlongtobeat.promoteHowLongToBeatSearchEvidence,
    accepted: [
      howlongtobeat.howLongToBeatSearchEvidenceUrl({
        query: "x",
        platform: "Wii",
      }),
      "howlongtobeat.com?q=x",
    ],
    refused: ["https://autre.example/search?q=x", "/search?q=x"],
    row: { game_id: 1, game_name: "a", comp_main: 10, game_alias: "" },
    badFields: [
      { game_id: "1" },
      { game_id: Number.NaN },
      { game_name: " " },
      { game_alias: null },
      { comp_100: "1" },
      { release_world: null },
    ],
    goodFields: [{ comp_main: Number.NaN }],
  },
  {
    id: "izneo",
    read: izneo.izneoSearchEvidence.read,
    promote: izneo.izneoSearchEvidence.promote,
    accepted: [izneo.izneoSearchEvidenceUrl("x"), "izneo.com?q=x"],
    refused: ["https://autre.example/search?q=x", "/search?q=x"],
    row: { id: "1", title: "a", ratingValue: 4 },
    badFields: [{ title: " " }, { ratingValue: "4" }, { slug: null }],
  },
  {
    id: "ledenicheur",
    read: ledenicheur.leDenicheurSearchEvidence.read,
    promote: ledenicheur.leDenicheurSearchEvidence.promote,
    accepted: [
      ledenicheur.leDenicheurSearchEvidenceUrl("x"),
      "ledenicheur.fr?q=x",
    ],
    refused: ["https://autre.example/search?q=x", "/search?q=x"],
    row: { pathName: "/p", name: null, priceSummary: { regular: "1" } },
    badFields: [
      { pathName: " " },
      { name: 1 },
      { priceSummary: 1 },
      { priceSummary: { count: "1" } },
    ],
    goodFields: [{ pathName: null, externalUri: "https://x" }],
  },
  {
    id: "okkazeo",
    read: okkazeo.okkazeoSearchEvidence.read,
    promote: okkazeo.okkazeoSearchEvidence.promote,
    accepted: [
      "https://www.okkazeo.com/jeux/resultats?ean=1",
      "https://www.okkazeo.com/jeux/resultats?titre_jeu=x",
    ],
    refused: ["https://www.okkazeo.com/jeux/resultats?page=2"],
    row: { url: "/p" },
    badFields: [{ url: "" }, { gameId: 1 }],
  },
  {
    id: "planetebd",
    read: planetebd.planetebdSearchEvidence.read,
    promote: planetebd.planetebdSearchEvidence.promote,
    accepted: [
      "https://www.planetebd.com/recherche?mot-clef=x",
      "/recherche?mot-clef=x",
    ],
    refused: ["https://www.planetebd.com/recherche?mot-clef=", "/recherche"],
    row: { id: "1", title: "", url: "/p", ratingStars: 4 },
    badFields: [{ id: "" }, { ratingStars: "4" }],
  },
  {
    id: "senscritique",
    read: senscritique.sensCritiqueSearchEvidence.read,
    promote: senscritique.sensCritiqueSearchEvidence.promote,
    accepted: [
      senscritique.sensCritiqueSearchEvidenceUrl({ keywords: "x" }),
      "senscritique.com?keywords=x",
    ],
    refused: [
      "https://autre.example/search?keywords=x",
      "/search?keywords=x",
      "https://www.senscritique.com/search?q=x",
    ],
    row: { id: 1, title: "", url: "/p", year: 2000 },
    badFields: [
      { id: Number.NaN },
      { url: " " },
      { year: "2000" },
      { coverUrl: null },
    ],
  },
];

describe.each(SOURCES)("preuve de recherche — $id", (source) => {
  beforeEach(() => {
    getFreshProviderEvidence.mockReset();
    putProviderEvidence.mockReset();
  });

  const url = source.accepted[0];
  const readBack = (yieldJson: unknown) => {
    getFreshProviderEvidence.mockResolvedValueOnce({
      kind: "search",
      yieldJson,
    });
    return source.read(url);
  };

  it("n'écrit que sous une URL de recherche de la source", async () => {
    const rows = [source.row] as never;
    for (const refused of source.refused) await source.promote(refused, rows);
    expect(putProviderEvidence).not.toHaveBeenCalled();

    for (const accepted of source.accepted) {
      await source.promote(accepted, rows);
      expect(putProviderEvidence).toHaveBeenLastCalledWith({
        providerId: source.id,
        url: accepted,
        kind: "search",
        yieldJson: rows,
        ttlMs: 30 * 60 * 1000,
      });
    }
    expect(putProviderEvidence).toHaveBeenCalledTimes(source.accepted.length);
  });

  it("ne relit que des résultats de la forme attendue", async () => {
    const valid = [{}, ...(source.goodFields ?? [])];
    for (const change of valid) {
      const rows = [{ ...source.row, ...change }];
      expect(await readBack(rows), JSON.stringify(change)).toEqual(rows);
    }
    for (const change of source.badFields) {
      const rows = [source.row, { ...source.row, ...change }];
      expect(await readBack(rows), JSON.stringify(change)).toBeNull();
    }
    expect(await readBack([null])).toBeNull();
    expect(await readBack(source.row)).toBeNull();
  });
});
