import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

const readSmartoysSearchEvidence = vi.fn();
const promoteSmartoysSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readSmartoysSearchEvidence(url),
    promote: (url, hits) => promoteSmartoysSearchEvidence(url, hits),
  }),
);

import axios from "axios";

import {
  fetchPricesFromSmartoys,
  parseSmartoysPricesFromHtml,
  parseSmartoysSearchHits,
  pickBestSmartoysSearchHit,
} from "./fetch";

const mockedGet = vi.mocked(axios.get);

const PRODUCT_HTML = `
<html>
  <head>
    <script type="application/ld+json">
      {
        "@type": "Product",
        "name": "The Last of Us Part I PS5",
        "image": "https://example.com/tlou.jpg",
        "offers": { "price": 29.99, "itemCondition": "NewCondition" }
      }
    </script>
  </head>
  <body>
    <table><tr><td width="40%">Liège</td><td width="20%">24.00&nbsp;&euro;</td></tr></table>
  </body>
</html>
`;

const WRONG_PRODUCT_HTML = `
<html>
  <head>
    <script type="application/ld+json">
      {
        "@type": "Product",
        "name": "Unrelated Accessory",
        "offers": { "price": 9.99, "itemCondition": "NewCondition" }
      }
    </script>
  </head>
</html>
`;

beforeEach(() => {
  mockedGet.mockReset();
  readSmartoysSearchEvidence.mockReset();
  promoteSmartoysSearchEvidence.mockReset();
  readSmartoysSearchEvidence.mockResolvedValue(null);
  promoteSmartoysSearchEvidence.mockResolvedValue(undefined);
});

describe("parseSmartoysSearchHits", () => {
  it("mines url + title from search anchors", () => {
    expect(
      parseSmartoysSearchHits(`
        <a href="https://www.smartoys.be/catalog/jeux-video-foo-p-111.html">Foo Game</a>
        <a href="https://www.smartoys.be/catalog/jeux-video-bar-p-222.html"><img alt="x"> Bar Game </a>
      `),
    ).toEqual([
      {
        url: "https://www.smartoys.be/catalog/jeux-video-foo-p-111.html",
        title: "Foo Game",
      },
      {
        url: "https://www.smartoys.be/catalog/jeux-video-bar-p-222.html",
        title: "Bar Game",
      },
    ]);
  });
});

describe("parseSmartoysSearchHits — page de recherche du 2026-12-04", () => {
  it("lit les liens relatifs de toutes les catégories, image et titre réunis", () => {
    expect(
      parseSmartoysSearchHits(`
        <div id="products" class="row"><div class="col-sm-4 col-md-4 col-lg-3">  <div class="thumbnail productHolder equal-height thumb-article-product">  <div class="ProductPicWrapper">    <a href="/catalog/retro-gaming-advance-mario-kart-p-0045496365233.html?sort=Array"><img width="170" height="170" src="images/thumbs/170_170/products/default.gif" title="Mario Kart" alt="Mario Kart" class="lazyautosizes lazyloaded"></a>  </div>    <div class="caption caption-grid">      <p class="group inner list-group-item-heading nameart text-center">    <a href="/catalog/retro-gaming-advance-mario-kart-p-0045496365233.html">Mario Kart</a>      </p>      <p class="group inner list-group-item-heading nameart-ean text-center">0045496365233<br>GB Advance</p>
      `),
    ).toEqual([
      {
        url: "https://www.smartoys.be/catalog/retro-gaming-advance-mario-kart-p-0045496365233.html",
        title: "Mario Kart",
      },
    ]);
  });
});

describe("pickBestSmartoysSearchHit", () => {
  it("ranks locally so the wrong first row is not the winner", () => {
    const best = pickBestSmartoysSearchHit(
      [
        {
          url: "https://www.smartoys.be/catalog/jeux-video-accessory-p-1.html",
          title: "Controller Skin Pack",
        },
        {
          url: "https://www.smartoys.be/catalog/jeux-video-tlou-p-2.html",
          title: "The Last of Us Part I PS5",
        },
        {
          url: "https://www.smartoys.be/catalog/jeux-video-other-p-3.html",
          title: "Uncharted Collection",
        },
      ],
      ["The Last of Us Part I"],
    );
    expect(best?.url).toContain("-p-2.html");
  });
});

