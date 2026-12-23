import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const readBooknodeSearchEvidence = vi.fn();
const promoteBooknodeSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readBooknodeSearchEvidence(url),
    promote: (url, hits) => promoteBooknodeSearchEvidence(url, hits),
  }),
);

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

import { resetCircuitBreakersForTests } from "@/lib/http/circuitBreaker";
import { setCircuitPersistenceRoot } from "@/lib/http/circuitPersistence";
import { resetFlareResponseMemoForTests } from "@/lib/http/flareSolverr";
import { resetHostLimiterForTests } from "@/lib/http/hostLimiter";
import { resetHttpClient } from "@/lib/http/httpClient";
import {
  fetchBooknodeMetadata,
  parseBooknodeBookPage,
  parseBooknodeCoverUrls,
  parseBooknodePriceOffers,
  parseBooknodeSearchCandidates,
  pickBestBooknodeSearchCandidate,
} from "./fetch";

const mockedGet = vi.mocked(axios.get);
const mockedPost = vi.mocked(axios.post);
const ORIGINAL_FLARESOLVERR_URL = process.env.FLARESOLVERR_URL;
// TRAWL_URL puis BYPARR_URL (le .env local) priment sur FLARESOLVERR_URL : à
// neutraliser aussi.
const ORIGINAL_TRAWL_URL = process.env.TRAWL_URL;
const ORIGINAL_BYPARR_URL = process.env.BYPARR_URL;

