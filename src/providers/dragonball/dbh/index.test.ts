import { describe, expect, it } from "vitest";

import { sanitizePublicCitationUrl } from "@/core/enrich/citations/publicCitationUrl";
import { catalogueSetFromPrintKey } from "@/core/identify/printKey";

import { dbhModule } from "./index";
import {
  DBH_CATALOGUE_SET_CODES,
  formatDbhReference,
  parseDbhPrinted,
  dbhPrintKey,
} from "./printKey";
import {
  dbhCategoryUrl,
  mergeDbhLedger,
  parseDbhCategories,
  parseDbhCategoryCards,
} from "./scrape/cardlist";

describe("dbh", () => {
  it("declares local catalogue under dragonball/heroes", () => {
    expect(dbhModule.info.id).toBe("dbh");
    expect(dbhModule.catalog?.dataPack).toBe("dragonball/heroes");
    expect(dbhModule.printGames).toEqual(["dbh"]);
    expect(dbhModule.info.defaultLanguage).toBe("ja");
  });

  it("declares a finished line (MM6 last set, succeeded by Super Divers)", () => {
    expect(dbhModule.info.catalogLifecycle).toBe("finished");
  });

  it("registers alphabetic promo chapters for catalogueSetFromPrintKey", () => {
    expect(DBH_CATALOGUE_SET_CODES).toEqual(
      expect.arrayContaining(["pb", "pbc", "pj", "pm"]),
    );
    expect(catalogueSetFromPrintKey("dbh:pb-01")).toBe("pb");
    expect(catalogueSetFromPrintKey("dbh:h1-01")).toBe("h1");
    expect(catalogueSetFromPrintKey("dbh:gdpb-01")).toBe("gdpb");
    expect(catalogueSetFromPrintKey("dbh:bmpj-01")).toBe("bmpj");
  });

  it("parses Heroes printed refs", () => {
    expect(parseDbhPrinted("H1-01")).toEqual({
      set: "h1",
      number: "01",
      printed: "H1-01",
    });
    expect(parseDbhPrinted("GDM10-SEC")).toEqual({
      set: "gdm10",
      number: "sec",
      printed: "GDM10-SEC",
    });
    expect(dbhPrintKey("h1", "01")).toBe("dbh:h1-01");
    expect(formatDbhReference("h1", "01")).toBe("H1-01");
  });

  it("reads every series from the cardlist menu, promos included", () => {
    const dbh = `<select name="category"><option value="">指定なし</option>
      <option value="133001"  >第1弾</option>
      <option value="133904"  >プロモーションカード(GDM)</option></select>
      <select><option value="12">ヒーロー</option></select>`;
    expect(parseDbhCategories(dbh)).toEqual([
      { id: "133001", label: "第1弾" },
      { id: "133904", label: "プロモーションカード(GDM)" },
    ]);
    const sdbh = `<select><optgroup label="―スーパードラゴンボールヒーローズ">
      <option value="418001" >1弾</option></optgroup></select>`;
    expect(parseDbhCategories(sdbh)).toEqual([
      { id: "418001", label: "スーパードラゴンボールヒーローズ 1弾" },
    ]);
  });

  it("parses a DBH series page", () => {
    const pageUrl = dbhCategoryUrl(
      "https://www.carddass.com/dbh/cardlist/index.php",
      "133001",
    );
    const page = `
      <div class="card"><div class="card_bottom">
        <div class="dummys clearfix"><img src="../image/cardlist/dummys/H1-01.jpg" alt="" /><div class="rare">★★</div></div>
        <ul class="prof"><li>H1-01</li><li>孫悟空</li></ul>
      </div></div>
    `;
    expect(
      parseDbhCategoryCards(page, { id: "133001", label: "第1弾" }, pageUrl),
    ).toEqual([
      {
        printed: "H1-01",
        set: "h1",
        number: "01",
        nameJa: "孫悟空",
        rarity: "★★",
        categoryId: "133001",
        categoryLabel: "第1弾",
        faceUrl: "https://www.carddass.com/dbh/image/cardlist/dummys/H1-01.jpg",
        pageUrl,
      },
    ]);
    // Citée telle quelle sur la fiche : doit passer le filtre des preuves.
    expect(sanitizePublicCitationUrl(pageUrl)).toBe(pageUrl);
  });

  it("parses a Super DBH series page, reprints and parallels apart", () => {
    const pageUrl = dbhCategoryUrl(
      "https://www.carddass.com/dbh/sdbh_mm/cardlist/index.php",
      "418123",
    );
    const tile = (code: string, file: string) => `
      <li class="cardCol"><div class="cardInner hr">
        <div class="cardNumber">${code}</div>
        <div class="cardName">
          <p>孫悟空</p>
        </div>
        <div class="rareCol"><dl><dt>レアリティ</dt><dd>
          ★★★★      </dd></dl></div>
        <div class="cardImg"><img src="../images/cardlist/dummys/${file}" class="cardimg"/></div>
        <dl class="hp"><dt>HP</dt><dd>2700</dd></dl>
      </div></li>`;
    const cards = parseDbhCategoryCards(
      tile("BM11-ASEC", "BM11-ASEC.png") +
        tile("BM11-ASEC", "BM11-ASEC_P.png") +
        tile("UGM10-SEC LC", "UGM10-SEC_LC.png"),
      { id: "418123", label: "BM11" },
      pageUrl,
    );
    expect(cards.map((c) => dbhPrintKey(c.set, c.number))).toEqual([
      "dbh:bm11-asec",
      "dbh:bm11-asecp",
      "dbh:ugm10-seclc",
    ]);
    expect(cards[0]).toMatchObject({
      nameJa: "孫悟空",
      rarity: "★★★★",
      faceUrl:
        "https://www.carddass.com/dbh/sdbh_mm/images/cardlist/dummys/BM11-ASEC.png",
      pageUrl,
    });
  });

  it("keeps both names of a duo card", () => {
    const side = (name: string) => `
      <div class="cardNumber">UGM1-SEC2</div>
      <div class="cardName"><p>${name}</p></div>
      <div class="cardImg"><img src="../images/cardlist/dummys/UGM1-SEC2.png"/></div>`;
    const cards = parseDbhCategoryCards(
      `<li class="cardCol">${side("孫悟空")}${side("ベジータ")}</li>`,
      { id: "418125", label: "UGM1" },
      "https://www.carddass.com/dbh/sdbh_mm/cardlist/index.php",
    );
    expect(cards.map((c) => c.nameJa)).toEqual(["孫悟空 / ベジータ"]);
  });

  it("keeps the previous cards of a series that did not answer", () => {
    const card = (printed: string, categoryId: string, nameJa = "x") => ({
      ...parseDbhPrinted(printed)!,
      nameJa,
      categoryId,
      categoryLabel: categoryId,
      faceUrl: "",
    });
    const merged = mergeDbhLedger(
      [card("H1-01", "133001", "neuf")],
      [
        card("H1-01", "133001", "vieux"),
        card("H1-99", "133001"),
        card("HG8-01", "133108"),
      ],
      new Set(["133108"]),
    );
    expect(merged.map((c) => [c.printed, c.nameJa])).toEqual([
      ["H1-01", "neuf"],
      ["HG8-01", "x"],
    ]);
  });

  it("does not claim JCC or Masters prints", async () => {
    await expect(
      dbhModule.lookupPrint!({ printKey: "dbsjcc:part1-d0001" }),
    ).resolves.toBeNull();
    await expect(
      dbhModule.lookupPrint!({ printKey: "dbscg:bt1-001" }),
    ).resolves.toBeNull();
  });
});
