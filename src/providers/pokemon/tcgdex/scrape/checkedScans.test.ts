import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { POKEMON_FACE_SOURCES } from "../disk/faceChoice";
import {
  checkedScanFor,
  fillCheckedScans,
  readCheckedScans,
  type CheckedScanLedger,
} from "./checkedScans";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

const image = Buffer.alloc(1200, 7);
const print = (setId: string, localId: string, lang = "fr") => ({
  printKey: `pokemon:${setId}-${localId.toLowerCase()}`,
  setId,
  localId,
  lang,
});

function ledger(approved: string | null): CheckedScanLedger {
  return {
    sources: {
      pokepedia: { site: "https://www.pokepedia.fr", approved },
    },
    scans: [
      {
        source: "pokepedia",
        lang: "fr",
        setId: "hgssp",
        image: "https://www.pokepedia.fr/images/{wiki}",
        file: "Carte_Promo_HGSS_{n}.png",
        page: "https://www.pokepedia.fr/Fichier:{file}",
        checked: "2026-12-29",
        cards: ["HGSS06"],
      },
    ],
  };
}

describe("checkedScanFor", () => {
  const real = readCheckedScans();

  it("reconstruit l'adresse MediaWiki d'un fichier", () => {
    // Adresses rendues par l'API de Poképédia le 2026-12-29.
    expect(checkedScanFor(print("hgssp", "HGSS06"), real)?.image).toBe(
      "https://www.pokepedia.fr/images/5/5b/Carte_Promo_HGSS_HGSS06.png",
    );
    expect(checkedScanFor(print("b1", "001"), real)?.image).toBe(
      "https://www.pokepedia.fr/images/4/4e/Carte_M%C3%A9ga-Ascension_001.png",
    );
    expect(checkedScanFor(print("2019sm-fr", "33b"), real)?.image).toBe(
      "https://www.pokepedia.fr/images/4/4b/Carte_Collection_McDonald%27s_2019_%28France%29_33.png",
    );
  });

  it("suit le rang de la source quand il diffère du numéro du catalogue", () => {
    expect(checkedScanFor(print("neo4", "229", "ja"), real)?.image).toContain(
      "/sets_jp/NEO4/24.jpg",
    );
    expect(checkedScanFor(print("tk-sm-r", "1", "en"), real)?.page).toBe(
      "https://www.pokecardex.com/series/TK10-R",
    );
  });

  it("ne répond ni pour une carte non relevée, ni pour une autre langue", () => {
    expect(checkedScanFor(print("hgssp", "HGSS01"), real)).toBeNull();
    expect(checkedScanFor(print("hgssp", "HGSS06", "en"), real)).toBeNull();
    expect(checkedScanFor(print("neo4", "024", "ja"), real)).toBeNull();
  });

  it("ne cite que des sources connues du choix des faces, avec leur page", () => {
    for (const scan of real.scans) {
      expect(POKEMON_FACE_SOURCES).toContain(scan.source);
      expect(real.sources[scan.source]?.site).toMatch(/^https:/);
      expect(scan.page).toMatch(/^https:/);
      expect(scan.checked).toMatch(/^\d{4}-\d\d-\d\d$/);
    }
  });
});

describe("fillCheckedScans", () => {
  const run = async (approved: string | null, buffer: Buffer | null) => {
    const cardsRoot = mkdtempSync(path.join(os.tmpdir(), "checked-scans-"));
    roots.push(cardsRoot);
    const asked: string[] = [];
    const report = await fillCheckedScans({
      cardsRoot,
      ledger: ledger(approved),
      prints: [print("hgssp", "HGSS06"), print("hgssp", "HGSS07")],
      delayMs: 0,
      downloadImage: async (url) => {
        asked.push(url);
        return buffer;
      },
    });
    return { cardsRoot, asked, report };
  };

  it("écrit la face sous le nom de sa source", async () => {
    const { cardsRoot, asked, report } = await run("2026-12-29", image);
    expect(asked).toHaveLength(1);
    expect(report).toMatchObject({ written: 1, failed: 0, waiting: 0 });
    expect(
      existsSync(
        path.join(cardsRoot, "fr", "hgssp", "HGSS06", "art.pokepedia.png"),
      ),
    ).toBe(true);
  });

  it("ne demande rien à une source sans accord du propriétaire", async () => {
    const { asked, report } = await run(null, image);
    expect(asked).toEqual([]);
    expect(report).toMatchObject({ written: 0, waiting: 1 });
    expect(report.waitingSources).toEqual(["pokepedia"]);
  });

  it("compte l'image que la source ne rend plus", async () => {
    const { report } = await run("2026-12-29", null);
    expect(report).toMatchObject({ written: 0, failed: 1 });
  });
});
