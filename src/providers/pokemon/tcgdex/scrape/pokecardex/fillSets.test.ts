import { describe, expect, it } from "vitest";
import { mkdtempSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  fillPokecardexFacesForSet,
  listPokecardexRetailFillTargets,
  pokecardexScanForPrint,
  pokecardexSeriesCodeForSet,
  removeForeignPokecardexFaces,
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

  it("maps the DP, HGSS and Nintendo Black Star promos to their PR* folders", () => {
    // Vérifié 2026-11-28 : PRDP/FR/1 Tortipouss (dpp DP01), PRHS/FR/1 Ho-Oh
    // (hgssp HGSS01), PRNI/FR/3 Arcko (np 3).
    expect(pokecardexSeriesCodeForSet("dpp")).toBe("PRDP");
    expect(pokecardexSeriesCodeForSet("hgssp")).toBe("PRHS");
    expect(pokecardexSeriesCodeForSet("np")).toBe("PRNI");
  });

  it("keeps XY Black Star off PokéCardex: its FR folder mixes English scans", () => {
    // PRXY/FR/199 est la carte anglaise (Camerupt Spirit Link) ; la vraie
    // FR est sur TCGdex (fr/xy/xyp/XY199). Une face EN n'entre jamais en FR.
    expect(pokecardexSeriesCodeForSet("xyp")).not.toBe("PRXY");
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

describe("removeForeignPokecardexFaces", () => {
  it("retire la face anglaise d'un kit français, et elle seule", async () => {
    const root = path.join(
      mkdtempSync(path.join(os.tmpdir(), "poke-pcdx-foreign-")),
      "cards",
    );
    // TK7-S/FR est anglais en entier ; TK8-LA/FR seulement au rang 14.
    for (const [setId, localIds] of [
      ["tk-xy-b", ["1"]],
      ["tk-xy-latia", ["13", "14"]],
    ] as const) {
      await fillPokecardexFacesForSet({
        setId,
        localIds,
        lang: "fr",
        cardsRoot: root,
        downloadImage: async () => Buffer.alloc(800, 1),
      });
    }
    const face = (setId: string, folder: string, source = "pokecardex") =>
      path.join(root, "fr", setId, folder, `art.${source}.jpg`);
    writeFileSync(face("tk-xy-b", "001", "coleka"), Buffer.alloc(800, 1));

    expect(removeForeignPokecardexFaces({ lang: "fr", cardsRoot: root })).toBe(
      2,
    );
    expect(existsSync(face("tk-xy-b", "001"))).toBe(false);
    expect(existsSync(face("tk-xy-latia", "014"))).toBe(false);
    expect(existsSync(face("tk-xy-latia", "013"))).toBe(true);
    expect(existsSync(face("tk-xy-b", "001", "coleka"))).toBe(true);
    expect(removeForeignPokecardexFaces({ lang: "fr", cardsRoot: root })).toBe(
      0,
    );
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

  it("leaves out the English scans PokéCardex files under FR", () => {
    // Vérifié 2026-11-28 sur la planche : PRHS/FR/6, 12, 13, 16, 17 sont les
    // cartes anglaises (Noctowl, Cleffa, Smoochum, Plusle, Minun).
    const hgssp = listPokecardexRetailFillTargets({ language: "fr" }).find(
      (t) => t.setId === "hgssp",
    );
    expect(hgssp?.localIds).toContain("HGSS01");
    for (const id of ["HGSS06", "HGSS12", "HGSS13", "HGSS16", "HGSS17"]) {
      expect(hgssp?.localIds).not.toContain(id);
    }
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