// Fiche telle que servie le 2026-12-04 : prix d'occasion dans le JSON-LD,
// image relative, plus de tableau de prix.
const PRODUCT_HTML_2026_12 = `
<script type="application/ld+json">{"@context":"https:\\/\\/schema.org","@type":"Product","productID":"0045496333249","name":"Mario Kart 8","image":"\\/catalog\\/images\\/products\\/045496333249.JPG","url":"https:\\/\\/www.smartoys.be\\/catalog\\/retro-gaming-wii-mario-kart-p-0045496333249.html","description":"","mpn":"045496333249","gtin12":"045496333249","offers":[{"@type":"Offer","priceCurrency":"EUR","price":10,"availability":"https:\\/\\/schema.org\\/InStoreOnly","itemCondition":"https:\\/\\/schema.org\\/UsedCondition","priceValidUntil":"2026-12-06","url":"https:\\/\\/www.smartoys.be\\/catalog\\/retro-gaming-wii-mario-kart-p-0045496333249.html"}],"brand":{"@type":"Brand","name":"Nintendo"},"sku":""}</script>
<span id="prod_price">Dès 10<span class="product-price-sm">.00€</span></span>
`;

describe("fetchPricesFromSmartoys — fiche du 2026-12-04", () => {
  it("lit le prix d'occasion et l'image du JSON-LD", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: `<a href="/catalog/retro-gaming-wii-mario-kart-p-0045496333249.html">Mario Kart 8</a>`,
    } as never);
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: PRODUCT_HTML_2026_12,
    } as never);

    await expect(
      fetchPricesFromSmartoys("Mario Kart 8", ["Mario Kart 8"]),
    ).resolves.toMatchObject({
      priceUsed: 1000,
      productName: "Mario Kart 8",
      coverUrl:
        "https://www.smartoys.be/catalog/images/products/045496333249.JPG",
      sourceUrl:
        "https://www.smartoys.be/catalog/retro-gaming-wii-mario-kart-p-0045496333249.html",
    });
  });

  it("accepte une fiche lue par code-barres quand son JSON-LD porte ce code", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: PRODUCT_HTML_2026_12,
    } as never);

    await expect(
      fetchPricesFromSmartoys("0045496333249"),
    ).resolves.toMatchObject({ priceUsed: 1000, productName: "Mario Kart 8" });
    expect(String(mockedGet.mock.calls[0]?.[0])).toContain(
      "product_info.php?products_id=0045496333249",
    );
  });

  it("refuse une fiche lue par code-barres qui porte un autre code", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: PRODUCT_HTML_2026_12,
    } as never);
    // La recherche par nom qui suit ne trouve rien.
    mockedGet.mockResolvedValueOnce({ status: 200, data: "" } as never);

    await expect(fetchPricesFromSmartoys("3700000000001")).resolves.toBeNull();
  });
});

