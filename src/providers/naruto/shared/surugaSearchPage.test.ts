import { describe, expect, it } from "vitest";

import {
  surugaDataInfoItems,
  surugaKaitoriRows,
  surugaPageTitle,
  surugaProductTiles,
  surugaScriptItems,
  surugaUsedPriceYen,
} from "./surugaSearchPage";

describe("surugaProductTiles", () => {
  it("lit l'identifiant et le titre de chaque tuile produit", () => {
    const html = `
      <div class="item">
        <p class="thum"><a href="/product/detail/GU872402?branch_number=0077"><img src="x"></a></p>
        <div class="item_detail"><div class="title">
          <a href="https://www.suruga-ya.jp/product/detail/GU872402?branch_number=0077">
            <h3 class="product-name">PR忍-17：うずまきナルト&amp;サスケ</h3>
          </a>
        </div></div>
      </div>
      <div class="title"><a href="/kaitori/kaitori_detail/G9008908"><h3 class="product-name">DN-080T</h3></a></div>`;
    expect(surugaProductTiles(html)).toEqual([
      { id: "GU872402", title: "PR忍-17：うずまきナルト&サスケ" },
    ]);
  });
});

describe("surugaProductTiles — identifiant du lien qui entoure le titre", () => {
  it("un lien de fiche sans titre ne vole pas le titre de la tuile suivante", () => {
    // L'ancienne regex partait de AD1 jusqu'au prochain h3 : GL637105 recevait
    // le titre d'une autre carte (9 sur 23 décalées sur une vraie page).
    const html = `
      <a href="/product/detail/AD1"><img src="pub.jpg"></a>
      <div class="item_detail"><a href="/product/detail/GL637105?branch_number=0077">
        <h3 class="product-name">忍-254[ウルトラレア]：君麻呂</h3></a></div>`;
    expect(surugaProductTiles(html)).toEqual([
      { id: "GL637105", title: "忍-254[ウルトラレア]：君麻呂" },
    ]);
  });
});

describe("surugaPageTitle", () => {
  it("lit le titre, entité ou « <中古> » en clair", () => {
    expect(
      surugaPageTitle("<title>駿河屋 -&lt;中古&gt;忍-111[レア]：赤丸</title>"),
    ).toBe("駿河屋 -<中古>忍-111[レア]：赤丸");
    expect(
      surugaPageTitle(
        "<head><title>駿河屋 -<中古>依-1[ノーマル]：イナリ</title></head>",
      ),
    ).toBe("駿河屋 -<中古>依-1[ノーマル]：イナリ");
    expect(surugaPageTitle("<p>sans titre</p>")).toBeNull();
  });
});

describe("surugaKaitoriRows", () => {
  it("lit le shinaban et le titre de chaque ligne de rachat", () => {
    const html = `<table><tr class="listap">
      <td><form><input type="hidden" name="shinaban" value="G9008908"></form></td>
      <td><div class="title"><a href="/kaitori/kaitori_detail/G9008908"><h3 class="product-name">DN-080T[N]：テマリ</h3></a></div></td>
      <td><form><input type="hidden" name="shinaban" value="G9008908"></form></td>
    </tr></table>`;
    expect(surugaKaitoriRows(html)).toEqual([
      { id: "G9008908", title: "DN-080T[N]：テマリ" },
    ]);
  });

  it("chaque ligne garde son propre shinaban (le second champ, du panier, ne décale rien)", () => {
    const row = (id: string, title: string) => `<tr class="listap">
      <td><input type="hidden" name="shinaban" value="${id}"></td>
      <td><h3 class="product-name">${title}</h3></td>
      <td><form><input type="hidden" name="shinaban" value="${id}"></form></td></tr>`;
    const html = `<table>${row("G9008358", "DN-051T")}${row("GU448764", "NXP-009")}</table>`;
    expect(surugaKaitoriRows(html)).toEqual([
      { id: "G9008358", title: "DN-051T" },
      { id: "GU448764", title: "NXP-009" },
    ]);
  });
});

describe("surugaScriptItems", () => {
  it("lit les entrées item_id / item_name du script d'analytique", () => {
    const html = `<script>items.push({ item_id: common.htmlDecode('GL406840'), item_name: common.htmlDecode('忍-205：ナルト &amp; 自来也'), price: 1 });
      items.push({item_id: "G1", item_name: "DN-001"});</script>`;
    expect(surugaScriptItems(html)).toEqual([
      { id: "GL406840", title: "忍-205：ナルト & 自来也" },
      { id: "G1", title: "DN-001" },
    ]);
  });
});

describe("surugaDataInfoItems", () => {
  it("lit le JSON data-info des anciennes tuiles", () => {
    const html = `<li data-info="{&quot;id&quot;:&quot;G123&quot;,&quot;name&quot;:&quot;NM - 031: Naruto&quot;}"></li>
      <li data-info="pas du json"></li>`;
    expect(surugaDataInfoItems(html)).toEqual([
      { id: "G123", title: "NM - 031: Naruto" },
    ]);
  });
});

describe("surugaUsedPriceYen", () => {
  it("prend le prix du libellé « 中古 », taxe comprise", () => {
    const html = `<label data-label="新品&nbsp;"><span class="price-buy">9,999円</span></label>
      <label data-label="中古&nbsp;Bランク">中古 <span class="text-price-detail price-buy">4,000円 (税込)</span></label>`;
    expect(surugaUsedPriceYen(html)).toBe(4000);
  });

  it("rend null sur une fiche en rupture", () => {
    expect(surugaUsedPriceYen(`<p>品切れ</p>`)).toBeNull();
  });
});