describe("Booknode provider", () => {
  beforeEach(() => {
    // Byparr ressert une page réussie : chaque test part d'un memo vide.
    resetFlareResponseMemoForTests();
    // Un 403 d'un test ouvre le circuit de booknode.com pour le suivant.
    setCircuitPersistenceRoot(null);
    resetCircuitBreakersForTests();
    resetHttpClient();
    resetHostLimiterForTests();
    mockedGet.mockReset();
    mockedPost.mockReset();
    readBooknodeSearchEvidence.mockReset();
    promoteBooknodeSearchEvidence.mockReset();
    readBooknodeSearchEvidence.mockResolvedValue(null);
    promoteBooknodeSearchEvidence.mockResolvedValue(undefined);
    delete process.env.FLARESOLVERR_URL;
    delete process.env.TRAWL_URL;
    delete process.env.BYPARR_URL;
  });

  afterEach(() => {
    if (ORIGINAL_TRAWL_URL) process.env.TRAWL_URL = ORIGINAL_TRAWL_URL;
    else delete process.env.TRAWL_URL;
    if (ORIGINAL_BYPARR_URL) process.env.BYPARR_URL = ORIGINAL_BYPARR_URL;
    else delete process.env.BYPARR_URL;
    if (ORIGINAL_FLARESOLVERR_URL) {
      process.env.FLARESOLVERR_URL = ORIGINAL_FLARESOLVERR_URL;
    } else {
      delete process.env.FLARESOLVERR_URL;
    }
  });

  it("exploite les donnees structurees JSON-LD d'une fiche Booknode", () => {
    const book = parseBooknodeBookPage(
      bookHtml(),
      "https://booknode.com/super_picsou_geant_n_1_0379552",
    );

    expect(book).toMatchObject({
      id: "0379552",
      title: "Super Picsou Geant n°1",
      sourceUrl: "https://booknode.com/super_picsou_geant_n_1_0379552",
      imageUrl:
        "https://cdn1.booknode.com/book_cover/1691/mod11/super-picsou-geant-n1-1691432-264-432.webp",
      description: expect.stringContaining("Picsou et les mousquetaires"),
      authors: ["Super Picsou Geant"],
      genres: ["Bande dessinee", "Humour", "Aventure", "Walt Disney"],
      ratingValue: 8.33,
      ratingCount: 147,
      reviewCount: 8,
      seriesName: "Super Picsou Geant",
      seriesUrl: "https://booknode.com/serie/super-picsou-geant",
      seriesPosition: 1,
      barcode: "9782800150000",
      releaseDate: "1961-03-01",
      pageCount: 196,
    });
  });

  it("exploite la version Markdown Reader d'une fiche Booknode", () => {
    const book = parseBooknodeBookPage(
      bookMarkdown(),
      "https://booknode.com/super_picsou_geant_n_1_0379552",
    );

    expect(book).toMatchObject({
      title: "Super Picsou Geant n°1",
      imageUrl:
        "https://cdn1.booknode.com/book_cover/1691/mod11/super-picsou-geant-n1-1691432-264-432.webp",
      description: expect.stringContaining("Picsou et les mousquetaires"),
      authors: ["Super Picsou Geant"],
      genres: ["Bande dessinee", "Humour", "Aventure", "Gags", "Walt Disney"],
      ratingCount: 147,
      reviewCount: 8,
      seriesName: "Super Picsou Geant",
      seriesUrl: "https://booknode.com/serie/super-picsou-geant",
      seriesPosition: 1,
    });
  });

  it("extrait les liens d'achat neuf et occasion depuis le markdown Booknode", () => {
    const offers = parseBooknodePriceOffers(bookMarkdown());
    expect(offers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          retailer: "Amazon",
          priceCents: 730,
          condition: "new",
        }),
        expect.objectContaining({
          retailer: "Fnac",
          priceCents: 836,
          condition: "new",
        }),
        expect.objectContaining({
          retailer: "Amazon",
          priceCents: 206,
          condition: "used",
        }),
      ]),
    );
  });

  it("extrait les prix depuis le markdown Booknode dans parseBooknodeBookPage", () => {
    const book = parseBooknodeBookPage(
      bookMarkdown(),
      "https://booknode.com/super_picsou_geant_n_1_0379552",
    );
    expect(book?.priceOffers?.length).toBeGreaterThan(0);
  });

  it("extrait toutes les couvertures /covers depuis les URLs brutes du markdown", () => {
    const covers = parseBooknodeCoverUrls(deathNoteCoversMarkdown());
    expect(covers.length).toBeGreaterThanOrEqual(3);
    expect(covers).toEqual(
      expect.arrayContaining([
        "https://cdn1.booknode.com/book_cover/987/mod11/death-note-tome-1-986958-264-432.webp",
        "https://cdn1.booknode.com/book_cover/3183/mod11/death-note-tome-1-3183443-264-432.webp",
        "https://cdn1.booknode.com/book_cover/553/mod11/death-note-tome-1-552530-264-432.webp",
      ]),
    );
    expect(
      covers.filter(
        (url) =>
          url ===
          "https://cdn1.booknode.com/book_cover/987/mod11/death-note-tome-1-986958-264-432.webp",
      ),
    ).toHaveLength(1);
  });

  it("ignore les liens image et conserve les fiches livres dans les resultats de recherche", () => {
    const candidates = parseBooknodeSearchCandidates(`
      [![Image 1](https://cdn.example/cover.jpg)](https://booknode.com/super_picsou_geant_n_1_0379552)
      [Super Picsou Geant n°1](https://booknode.com/super_picsou_geant_n_1_0379552)
      <a href="/serie/super-picsou-geant">Super Picsou Geant</a>
      <a href="/super_picsou_geant_n_2_0379553">Super Picsou Geant n°2</a>
    `);

    expect(candidates).toEqual([
      {
        title: "Super Picsou Geant n°1",
        url: "https://booknode.com/super_picsou_geant_n_1_0379552",
      },
      {
        title: "Super Picsou Geant n°2",
        url: "https://booknode.com/super_picsou_geant_n_2_0379553",
      },
    ]);
  });

  it("lit les prix des liens d'achat relatifs de la fiche actuelle (2026-12-19)", () => {
    const html = `
      <div class="main-bloc-right hidden-xs row-buylinks">
        <h4>Achat Neuf</h4>
        <a target="_blank" href="/modules/buylink_redirect.php?idstore=2&amp;idbook=849&amp;state=1&amp;context=bookpage" class="buylink amazon" data-state="new" data-hasprice="1">
          <span class="price">7.48 €</span> <span class="brand"><small class="text-one-line">Amazon </small></span>
        </a>
        <h4>Achat Occasion</h4>
        <a target="_blank" href="/modules/buylink_redirect.php?idstore=5&amp;idbook=849&amp;state=0&amp;context=bookpage" class="buylink rakuten" data-state="old" data-hasprice="1">
          <span class="price">2,10 €</span> <span class="brand"><small class="text-one-line">Rakuten </small></span>
        </a>
        <a target="_blank" href="/modules/buylink_redirect.php?idstore=9&amp;idbook=849&amp;state=-1&amp;context=bookpage" class="buylink" data-hasprice="0">
          <span class="brand">Voir les prix</span>
        </a>
      </div>`;
    expect(parseBooknodePriceOffers(html)).toEqual([
      {
        retailer: "Rakuten",
        priceCents: 210,
        condition: "used",
        url: "https://booknode.com/modules/buylink_redirect.php?idstore=5&idbook=849&state=0&context=bookpage",
      },
      {
        retailer: "Amazon",
        priceCents: 748,
        condition: "new",
        url: "https://booknode.com/modules/buylink_redirect.php?idstore=2&idbook=849&state=1&context=bookpage",
      },
    ]);
  });

  it("lit la recherche rapide JSON et écarte les pages d'aide", () => {
    const json = JSON.stringify({
      search: "le petit prince",
      book: [
        {
          idbook: 849,
          name: "Le Petit Prince",
          href: "https://booknode.com/le_petit_prince_0849",
          authors: [{ nom: "Antoine De Saint-Exupéry" }],
        },
        {
          idbook: 123470,
          name: "Le Petit Prince",
          href: "https://booknode.com/le_petit_prince_0123470",
        },
      ],
    });
    expect(parseBooknodeSearchCandidates(json)).toEqual([
      {
        title: "Le Petit Prince",
        url: "https://booknode.com/le_petit_prince_0849",
      },
      {
        title: "Le Petit Prince",
        url: "https://booknode.com/le_petit_prince_0123470",
      },
    ]);
    expect(
      parseBooknodeSearchCandidates(
        `<a href="https://booknode.com/aide/route_1">Introduction à Booknode</a>`,
      ),
    ).toEqual([]);
  });

  it("parcourt la recherche par nom et retient le numero exact demande", async () => {
    const bookPageGets: string[] = [];
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/qsearch/ajax_quicksearch.php?")) {
        return {
          status: 200,
          data: `
            [Super Picsou Geant n°163](https://booknode.com/super_picsou_geant_n_163_0379714)
            [Super Picsou Geant n°1](https://booknode.com/super_picsou_geant_n1_0379552)
          `,
        };
      }
      if (url.includes("/covers")) {
        return { status: 200, data: "" };
      }
      if (/booknode\.com\/[^/?#]+_\d+/.test(url) && !url.includes("/search")) {
        bookPageGets.push(url);
      }
      if (url.includes("n_163") || url.includes("_n163_")) {
        throw new Error(`Should not fetch n°163 fiche: ${url}`);
      }
      if (url.includes("n_1") || url.includes("n1")) {
        return { status: 200, data: bookHtml() };
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const book = await fetchBooknodeMetadata("Super Picsou Geant n°01");

    expect(book).toMatchObject({
      title: "Super Picsou Geant n°1",
      imageUrl:
        "https://cdn1.booknode.com/book_cover/1691/mod11/super-picsou-geant-n1-1691432-264-432.webp",
    });
    expect(bookPageGets).toHaveLength(1);
    expect(bookPageGets[0]).toContain("n_1");
  });

  it("ne charge qu'une fiche meme quand plusieurs titres SearchYield sont alignes", async () => {
    const bookPageGets: string[] = [];
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/qsearch/ajax_quicksearch.php?")) {
        return {
          status: 200,
          data: `
            [Tintin en Amerique](https://booknode.com/tintin_en_amerique_111)
            [Tintin au Tibet](https://booknode.com/tintin_au_tibet_222)
            [Tintin au Congo](https://booknode.com/tintin_au_congo_333)
          `,
        };
      }
      if (url.includes("/covers")) {
        return { status: 200, data: "" };
      }
      if (/booknode\.com\/[^/?#]+_\d+/.test(url) && !url.includes("/search")) {
        bookPageGets.push(url);
      }
      if (url.includes("tintin_au_tibet")) {
        return {
          status: 200,
          data: bookHtml({
            title: "Tintin au Tibet",
            image:
              "https://cdn1.booknode.com/book_cover/1/full/tintin-au-tibet.jpg",
          }),
        };
      }
      if (
        url.includes("tintin_en_amerique") ||
        url.includes("tintin_au_congo")
      ) {
        throw new Error(`Should not fetch non-winner fiche: ${url}`);
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const book = await fetchBooknodeMetadata("Tintin au Tibet");
    expect(book?.title).toBe("Tintin au Tibet");
    expect(bookPageGets).toHaveLength(1);
    expect(bookPageGets[0]).toContain("tintin_au_tibet");
  });

  it("lit les jaquettes d'un JSON encodé dans un attribut sans garder l'entité", () => {
    const html = `<div data-covers="[{&quot;src&quot;:&quot;https://cdn1.booknode.com/book_cover/6025/super_picsou_geant_n179-6025003-264-432.jpg&quot;}]"></div>`;
    const urls = parseBooknodeCoverUrls(html);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((url) => !url.includes("&"))).toBe(true);
    expect(urls[0]).toContain("n179-6025003");
  });

  it("pickBestBooknodeSearchCandidate ranke localement le gagnant", () => {
    expect(
      pickBestBooknodeSearchCandidate(
        [
          {
            title: "Tintin en Amerique",
            url: "https://booknode.com/tintin_en_amerique_111",
          },
          {
            title: "Tintin au Tibet",
            url: "https://booknode.com/tintin_au_tibet_222",
          },
          {
            title: "Tintin au Congo",
            url: "https://booknode.com/tintin_au_congo_333",
          },
        ],
        "Tintin au Tibet",
      )?.url,
    ).toContain("tintin_au_tibet");
  });

  it("réutilise ProviderEvidence SearchYield sans GET search", async () => {
    readBooknodeSearchEvidence.mockResolvedValue([
      {
        title: "Tintin au Tibet",
        url: "https://booknode.com/tintin_au_tibet_222",
      },
    ]);
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/qsearch/ajax_quicksearch.php?")) {
        throw new Error(`Should not fetch search: ${url}`);
      }
      if (url.includes("/covers")) {
        return { status: 200, data: "" };
      }
      if (url.includes("tintin_au_tibet")) {
        return {
          status: 200,
          data: bookHtml({
            title: "Tintin au Tibet",
            image:
              "https://cdn1.booknode.com/book_cover/1/full/tintin-au-tibet.jpg",
          }),
        };
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const book = await fetchBooknodeMetadata("Tintin au Tibet");
    expect(book?.title).toBe("Tintin au Tibet");
    expect(promoteBooknodeSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/qsearch/ajax_quicksearch.php?")) {
        return {
          status: 200,
          data: `
            [Tintin au Tibet](https://booknode.com/tintin_au_tibet_222)
          `,
        };
      }
      if (url.includes("/covers")) {
        return { status: 200, data: "" };
      }
      if (url.includes("tintin_au_tibet")) {
        return {
          status: 200,
          data: bookHtml({
            title: "Tintin au Tibet",
            image:
              "https://cdn1.booknode.com/book_cover/1/full/tintin-au-tibet.jpg",
          }),
        };
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    await fetchBooknodeMetadata("Tintin au Tibet");
    expect(promoteBooknodeSearchEvidence).toHaveBeenCalledWith(
      "https://booknode.com/qsearch/ajax_quicksearch.php?search=Tintin%20au%20Tibet",
      expect.arrayContaining([
        expect.objectContaining({
          title: "Tintin au Tibet",
          url: "https://booknode.com/tintin_au_tibet_222",
        }),
      ]),
    );
  });

  it("utilise FlareSolverr quand Booknode bloque l'acces direct", async () => {
    process.env.FLARESOLVERR_URL = "http://flare.test";
    mockedGet.mockResolvedValueOnce({
      status: 403,
      data: "Attention Required! | Cloudflare",
    });
    mockedPost.mockImplementation(async (url: string) => {
      if (url.endsWith("/scrape")) throw new Error("Trawl indisponible");
      return {
        data: {
          solution: {
            status: 200,
            response: bookHtml(),
          },
        },
      };
    });

    const book = await fetchBooknodeMetadata(
      "https://booknode.com/super_picsou_geant_n_1_0379552",
    );

    expect(book?.title).toBe("Super Picsou Geant n°1");
    // Le lecteur tiers (r.jina.ai) ne rend plus que la page de blocage.
    expect(
      mockedGet.mock.calls.some(([url]) => String(url).includes("r.jina.ai")),
    ).toBe(false);
    expect(mockedPost).toHaveBeenCalledWith(
      "http://flare.test/v1",
      expect.objectContaining({
        cmd: "request.get",
        url: "https://booknode.com/super_picsou_geant_n_1_0379552",
      }),
      expect.objectContaining({ timeout: expect.any(Number) }),
    );
  });

  it("ne relance pas la recherche sous d'autres graphies quand le site a répondu", async () => {
    const searches: string[] = [];
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/qsearch/ajax_quicksearch.php?")) {
        searches.push(url);
        return {
          status: 200,
          data: `[Super Picsou Geant n°163](https://booknode.com/super_picsou_geant_n_163_0379714)`,
        };
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    await expect(
      fetchBooknodeMetadata("Super Picsou Geant n°179"),
    ).resolves.toBeNull();
    expect(searches).toEqual([
      "https://booknode.com/qsearch/ajax_quicksearch.php?search=Super%20Picsou%20Geant%20n%C2%B0179",
    ]);
  });

  it("retourne null sans lever quand FlareSolverr timeoute", async () => {
    process.env.FLARESOLVERR_URL = "http://flare.test";
    mockedGet.mockResolvedValueOnce({
      status: 403,
      data: "Attention Required! | Cloudflare",
    });
    mockedPost.mockRejectedValueOnce(new Error("timeout"));

    await expect(
      fetchBooknodeMetadata(
        "https://booknode.com/super_picsou_geant_n_1_0379552",
      ),
    ).resolves.toBeNull();
  });
});

