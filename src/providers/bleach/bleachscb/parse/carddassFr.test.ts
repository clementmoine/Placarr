import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { bleachScbCuratedDir } from "../pack";
import {
  buildBleachFrLedger,
  parseBleachCarddassFrListe,
  parseBleachCarddassFrPromoFile,
} from "./carddassFr";

describe("parseBleachCarddassFrListe", () => {
  it("lit le code et le nom de chaque ligne, en lien ou en texte", () => {
    const html = `<table>
      <tr><td colspan="4" class="Style2">Cartes Ame Principale</td></tr>
      <tr>
        <td width="67" class="titre"><a href="A001l.jpg">A-001</a></td>
        <td class="titre"><div align="center"><a href="A001l.jpg">Ichigo <b>Kurosaki</b></a></div></td>
        <td class="titre"><div align="center">N</div></td>
      </tr>
      <tr>
        <td class="titre">P-001</td>
        <td class="titre"><div align="center">Rukia&nbsp;Kuchiki</div></td>
      </tr>
      <tr><td class="titre">N</td><td class="titre">S2</td></tr>
      <tr><td>A-009</td><td>pas une cellule titre</td></tr>
    </table>`;
    expect(parseBleachCarddassFrListe(html)).toEqual([
      { code: "A001", nameFr: "Ichigo Kurosaki", finish: "N", linked: true },
      { code: "P001", nameFr: "Rukia Kuchiki", linked: false },
    ]);
  });
});

describe("bleachscb parseCarddassFr", () => {
  it("parses exclusive and dual Promo filenames", () => {
    expect(parseBleachCarddassFrPromoFile("Promo-1.gif")).toEqual({
      file: "Promo-1.gif",
      numbers: ["001"],
      exclusive: true,
    });
    expect(parseBleachCarddassFrPromoFile("Promo-15-16.gif")).toEqual({
      file: "Promo-15-16.gif",
      numbers: ["015", "016"],
      exclusive: false,
    });
    expect(parseBleachCarddassFrPromoFile("Promo-10.gif")?.numbers).toEqual([
      "010",
    ]);
    expect(parseBleachCarddassFrPromoFile("A001l.jpg")).toBeNull();
  });

  it("builds FR ledger from Wayback scout + liste HTML when present", () => {
    const { cards, promos } = buildBleachFrLedger();
    // Wayback scout lives under curated/sources/wayback.
    expect(cards.length).toBeGreaterThan(50);
    const a001 = cards.find((c) => c.printed === "A001");
    expect(a001?.faceUrlFr).toMatch(/web\.archive\.org/);
    expect(a001?.nameFr).toMatch(/Ichigo/i);
    // Liste officielle de 2008 : 36 normales, 19 estampées, 25 holo.
    const count = (finish: string) =>
      cards.filter((card) => card.finish === finish).length;
    expect([count("N"), count("Stamp"), count("Holo")]).toEqual([36, 19, 25]);
    expect(a001?.set).toBe("a");

    const p015 = cards.find((c) => c.printed === "P015");
    expect(p015?.faceUrlFr).toMatch(/Promo-15\.gif/i);
    expect(p015?.faceUrlFr).not.toMatch(/Promo-15-16/i);
    const p016 = cards.find((c) => c.printed === "P016");
    expect(p016?.faceUrlFr).toMatch(/Promo-16\.gif/i);

    expect(promos.assets.length).toBeGreaterThanOrEqual(12);
    const dual = promos.assets.find((a) => a.file === "Promo-15-16.gif");
    expect(dual?.exclusive).toBe(false);
    expect(dual?.localRel).toMatch(/promos\/Promo-15-16\.gif$/);
    const exclusive15 = promos.assets.find((a) => a.file === "Promo-15.gif");
    expect(exclusive15?.exclusive).toBe(true);
    expect(exclusive15?.localRel).toMatch(/promos\/Promo-15\.gif$/);
    expect(
      existsSync(
        path.join(
          bleachScbCuratedDir(),
          "sources",
          "wayback",
          "promos",
          "Promo-1.gif",
        ),
      ),
    ).toBe(true);
    expect(
      existsSync(
        path.join(
          bleachScbCuratedDir(),
          "sources",
          "wayback",
          "promos",
          "Promo-15.gif",
        ),
      ),
    ).toBe(true);
  });
});
