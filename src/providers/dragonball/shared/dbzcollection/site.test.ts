import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  DBZC_ORIGIN,
  dbzcAbsoluteUrl,
  dbzcSerieUrl,
  decodeDbzcEntities,
  decodeDbzcHtmlBytes,
  parseDbzcSeriePage,
} from "./site";

function fixture(name: string): string {
  return readFileSync(path.join(__dirname, "fixtures", name), "utf8");
}

describe("dbzcollection site", () => {
  it("builds the new catalogue URLs from the series id", () => {
    expect(DBZC_ORIGIN).toBe("https://www.dbzcollection.fr");
    expect(dbzcSerieUrl("393")).toBe(
      "https://www.dbzcollection.fr/catalogue/serie.php?id=393",
    );
  });

  it("resolves site paths and the 2v2 relative paths kept in old caches", () => {
    expect(dbzcAbsoluteUrl("/cartes/1/393/h3000_26096_carte.jpg")).toBe(
      "https://www.dbzcollection.fr/cartes/1/393/h3000_26096_carte.jpg",
    );
    expect(dbzcAbsoluteUrl("cartes/1/393/h3000_26096_carte.jpg")).toBe(
      "https://www.dbzcollection.fr/cartes/1/393/h3000_26096_carte.jpg",
    );
    expect(dbzcAbsoluteUrl("http://example.org/x.jpg")).toBe(
      "http://example.org/x.jpg",
    );
  });

  it("decodes the entities both collections print", () => {
    expect(decodeDbzcEntities("Cartes &Agrave; Jouer")).toBe("Cartes À Jouer");
    expect(decodeDbzcEntities("Ka&iuml;o")).toBe("Kaïo");
  });

  it("decodes latin-1 bytes (Détecteur) without U+FFFD", () => {
    const latin1 = Buffer.from("D\xe9tecteur", "binary");
    expect(decodeDbzcHtmlBytes(latin1)).toBe("Détecteur");
    expect(decodeDbzcHtmlBytes(Buffer.from("Détecteur", "utf8"))).toBe(
      "Détecteur",
    );
  });
});

describe("parseDbzcSeriePage", () => {
  it("reads every card of a JCC series page (Part 10)", () => {
    const page = parseDbzcSeriePage(fixture("serie-jcc-part10.html"));
    expect(page.collection).toBe("Cartes À Jouer Et À Collectionner JCC fr");
    expect(page.serie).toBe("Part 10");
    expect(page.cards.map((c) => c.cardId)).toEqual([
      "26015",
      "26096",
      "26097",
    ]);
    expect(page.cards[1]).toEqual({
      cardId: "26096",
      printed: "D-545",
      name: "Majin buu",
      rarity: "Rare",
      otherInfo: "Booster",
      thumbPath: "/cartes/1/393/h100_26096_carte.jpg",
      facePath: "/cartes/1/393/h400_26096_carte.jpg",
      hdFacePath: "/cartes/1/393/h3000_26096_carte.jpg",
      pagePath: "/carte/26096-d-545-majin-buu",
    });
    expect(page.cards[0]!.otherInfo).toBe("Starter Guerriers légendaires");
  });

  it("reads the packagings with their label and Autres infos", () => {
    const page = parseDbzcSeriePage(fixture("serie-jcc-part10.html"));
    expect(page.packs.map((p) => [p.packId, p.label])).toEqual([
      ["1218", "Booster"],
      ["1221", "Booster"],
      ["259", "Détecteur"],
      ["1219", "Starter"],
      ["1220", "Starter"],
    ]);
    expect(page.packs[2]).toMatchObject({
      thumbPath: "/packagings/1/393/h100_259_packaging.jpg",
      facePath: "/packagings/1/393/h400_259_packaging.jpg",
      hdFacePath: "/packagings/1/393/h3000_259_packaging.jpg",
    });
  });

  it("keeps the Lamincards numbering as printed (S5) and empty divers as null", () => {
    const page = parseDbzcSeriePage(fixture("serie-lamincards-it-part2.html"));
    expect(page.collection).toBe("Lamincards (It)");
    expect(
      page.cards.map((c) => [c.cardId, c.printed, c.rarity, c.name]),
    ).toEqual([
      ["16364", "1", "Regular", "Bubbles"],
      ["16334", "S5", "Silver", "Krillin"],
    ]);
    expect(page.cards[1]!.otherInfo).toBeNull();
    expect(page.packs).toEqual([]);
  });

  it("returns nothing for a page without the catalogue data (old 2v2 listing)", () => {
    const page = parseDbzcSeriePage(
      `<div class="bc_texte_numero">D-1</div><img src="cartes/1/1/h100_51_carte.jpg">`,
    );
    expect(page).toEqual({
      collection: null,
      serie: null,
      cards: [],
      packs: [],
    });
  });
});