function bookHtml({
  title = "Super Picsou Geant n°1",
  image = "https://cdn1.booknode.com/book_cover/1691/full/super-picsou-geant-n1-1691432.jpg",
}: {
  title?: string;
  image?: string;
} = {}) {
  return `
    <html>
      <head>
        <meta property="og:title" content="${title} - Bande Dessinee de Super Picsou Geant"/>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Book",
            "@id": "https://booknode.com/#/schema/media/379552",
            "name": ${JSON.stringify(title)},
            "image": ${JSON.stringify(image)},
            "description": "Histoires:\\n\\nPicsou et les mousquetaires de l'espace. Attention... Donald travaille !",
            "author": [{ "@type": "Person", "name": "Super Picsou Geant" }],
            "genre": ["Bande dessinee", "Humour", "Aventure", "Walt Disney"],
            "aggregateRating": {
              "@type": "AggregateRating",
              "ratingValue": 8.33,
              "ratingCount": 147,
              "bestRating": 10,
              "reviewCount": 8
            },
            "isPartOf": {
              "@type": "BookSeries",
              "name": "Super Picsou Geant",
              "url": "https://booknode.com/serie/super-picsou-geant",
              "position": 1
            },
            "isbn": "9782800150000",
            "datePublished": "1961-03-01",
            "numberOfPages": 196
          }
        </script>
      </head>
      <body>
        <h1>${title}</h1>
      </body>
    </html>
  `;
}

