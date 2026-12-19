import { describe, expect, it } from "vitest";

import {
  colekaListingItems,
  colekaListingPageCount,
  colekaListingPageUrls,
  colekaListingPagesCoherent,
  colekaListingTemplate,
} from "./listingItems";

/** Gabarit historique (`lib_has_2_lines`), page 1 S24 en cache 2026-10-18. */
const LEGACY = `
<li class="pending col-md-4 col-xs-6 col-lg-3">
  <a class="lib_has_2_lines" data-id="788802" href="/fr/cartes/s24/scellage-des-demons-a-queues_i788802" >
    <img src="https://thumbs.coleka.com/media/item/202010/16/s24-scellage_250x250.webp" alt="Scellage" class=" img-thumbnail img-fluid" width="200" height="200" />
    <span class="lib">
      <h3 class="product-title">Scellage des Démons &amp; Queues</h3>
      <span><span class="ref">Ref. JU-895</span> <span class="an">(2012)</span></span>
    </span>
  </a>
</li>`;

/** Gabarit « k5 », page 2 S24 récupérée 2026-11-21. */
const K5 = `
<article class="k5" data-id="788713">
  <a class="k5-lien" href="/fr/cartes/s24/shikamaru-nara_i788713">
    <div class="k5-img">
      <img src="https://thumbs.coleka.com/media/item/202010/14/s24-shikamaru-nara_250x250.webp" alt="Shikamaru Nara" width="250" height="250">
    </div>
    <div class="k5-corps">
      <h3>Shikamaru Nara</h3>
      <p>Ref. NI-1363</p>
    </div>
  </a>
  <div class="k5-barre"><button type="button" class="k5-ajout tt">+</button></div>
</article>`;

describe("colekaListingItems", () => {
  it("reads the legacy lib_has_2_lines tiles", () => {
    expect(colekaListingItems(LEGACY)).toEqual([
      {
        id: "788802",
        href: "/fr/cartes/s24/scellage-des-demons-a-queues_i788802",
        title: "Scellage des Démons & Queues",
        ref: "JU-895",
        thumbUrl:
          "https://thumbs.coleka.com/media/item/202010/16/s24-scellage_250x250.webp",
      },
    ]);
  });

  it("reads the k5 tiles Coleka serves since 2026-11", () => {
    expect(colekaListingItems(K5)).toEqual([
      {
        id: "788713",
        href: "/fr/cartes/s24/shikamaru-nara_i788713",
        title: "Shikamaru Nara",
        ref: "NI-1363",
        thumbUrl:
          "https://thumbs.coleka.com/media/item/202010/14/s24-shikamaru-nara_250x250.webp",
      },
    ]);
  });

  it("reads legacy tiles without a ref line and browser-dump attributes", () => {
    // Dump navigateur disney25 / sw19 : `lib_has_1_lines` n'a pas de « Ref. »,
    // et le titre porte un attribut ajouté (`data-cursor-ref`).
    const html = `<ul><li class="col-md-4">
      <a class="lib_has_1_lines" data-id="863544" href="/fr/sw19/j-01-18_i863544" data-cursor-ref="e20">
        <img src="https://thumbs.coleka.com/media/item/202102/23/sw19-j-01-18-001_250x250.webp" alt="J 01/18">
        <span class="lib"><h3 class="product-title" data-cursor-ref="e191">J 01/18</h3><span></span></span>
      </a></li></ul>`;
    expect(colekaListingItems(html)).toEqual([
      {
        id: "863544",
        href: "/fr/sw19/j-01-18_i863544",
        title: "J 01/18",
        ref: null,
        thumbUrl:
          "https://thumbs.coleka.com/media/item/202102/23/sw19-j-01-18-001_250x250.webp",
      },
    ]);
  });

  it("reads a page mixing both (one tile each)", () => {
    expect(colekaListingItems(LEGACY + K5).map((i) => i.ref)).toEqual([
      "JU-895",
      "NI-1363",
    ]);
  });
});

describe("colekaListingTemplate / colekaListingPagesCoherent", () => {
  const legacy = `<a class="lib_has_2_lines" data-id="1" href="/fr/x_i1"><h3 class="product-title">A</h3><span class="ref">Ref. NI-1</span></a>`;
  const k5 = `<article class="k5" data-id="2"><a class="k5-lien" href="/fr/y_i2"><h3>B</h3><p>Ref. NI-2</p></a></article>`;

  it("names the template a page was served with", () => {
    expect(colekaListingTemplate(legacy)).toBe("legacy");
    expect(colekaListingTemplate(k5)).toBe("k5");
    expect(colekaListingTemplate("<html>verify</html>")).toBeNull();
  });

  it("refuses a listing read whose pages mix templates", () => {
    // 2026-11-22 : Sage's Legacy FR lu avec p0 historique (48/page, tri A),
    // p1 k5 (60/page, tri B), p2 historique en cache → 12 cartes sur aucune
    // page, `cards.json` réécrit à 108 au lieu de 120.
    expect(colekaListingPagesCoherent([k5, k5, ""])).toBe(true);
    expect(colekaListingPagesCoherent([legacy, legacy])).toBe(true);
    expect(colekaListingPagesCoherent([legacy, k5, legacy])).toBe(false);
  });
});

describe("colekaListingItems — k5 ref with year", () => {
  it("keeps the reference, not the release year appended to it", () => {
    // k5 prints `Ref. NI-01 · 2002` on some tiles: S1 Naruto Uzumaki lost
    // its FR title (2026-11-22).
    const html = `<article class="k5" data-id="202417"><a class="k5-lien" href="/fr/naruto-uzumaki_i202417"><div class="k5-img"><img src="https://thumbs.coleka.com/media/item/201808/27/ni-01_250x250.webp" alt="Naruto Uzumaki"></div><div class="k5-corps"><h3>Naruto Uzumaki</h3><p>Ref. NI-01 · 2002</p></div></a></article>`;
    expect(colekaListingItems(html)[0]).toMatchObject({
      title: "Naruto Uzumaki",
      ref: "NI-01",
    });
  });
});

describe("colekaListingPageCount / colekaListingPageUrls", () => {
  it("reads the page count Coleka prints above the tiles", () => {
    expect(
      colekaListingPageCount(
        '<p class="pagination">Page 1 sur 3 - classement par défaut</p>',
      ),
    ).toBe(3);
    expect(colekaListingPageCount("<p>Page 2 sur 2</p>")).toBe(2);
    // Rubriques anglaises (Ninja Ranks, Ultra Challenge).
    expect(colekaListingPageCount("<p>Page 1 of 2</p>")).toBe(2);
    expect(colekaListingPageCount("<html>verify</html>")).toBeNull();
  });

  it("builds base + ?p=1… from the count (k5: 60 per page, 0-based p)", () => {
    // 2026-11-23 : `?p=1` = 2e page (NI-1363…), la base = 1re (JU-895…).
    // Le calcul fixe à 48/page demandait une page de trop, servie en cache
    // avec l'ancien gabarit.
    expect(colekaListingPageUrls("https://x/l_r1", 3)).toEqual([
      "https://x/l_r1",
      "https://x/l_r1?p=1",
      "https://x/l_r1?p=2",
    ]);
    expect(colekaListingPageUrls("https://x/l_r1", 1)).toEqual([
      "https://x/l_r1",
    ]);
  });
});
