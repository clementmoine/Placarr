import { describe, expect, it } from "vitest";
import { mkdtempSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  fillPokecardexFacesForSet,
  listPokecardexRetailFillTargets,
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

describe("fillPokecardexFacesForSet", () => {
  it("writes art.pokecardex.jpg from the scan CDN", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "poke-pcdx-set-"));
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