function bookMarkdown() {
  return `
Title: Super Picsou Geant n°1 - Bande Dessinee de Super Picsou Geant

URL Source: https://booknode.com/super_picsou_geant_n_1_0379552

Livres

847 439

Commentaires Comms

2 933 031

# Super Picsou Geant n°1

Bande Dessinee

147 notes | [8 commentaires](https://booknode.com/super_picsou_geant_n1_0379552/commentaires)

[![Image 5: Couverture du livre Super Picsou Geant n°1](https://cdn1.booknode.com/book_cover/1691/super_picsou_geant_n1-1691432-264-432.webp)](https://booknode.com/super_picsou_geant_n1_0379552/covers)

#### Auteur

* [Super Picsou Geant](https://booknode.com/auteur/super-picsou-geant)(Ecrivain)

#### Serie

[Super Picsou Geant (249 bandes dessinees)](https://booknode.com/serie/super-picsou-geant "Serie Super Picsou Geant")

#### Themes

[Bande dessinee](https://booknode.com/theme/bande-dessinee_41948), [Humour](https://booknode.com/theme/humour_422), [Aventure](https://booknode.com/theme/aventure_4125), [Gags](https://booknode.com/theme/gags_45585), [Walt Disney](https://booknode.com/theme/walt-disney_49826)

Resume

Histoires:

Picsou et les mousquetaires de l'espace

Attention... Donald travaille !

#### Acheter neuf

[7.30 €Amazon](https://booknode.com/modules/buylink_redirect.php?idstore=2&idbook=379552&state=1&context=bookpage)
[8.36 €Fnac](https://booknode.com/modules/buylink_redirect.php?idstore=32&idbook=379552&state=1&context=bookpage)

#### Acheter d'occasion

[2.06 €Amazon](https://booknode.com/modules/buylink_redirect.php?idstore=2&idbook=379552&state=0&context=bookpage)

[Afficher en entier](javascript:void(0))
  `;
}

function deathNoteCoversMarkdown() {
  return `
![Image 5](https://cdn1.booknode.com/book_cover/987/death_note_tome_1-986958-264-432.webp)
https://cdn1.booknode.com/book_cover/987/full/death-note-tome-1-986958.jpg
https://cdn1.booknode.com/book_cover/3183/full/death-note-tome-1-3183443.jpg
https://cdn1.booknode.com/book_cover/553/full/death-note-tome-1-552530.jpg
https://cdn1.booknode.com/book_cover/987/death_note_tome_1-986958-264-432.webp
  `;
}
