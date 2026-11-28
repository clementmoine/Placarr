import { describe, expect, it } from "vitest";
import { mkdtempSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  fillPokecardexFacesForSet,
  listPokecardexRetailFillTargets,
  pokecardexScanForPrint,
  pokecardexSeriesCodeForSet,
} from "./fillSets";

describe("pokecardexSeriesCodeForSet", () => {
  it("uses curated aliases for POP / Wizards promos", () => {
    expect(pokecardexSeriesCodeForSet("pop1")).toBe("POP1");
    expect(pokecardexSeriesCodeForSet("basep")).toBe("WBP");
  });

  it("maps Call of Legends and SM Black Star to intl scan folders", () => {
    expect(pokecardexSeriesCodeForSet("col1")).toBe("CL");
    expect(pokecardexSeriesCodeForSet("smp")).toBe("PRSM");
  });

  it("uses hyphenated PokéCardex codes for trainer kits", () => {
    expect(pokecardexSeriesCodeForSet("tk-ex-latia")).toBe("TK1-LA");
    expect(pokecardexSeriesCodeForSet("tk-ex-latio")).toBe("TK1-LO");
    expect(pokecardexSeriesCodeForSet("tk-xy-n")).toBe("TK6-B");
    expect(pokecardexSeriesCodeForSet("tk.xy.w")).toBe("TK7-G");
    expect(pokecardexSeriesCodeForSet("tk.sm.r")).toBe("TK10-R");
  });

  it("does not guess kit codes from TCGdex abbr (TK4R ≠ TK4-R)", () => {
    expect(pokecardexSeriesCodeForSet("tk-hs-r")).toBeNull();
  });

  it("reads officialAbbr from the logo index for DP", () => {
    expect(pokecardexSeriesCodeForSet("dp1")).toBe("DP");
    expect(pokecardexSeriesCodeForSet("dp2")).toBe("MT");
  });
});

describe("fillPokecardexFacesForSet", () => {
  it("writes art.pokecardex.jpg from the scan CDN", async () => {
    const root = path.join(
      mkdtempSync(path.join(os.tmpdir(), "poke-pcdx-set-")),
      "cards",
    );
    const report = await fillPokecardexFacesForSet({
      setId: "dp1",
      localIds: ["1"],
      lang: "fr",
      seriesCode: "DP",
      cardsRoot: root,
      downloadImage: async () => Buffer.alloc(800, 1),
    });
    expect(report.written).toBe(1);
    expect(
      existsSync(path.join(root, "fr", "dp1", "001", "art.pokecardex.jpg")),
    ).toBe(true);
  });
});

describe("listPokecardexRetailFillTargets", () => {
  it("skips McDo year-sets (handled by fillMcdo)", () => {
    const ids = listPokecardexRetailFillTargets({ language: "fr" }).map(
      (t) => t.setId,
    );
    expect(ids.some((id) => /^\d{4}/.test(id))).toBe(false);
    expect(ids).toContain("tk-ex-latia");
  });

  it("skips Shining Legends (no intl PokéCardex scans)", () => {
    const ids = listPokecardexRetailFillTargets({ language: "fr" }).map(
      (t) => t.setId,
    );
    expect(ids).not.toContain("sm3.5");
  });
});

