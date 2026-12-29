import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  harvestScanflipCards,
  parseScanflipExpansionHtml,
  parseScanflipExpansions,
  type ScanflipGameSpec,
} from "./client";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));

const SPEC: ScanflipGameSpec = {
  sitemap: "/sitemaps/jeu.xml",
  expansionPath: "/fr/jeu/expansion/",
};

/** Extrait d'une page réelle (28 décembre 2026), adresses raccourcies. */
const PAGE = String.raw`<script>$R[57]={expansion:$R[58]={slug:"dr1-cartes-tactiques",name:"Cartes Tactiques",code:"DR1"},cards:$R[72]=[$R[73]={id:"a1",slug:"dr1-fr01-c-jeroid-des-tenebres",code:"DR1-FR01",name:"Jeroid des Ténèbres",imageCdn:"https://media.scanflip.fr/x/a",yugiohCard:$R[74]={yugiohRarity:$R[75]={code:"C",name:"Commune"},yugiohCardType:$R[76]={slug:"tactique",name:"Tactique"}}},$R[77]={id:"a2",slug:"dr1-fr02-c-piochez-plus",code:"DR1-FR02",name:"Piochez plus de \"Héros\"",imageCdn:null,yugiohCard:$R[78]={yugiohRarity:$R[79]={code:"C",name:"Commune"},yugiohCardType:$R[80]={slug:"tactique",name:"Tactique"}}}],sealedProducts:$R[90]=[$R[91]={id:"p1",name:"Booster",image:"https://media.scanflip.fr/x/p"}]</script>`;

const SITEMAP = `<urlset><url><loc>https://www.scanflip.fr/fr/jeu/expansion/dr1-cartes-tactiques</loc></url>
<url><loc>https://www.scanflip.fr/en/jeu/expansion/dr1-tip-cards</loc></url>
<url><loc>https://www.scanflip.fr/fr/jeu/expansion/mrd-metal-raiders</loc></url></urlset>`;

describe("parseScanflipExpansionHtml", () => {
  it("lit référence, nom, rareté, type et image de chaque carte", () => {
    const cards = parseScanflipExpansionHtml(PAGE);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({
      code: "DR1-FR01",
      slug: "dr1-fr01-c-jeroid-des-tenebres",
      name: "Jeroid des Ténèbres",
      rarityCode: "C",
      rarityName: "Commune",
      generalType: "tactique",
      imageCdn: "https://media.scanflip.fr/x/a",
    });
  });

  it("laisse vide l'image que le site n'a pas, sans prendre celle d'un produit", () => {
    expect(parseScanflipExpansionHtml(PAGE)[1]).toMatchObject({
      name: 'Piochez plus de "Héros"',
      imageCdn: null,
    });
  });

  it("une page sans carte ne rend rien", () => {
    expect(parseScanflipExpansionHtml("<html></html>")).toEqual([]);
  });
});

describe("harvestScanflipCards", () => {
  beforeEach(() => {
    httpGet.mockReset();
    httpGet.mockImplementation(async (url: string) => {
      if (url.endsWith(".xml")) return { data: SITEMAP };
      if (url.includes("mrd-")) throw new Error("503");
      return { data: PAGE };
    });
  });

  it("ne garde que les extensions de la langue demandée", () => {
    expect(parseScanflipExpansions(SITEMAP, SPEC).map((e) => e.code)).toEqual([
      "dr1",
      "mrd",
    ]);
  });

  it("ne lit que les extensions voulues, par leur page", async () => {
    const read = await harvestScanflipCards(SPEC, {
      wanted: (code) => code === "dr1",
      delayMs: 0,
    });
    expect(read).toMatchObject({ expansions: 1, failed: 0 });
    expect(read.cards.map((c) => c.code)).toEqual(["DR1-FR01", "DR1-FR02"]);
    expect(httpGet.mock.calls.map(([url]) => url)).toEqual([
      "https://www.scanflip.fr/sitemaps/jeu.xml",
      "https://www.scanflip.fr/fr/jeu/expansion/dr1-cartes-tactiques",
    ]);
  });

  it("une page refusée une fois est redemandée", async () => {
    let refused = false;
    httpGet.mockImplementation(async (url: string) => {
      if (url.endsWith(".xml")) return { data: SITEMAP };
      if (!refused) {
        refused = true;
        throw new Error("429");
      }
      return { data: PAGE };
    });
    const read = await harvestScanflipCards(SPEC, { delayMs: 0 });
    expect(read).toMatchObject({ expansions: 2, failed: 0 });
    expect(httpGet).toHaveBeenCalledTimes(4);
  });

  it("une page en échec est comptée et n'arrête pas les autres", async () => {
    const read = await harvestScanflipCards(SPEC, { delayMs: 0 });
    expect(read).toMatchObject({ expansions: 2, failed: 1 });
    expect(read.cards).toHaveLength(2);
  });
});
