import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  crosswalkCardForPrint,
  crosswalkLinksForSet,
  learnSetCrosswalk,
  reconcileCuratedCodes,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

import {
  parsePokecardexSeriesList,
  parsePokecardexSeriesPage,
  pokecardexCrosswalkSourceSets,
  readPokecardexSeriesIndex,
  refreshPokecardexSeriesIndex,
  POKECARDEX_SERIES_INDEX_URL,
} from "./seriesIndex";

const FIXTURES = path.join(__dirname, "fixtures");
const fixture = (name: string) =>
  readFileSync(path.join(FIXTURES, name), "utf8");

type CatalogueFixture = Record<string, [string, string][]>;
const catalogue = JSON.parse(fixture("catalogue-fr.json")) as CatalogueFixture;
const catalogueSets = Object.entries(catalogue).map(([setId, cards]) => ({
  setId,
  cards: cards.map(([localId, title]) => ({ localId, title })),
}));

describe("parsePokecardexSeriesList", () => {
  it("liste les séries de la zone FR avec code, nom et groupe", () => {
    const series = parsePokecardexSeriesList(fixture("series-index.html"));
    expect(series).toContainEqual({
      code: "PBL",
      name: "Nuit Noire",
      group: "Séries françaises – Méga-Évolution",
      url: "https://www.pokecardex.com/series/PBL",
    });
    expect(series.map((s) => s.code)).toEqual(
      expect.arrayContaining(["PRWC", "WBP", "AQ", "MEP"]),
    );
    // Les zones JP / CHN ont leur propre préfixe d'URL : hors étagère FR.
    expect(series.some((s) => s.url.includes("/series/jp/"))).toBe(false);
  });
});

describe("parsePokecardexSeriesPage", () => {
  it("garde le numéro imprimé, le titre et le rang (= fichier scan)", () => {
    const page = parsePokecardexSeriesPage(fixture("series-AQ.html"));
    expect(page.name).toBe("Aquapolis");
    expect(page.cards).toHaveLength(186);
    expect(page.cards[0]).toEqual({
      number: "1/147",
      title: "Pharamp",
      key: "1",
      url: "https://www.pokecardex.com/carte/5648",
    });
    const multicolore = page.cards.find((c) => c.number === "144/147");
    expect(multicolore).toMatchObject({
      title: "Énergie Multicolore",
      key: "148",
    });
  });
});

describe("crosswalk PokéCardex (fixtures réelles)", () => {
  const sourceSets = pokecardexCrosswalkSourceSets({
    observedAt: "2026-11-28T00:00:00.000Z",
    series: ["AQ", "WBP", "PRWC"].map((code) => ({
      code,
      group: null,
      url: `https://www.pokecardex.com/series/${code}`,
      observedAt: "2026-11-28T00:00:00.000Z",
      ...parsePokecardexSeriesPage(fixture(`series-${code}.html`)),
    })),
  });
  const crosswalk = learnSetCrosswalk({
    sourceId: "pokecardex",
    lang: "fr",
    observedAt: "2026-11-28T00:00:00.000Z",
    sourceSets,
    catalogueSets,
    hints: [{ setId: "basep", code: "WBP" }],
  });

  it("Aquapolis : la carte 144/147 vient du fichier AQ/FR/148", () => {
    expect(crosswalkLinksForSet(crosswalk, "ecard2")[0]).toMatchObject({
      code: "AQ",
      basis: "content",
    });
    expect(crosswalkCardForPrint(crosswalk, "ecard2", "144")?.key).toBe("148");
    expect(crosswalkCardForPrint(crosswalk, "ecard2", "50b")?.key).toBe("51");
    expect(crosswalkCardForPrint(crosswalk, "ecard2", "H1")?.key).toBe("155");
  });

  it("basep : l'alias curé WBP est contredit, le contenu dit PRWC", () => {
    expect(crosswalkLinksForSet(crosswalk, "basep").map((l) => l.code)).toEqual(
      ["PRWC"],
    );
    expect(reconcileCuratedCodes(crosswalk, { basep: "WBP" })).toEqual({
      confirmed: [],
      contradicted: [{ setId: "basep", curated: "WBP", learned: ["PRWC"] }],
      unattested: [],
    });
    expect(crosswalkCardForPrint(crosswalk, "basep", "2")?.code).toBe("PRWC");
  });
});

describe("refreshPokecardexSeriesIndex", () => {
  let previous: string | undefined;

  beforeEach(() => {
    previous = process.env.PLACARR_DATA_DIR;
    process.env.PLACARR_DATA_DIR = mkdtempSync(
      path.join(os.tmpdir(), "pcdx-index-"),
    );
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.PLACARR_DATA_DIR;
    else process.env.PLACARR_DATA_DIR = previous;
  });

  it("ne relit que les séries nouvelles ou périmées", async () => {
    const fetched: string[] = [];
    const pages: Record<string, string> = {
      [POKECARDEX_SERIES_INDEX_URL]: fixture("series-index.html"),
    };
    const fetchHtml = async (url: string) => {
      fetched.push(url);
      return pages[url] ?? fixture("series-WBP.html");
    };
    const first = await refreshPokecardexSeriesIndex({
      fetchHtml,
      delayMs: 0,
      now: new Date("2026-11-28T00:00:00.000Z"),
    });
    const total = first.series.length;
    expect(total).toBeGreaterThan(10);
    expect(fetched).toHaveLength(total + 1);
    expect(readPokecardexSeriesIndex()?.series).toHaveLength(total);

    fetched.length = 0;
    await refreshPokecardexSeriesIndex({
      fetchHtml,
      delayMs: 0,
      now: new Date("2026-12-01T00:00:00.000Z"),
    });
    expect(fetched).toEqual([POKECARDEX_SERIES_INDEX_URL]);
  });

  it("garde l'index précédent quand la liste des séries est injoignable", async () => {
    const result = await refreshPokecardexSeriesIndex({
      fetchHtml: async () => null,
      delayMs: 0,
    });
    expect(result.series).toEqual([]);
    expect(result.listUnavailable).toBe(true);
  });
});
