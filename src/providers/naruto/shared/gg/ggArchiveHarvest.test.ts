import { describe, expect, it } from "vitest";

import { ggPricesPageCount, parseGgPricesHtml } from "./ggArchiveHarvest";
import { ggArchivePricesUrl } from "./parseNarutoCardGameGg";

// Un <tr> hors <table> disparaît au parseur HTML5 : les fixtures l'y mettent.
describe("parseGgPricesHtml", () => {
  it("reads kayou-style Card / Number / Lowest price rows", () => {
    const html = `<table>
      <tbody>
        <tr>
          <td><a href="/archive/kayou/cards/nrz08-sr-003-nawaki">
            <img src="/images/kayou/NRZ08-SR-003-ccg.webp" alt=""/>
            <span>Nawaki</span></a></td>
          <td>NRZ08-SR-003</td>
          <td>$0.70</td>
          <td><a href="/archive/kayou/cards/nrz08-sr-003-nawaki/prices">Details</a></td>
        </tr>
        <tr>
          <td><a href="/archive/kayou/cards/nrz08-r-028-a-cry">
            <img src="/images/kayou/very-long-image-path-that-exceeds-two-hundred-characters-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp"/>
            <span>A Cry</span></a></td>
          <td>NRZ08-R-028</td>
          <td>$1.20</td>
          <td><a href="/archive/kayou/cards/nrz08-r-028-a-cry/prices">Details</a></td>
        </tr>
      </tbody></table>`;
    const rows = parseGgPricesHtml(html);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      name: "Nawaki",
      price: "$0.70",
      href: "/archive/kayou/cards/nrz08-sr-003-nawaki",
      number: "NRZ08-SR-003",
    });
    expect(rows[1]?.price).toBe("$1.20");
  });

  it("reads classic-ccg set/slug rows (no /cards/ segment)", () => {
    const html = `<table>
      <tr>
        <td><a href="/archive/classic-ccg/the-path-to-hokage/j023-shadow-possession-jutsu">
          <img src="/images/classic/j023.jpg" alt=""/>
          <span>Shadow Possession Jutsu</span></a></td>
        <td>j023</td>
        <td>$0.70</td>
        <td><a href="/archive/classic-ccg/the-path-to-hokage/j023-shadow-possession-jutsu/prices">Details</a></td>
      </tr></table>`;
    const rows = parseGgPricesHtml(html);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Shadow Possession Jutsu",
      price: "$0.70",
      href: "/archive/classic-ccg/the-path-to-hokage/j023-shadow-possession-jutsu",
      number: "j023",
    });
  });

  it("ignores the Details /prices link as the card href", () => {
    const html = `<table>
      <tr>
        <td><a href="/archive/classic/cards/n001-naruto/prices">x</a></td>
        <td>$9.99</td>
      </tr></table>`;
    expect(parseGgPricesHtml(html)).toEqual([]);
  });

  it("lit la table /prices/<jeu> du 19 décembre (code dans le lien, prix en #prices)", () => {
    const row = (href: string, name: string, code: string, price: string) => `
      <tr><td>1</td><td><button aria-label="Add ${name}"><span>☆</span></button></td>
      <td><a href="${href}"><img src="/images/thumbs/x.webp" alt=""/><span><span> ${name}</span>
        <span><span>${code}</span> T4 W8<span> · SE</span></span></span></a></td>
      <td><a title="${name} listings" href="${href}#prices">${price}</a>
        <span title="Cheapest listing">from $1.00</span></td>
      <td><span>0.0%</span><span>$0.00</span></td></tr>`;
    const html = `<table><tbody>
      ${row("/kayou/cards/nrz08-se-001-naruto-uzumaki", "Naruto Uzumaki", "NRZ08-SE-001", "$608.90")}
      ${row("/naruto-ccg/path-of-pain/n1000-pain-deva-path", "Pain (Deva Path)", "n1000", "$2,505.17")}
      ${row("/mythos/cards/ks-134-nine-tailed-fox", "Nine-Tailed Fox", "KS-134", "$27.00")}
    </tbody></table>`;
    expect(parseGgPricesHtml(html)).toEqual([
      {
        name: "Naruto Uzumaki",
        price: "$608.90",
        href: "/kayou/cards/nrz08-se-001-naruto-uzumaki",
        number: "NRZ08-SE-001",
      },
      {
        name: "Pain (Deva Path)",
        price: "$2,505.17",
        href: "/naruto-ccg/path-of-pain/n1000-pain-deva-path",
        number: "n1000",
      },
      {
        name: "Nine-Tailed Fox",
        price: "$27.00",
        href: "/mythos/cards/ks-134-nine-tailed-fox",
        number: "KS-134",
      },
    ]);
  });
});

describe("ggPricesPageCount", () => {
  it("compte les pages d'après la légende du tableau", () => {
    const caption = (text: string) =>
      `<table><caption>${text}</caption></table>`;
    expect(
      ggPricesPageCount(
        caption(
          "Kayou Naruto asking prices, rows 1 to 100 of 952, most expensive first.",
        ),
      ),
    ).toBe(10);
    expect(
      ggPricesPageCount(
        caption("Naruto Mythos asking prices, rows 1 to 49 of 49."),
      ),
    ).toBe(1);
    expect(ggPricesPageCount("<p>rien</p>")).toBe(1);
  });
});

describe("ggArchivePricesUrl", () => {
  it("vise /prices/<jeu> (les anciennes adresses /archive/… redirigent)", () => {
    expect(ggArchivePricesUrl("classic-ccg")).toBe(
      "https://narutocardgame.gg/prices/naruto-ccg",
    );
    expect(ggArchivePricesUrl("kayou", 3)).toBe(
      "https://narutocardgame.gg/prices/kayou/page/3",
    );
  });
});