describe("fetchPricesFromSmartoys", () => {
  it("recherche par titre dans le catalogue jeux-video", async () => {
    mockedGet
      .mockResolvedValueOnce({
        status: 200,
        data: `
          <a href="https://www.smartoys.be/catalog/jeux-video-playstation-the-last-part-p-0711719405191.html">TLOU</a>
        `,
        request: { res: { responseUrl: "https://www.smartoys.be/search" } },
      } as never)
      .mockResolvedValueOnce({
        status: 200,
        data: PRODUCT_HTML,
        request: {
          res: {
            responseUrl:
              "https://www.smartoys.be/catalog/jeux-video-playstation-the-last-part-p-0711719405191.html",
          },
        },
      } as never);

    await expect(
      fetchPricesFromSmartoys("The Last of Us Part I", [
        "The Last of Us Part I",
      ]),
    ).resolves.toMatchObject({
      priceNew: 2999,
      priceUsed: 2400,
      productName: "The Last of Us Part I PS5",
    });
  });

  it("mines search then fetches only the ranked winner (not N fiches)", async () => {
    mockedGet
      .mockResolvedValueOnce({
        status: 200,
        data: `
          <a href="https://www.smartoys.be/catalog/jeux-video-skin-p-111.html">Controller Skin Pack</a>
          <a href="https://www.smartoys.be/catalog/jeux-video-uncharted-p-222.html">Uncharted Collection</a>
          <a href="https://www.smartoys.be/catalog/jeux-video-tlou-p-0711719405191.html">The Last of Us Part I PS5</a>
        `,
      } as never)
      .mockResolvedValueOnce({
        status: 200,
        data: PRODUCT_HTML,
      } as never)
      .mockResolvedValueOnce({
        status: 200,
        data: WRONG_PRODUCT_HTML,
      } as never);

    await expect(
      fetchPricesFromSmartoys("The Last of Us Part I", [
        "The Last of Us Part I",
      ]),
    ).resolves.toMatchObject({
      priceNew: 2999,
      productName: "The Last of Us Part I PS5",
    });

    expect(mockedGet).toHaveBeenCalledTimes(2);
    expect(String(mockedGet.mock.calls[1]?.[0])).toContain(
      "-p-0711719405191.html",
    );
  });

  it("réutilise ProviderEvidence SearchYield sans HTTP search", async () => {
    readSmartoysSearchEvidence.mockResolvedValueOnce([
      {
        url: "https://www.smartoys.be/catalog/jeux-video-tlou-p-0711719405191.html",
        title: "The Last of Us Part I PS5",
      },
    ]);
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: PRODUCT_HTML,
    } as never);

    await expect(
      fetchPricesFromSmartoys("The Last of Us Part I", [
        "The Last of Us Part I",
      ]),
    ).resolves.toMatchObject({
      priceNew: 2999,
      productName: "The Last of Us Part I PS5",
    });

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(String(mockedGet.mock.calls[0]?.[0])).toContain(
      "-p-0711719405191.html",
    );
    expect(promoteSmartoysSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet
      .mockResolvedValueOnce({
        status: 200,
        data: `
          <a href="https://www.smartoys.be/catalog/jeux-video-tlou-p-0711719405191.html">The Last of Us Part I PS5</a>
        `,
      } as never)
      .mockResolvedValueOnce({
        status: 200,
        data: PRODUCT_HTML,
      } as never);

    await fetchPricesFromSmartoys("The Last of Us Part I", [
      "The Last of Us Part I",
    ]);

    expect(promoteSmartoysSearchEvidence).toHaveBeenCalledWith(
      "https://www.smartoys.be/catalog/advanced_search_result.php?keywords=The%20Last%20of%20Us%20Part%20I",
      [
        {
          url: "https://www.smartoys.be/catalog/jeux-video-tlou-p-0711719405191.html",
          title: "The Last of Us Part I PS5",
        },
      ],
    );
  });
});

describe("parseSmartoysPricesFromHtml — tableau des magasins", () => {
  const head = `<script type="application/ld+json">{"@type":"Product","name":"Street Fighter V","offers":[{"price":8.95,"itemCondition":"https://schema.org/NewCondition"}]}</script>`;
  const row = (shop: string, price: string) =>
    `<tr><td width="40%" class="LeftRightPad"><a href="/catalog/store_map.php?shop_id=2">${shop}</a></td><td width="20%"><p class="glyphicon glyphicon-remove"></p></td><td width="20%"><p class="glyphicon glyphicon-ok"></p></td><td width="20%">${price}</td></tr>`;

  it("lit le prix minimum d'occasion de la page réécrite par le navigateur (« € »)", () => {
    const html = `${head}<table class="table"><tbody>
      <tr><th>Magasins</th><th>Neuf</th><th>Occasion</th><th>Prix min.</th></tr>
      ${row("Bruxelles Bourse", "-")}
      ${row("Gembloux", "12.00\u00a0€")}
      ${row("Liège", "9,50 €")}
    </tbody></table>`;
    expect(
      parseSmartoysPricesFromHtml(html, "https://www.smartoys.be/x"),
    ).toMatchObject({ priceNew: 895, priceUsed: 950 });
  });
});