describe("pokecardexScanForPrint (crosswalk appris)", () => {
  const crosswalk = {
    version: 1 as const,
    sourceId: "pokecardex",
    lang: "fr",
    observedAt: "2026-11-28T00:00:00.000Z",
    links: [
      {
        setId: "basep",
        code: "PRWC",
        agreed: 25,
        sourceCards: 53,
        catalogueCards: 26,
        score: 0.96,
        basis: "content" as const,
        url: "https://www.pokecardex.com/series/PRWC",
      },
      {
        setId: "ecard2",
        code: "AQ",
        agreed: 186,
        sourceCards: 186,
        catalogueCards: 186,
        score: 1,
        basis: "content" as const,
        url: "https://www.pokecardex.com/series/AQ",
      },
    ],
    cards: [
      { setId: "basep", localId: "2", code: "PRWC", key: "2", url: null },
      { setId: "ecard2", localId: "144", code: "AQ", key: "148", url: null },
    ],
  };

  it("le contenu appris l'emporte sur l'alias curé contredit (basep ≠ WBP)", () => {
    expect(
      pokecardexScanForPrint({
        setId: "basep",
        localId: "2",
        crosswalk,
        aliases: { basep: "WBP" },
      }),
    ).toEqual({ code: "PRWC", file: "2", basis: "learned" });
  });

  it("une carte non attestée d'un set rattaché reste vide", () => {
    expect(
      pokecardexScanForPrint({ setId: "basep", localId: "9", crosswalk }),
    ).toBeNull();
  });

  it("suit le rang PokéCardex, pas le numéro (AQ 144 → 148)", () => {
    expect(
      pokecardexScanForPrint({ setId: "ecard2", localId: "144", crosswalk }),
    ).toEqual({ code: "AQ", file: "148", basis: "learned" });
  });

  it("sans lien appris : alias curé, sauf si le code est rattaché ailleurs", () => {
    expect(
      pokecardexScanForPrint({
        setId: "tk-ex-latia",
        localId: "3",
        crosswalk,
        aliases: { "tk-ex-latia": "TK1-LA" },
      }),
    ).toEqual({ code: "TK1-LA", file: "3", basis: "legacy" });
    expect(
      pokecardexScanForPrint({
        setId: "neo9",
        localId: "1",
        crosswalk,
        aliases: { neo9: "AQ" },
      }),
    ).toBeNull();
  });
});

describe("fillPokecardexFacesForSet — provenance des faces", () => {
  it("re-télécharge une face prise à une autre URL, puis la garde", async () => {
    const root = path.join(
      mkdtempSync(path.join(os.tmpdir(), "poke-pcdx-prov-")),
      "cards",
    );
    const dir = path.join(root, "fr", "ecard2", "144");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "art.pokecardex.jpg"), Buffer.alloc(800, 9));
    const urls: string[] = [];
    const run = () =>
      fillPokecardexFacesForSet({
        setId: "ecard2",
        lang: "fr",
        cards: [
          {
            localId: "144",
            code: "AQ",
            file: "148",
            legacyUrl: "https://pokecardex-scans.b-cdn.net/sets/AQ/FR/144.jpg",
          },
        ],
        cardsRoot: root,
        downloadImage: async (url) => {
          urls.push(url);
          return Buffer.alloc(800, 1);
        },
      });
    const first = await run();
    expect(first).toMatchObject({ written: 1, replaced: 1 });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(
      /^https:\/\/pokecardex-scans\.b-cdn\.net\/sets\/AQ\/FR\/148\.jpg\?class=/,
    );
    expect(
      existsSync(
        path.join(path.dirname(root), "sources", "pokecardex-faces.fr.json"),
      ),
    ).toBe(true);
    const second = await run();
    expect(second.skipped).toBe(1);
    expect(urls).toHaveLength(1);
  });

  it("garde une face existante quand l'URL apprise est celle d'avant", async () => {
    const root = path.join(
      mkdtempSync(path.join(os.tmpdir(), "poke-pcdx-same-")),
      "cards",
    );
    const dir = path.join(root, "fr", "dp1", "001");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "art.pokecardex.jpg"), Buffer.alloc(800, 9));
    // Même fichier, autre classe d'image : pas de re-téléchargement.
    const url = "https://pokecardex-scans.b-cdn.net/sets/DP/FR/1.jpg?class=md";
    const report = await fillPokecardexFacesForSet({
      setId: "dp1",
      lang: "fr",
      cards: [{ localId: "1", code: "DP", file: "1", legacyUrl: url }],
      cardsRoot: root,
      downloadImage: async () => {
        throw new Error("ne doit pas télécharger");
      },
    });
    expect(report.skipped).toBe(1);
  });
});
