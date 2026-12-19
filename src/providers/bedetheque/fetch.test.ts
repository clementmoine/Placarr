import axios, { type AxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
  },
}));

const readBedethequeSeriesEvidence = vi.fn();
const promoteBedethequeSeriesEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readBedethequeSeriesEvidence(url),
    promote: (url, hits) => promoteBedethequeSeriesEvidence(url, hits),
  }),
);

import {
  fetchBedethequeMetadata,
  parseBedethequeAlbumInfoFields,
  parseBedethequeAlbumPage,
  parseBedethequeCreditedRoles,
  parseBedethequeMediaUrls,
  parseBedethequeSaleListings,
  parseBedethequeRetailPrices,
  parseBedethequeSeriesAlbumEntries,
  parseBedethequeSeriesAlbumLinks,
  pickBedethequeAlbumLink,
  pickBedethequeHorsSerieAlbumPath,
  pickBedethequeSeriesCandidate,
  rankBedethequeSeriesCandidates,
  bedethequeAlbumMatchesBarcode,
  isKnownBedethequePriceEstimate,
  searchBedethequeSeries,
} from "./fetch";

const mockedGet = vi.mocked(axios.get);

describe("bedetheque fetch", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    readBedethequeSeriesEvidence.mockReset();
    promoteBedethequeSeriesEvidence.mockReset();
    readBedethequeSeriesEvidence.mockResolvedValue(null);
    promoteBedethequeSeriesEvidence.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads album identifiers and special issues with reordered attributes", () => {
    const album = parseBedethequeAlbumPage(
      `
        <input value='95406' id='IdAlbum' type='hidden'>
        <input value='/media/Couvertures/noel.jpg' id='Couverture' type='hidden'>
        <input value='9782010000009' id='EAN' type='hidden'>
        <input value='Mickey &amp; Co.' id='TitreOriginal' type='hidden'>
        <h2>Connexion</h2>
        <h1 class='album'><a title='Mickey &amp; Co.' href='/serie-42-BD-Mickey-Co.html'>Mickey</a></h1>
        <h2 class='bdt-ah-sub album-title'><span class='issue bdt-numa'>HS-Noel</span>. Noël Tome 3</h2>
      `,
      "https://www.bedetheque.com/album.html",
    );

    expect(album).toMatchObject({
      id: "95406",
      title: "Mickey & Co. - Noël Tome 3",
      seriesName: "Mickey & Co.",
      issueNumber: "hs-noel",
      imageUrl: "https://www.bedetheque.com/media/Couvertures/noel.jpg",
      barcode: "9782010000009",
      alternateTitles: ["Mickey & Co."],
    });
    expect(album?.seriesPosition).toBeUndefined();
  });

  it("parse une fiche album à partir des metas et champs structurels", () => {
    const album = parseBedethequeAlbumPage(
      albumHtml(),
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html",
    );

    expect(album).toMatchObject({
      id: "56641",
      seriesName: "Super Picsou Géant",
      seriesPosition: 7,
      publisher: "EDI-Monde",
      releaseYear: 1984,
      pageCount: 192,
      format: "Format normal",
      weight: "390 g",
      priceEstimate: "de 5 à 10 euros",
      legalDeposit: "05/1983",
      genre: "Europe - Jeunesse",
      imageUrl: "https://www.bedetheque.com/media/Couvertures/Couv_56641.jpg",
      ratingValue: 4,
      ratingCount: 5,
    });
    expect(album?.title).toBe("Super Picsou Géant n°7");
    expect(album?.description).toContain("Picsou et les mousquetaires");
    expect(album?.credits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: "Scénario",
          names: expect.arrayContaining(["Barosso, Abramo"]),
        }),
        expect.objectContaining({
          role: "Dessin",
          names: expect.arrayContaining(["Croci, Patrice"]),
        }),
      ]),
    );
  });

  it("parse les champs label de la fiche album", () => {
    expect(parseBedethequeAlbumInfoFields(albumHtml())).toMatchObject({
      planches: "192",
      format: "Format normal",
      poids: "390 g",
      estimation: "de 5 à 10 euros",
      "dépot légal": "05/1983",
      editeur: "EDI-Monde",
    });
  });

  it("ignore les estimations « non coté » (absence de cote marché)", () => {
    expect(isKnownBedethequePriceEstimate("non coté")).toBe(false);
    expect(isKnownBedethequePriceEstimate("non côté")).toBe(false);
    expect(isKnownBedethequePriceEstimate("de 5 à 10 euros")).toBe(true);

    const album = parseBedethequeAlbumPage(
      albumHtml({ priceEstimate: "non coté" }),
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html",
    );

    expect(album?.priceEstimate).toBeUndefined();
  });

  it("parse le numéro d'album des tomes récents sans « Numéro » dans l'URL", () => {
    const album = parseBedethequeAlbumPage(
      modernTomeAlbumHtml(),
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-178-Picsou-Contre-Gripsou-204343.html",
    );

    expect(album).toMatchObject({
      id: "204343",
      title: "Super Picsou Géant n°178",
      seriesPosition: 178,
    });
  });

  it("groupe les auteurs par métier BD", () => {
    const credits = parseBedethequeCreditedRoles(albumHtml());
    expect(credits.find((entry) => entry.role === "Scénario")?.names).toEqual([
      "Barosso, Abramo",
    ]);
    expect(credits.find((entry) => entry.role === "Couverture")?.names).toEqual(
      ["Croci, Patrice", "Guillaume, René"],
    );
  });

  it("extrait les URLs media (couverture, verso, planches) depuis la fiche", () => {
    const html = albumHtml({
      extraMedia: `
        <a href="https://www.bedetheque.com/media/Versos/Verso_56641.jpg">verso</a>
        <a href="https://www.bedetheque.com/media/Planches/PlancheA_56641.jpg">planche</a>
      `,
    });
    const media = parseBedethequeMediaUrls(html);
    expect(media).toEqual(
      expect.arrayContaining([
        {
          url: "https://www.bedetheque.com/media/Couvertures/Couv_56641.jpg",
          mediaKind: "Couvertures",
        },
        {
          url: "https://www.bedetheque.com/media/Versos/Verso_56641.jpg",
          mediaKind: "Versos",
        },
        {
          url: "https://www.bedetheque.com/media/Planches/PlancheA_56641.jpg",
          mediaKind: "Planches",
        },
      ]),
    );

    const album = parseBedethequeAlbumPage(
      html,
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html",
    );
    expect(album?.media?.length).toBe(3);
  });

  it("extrait les annonces marketplace depuis une fiche album", () => {
    const html = albumHtml({
      saleRows: `
        <tr role="row" id="Vente_123">
          <td class="tdv">1. Tome 1</td>
          <td class="tdv"><a href="https://www.bedetheque.com/ventes/search?RechVendeur=rcdb"><u>rcdb</u></a></td>
          <td class="tdv"><b>Comme neuf</b></td>
          <td class="tdv dt-right prix-annonce">19.99€</td>
        </tr>
        <tr role="row" id="Vente_456">
          <td class="tdv">1. Tome 1</td>
          <td class="tdv"><a href="https://www.bedetheque.com/ventes/search?RechVendeur=alice"><u>alice</u></a></td>
          <td class="tdv"><b>Très bon état</b></td>
          <td class="tdv dt-right prix-annonce">14.00€</td>
        </tr>
      `,
    });
    const listings = parseBedethequeSaleListings(html);
    expect(listings).toEqual([
      {
        listingId: "456",
        seller: "alice",
        condition: "Très bon état",
        priceCents: 1400,
      },
      {
        listingId: "123",
        seller: "rcdb",
        condition: "Comme neuf",
        priceCents: 1999,
      },
    ]);

    const album = parseBedethequeAlbumPage(
      html,
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html",
    );
    expect(album?.saleListings?.length).toBe(2);
  });

  it("extrait le prix neuf BDfugue quand il est rendu dans le HTML", () => {
    const retail = parseBedethequeRetailPrices(
      albumHtml({ retailNewPrice: "7.90" }),
    );
    expect(retail).toEqual({ priceNewCents: 790 });

    const album = parseBedethequeAlbumPage(
      albumHtml({ retailNewPrice: "7.90" }),
      "https://www.bedetheque.com/BD-Dragon-Ball-Z-Tome-1-1re-partie-Les-Saiyens-1-110422.html",
    );
    expect(album?.retailPrices).toEqual({ priceNewCents: 790 });
  });

  it("extrait un titre original depuis le nom de série entre parenthèses", () => {
    const album = parseBedethequeAlbumPage(
      albumHtml({
        seriesTitle: "L&#39;Attaque des Titans (Shingeki no Kyojin)",
      }),
      "https://www.bedetheque.com/BD-L-Attaque-Des-Titans-Tome-1-Numero-1-1.html",
    );

    expect(album?.alternateTitles).toContain("Shingeki no Kyojin");
  });

  it("extrait les liens d'albums numérotés depuis une fiche série", () => {
    const links = parseBedethequeSeriesAlbumLinks(`
      <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html">7</a>
      <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-2-Numero-2-478947.html">2</a>
    `);

    expect(links).toEqual([
      {
        issue: "7",
        albumId: "56641",
        albumPath: "BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html",
      },
      {
        issue: "2",
        albumId: "478947",
        albumPath: "BD-Super-Picsou-Geant-Tome-2-Numero-2-478947.html",
      },
    ]);
    expect(pickBedethequeAlbumLink(links, "7")).toBe(
      "BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html",
    );
  });

  it("extrait les liens Tome actuels de Bédéthèque", () => {
    const links = parseBedethequeSeriesAlbumLinks(`
      <a href="https://www.bedetheque.com/BD-Naruto-Tome-1-Naruto-Uzumaki-24065.html">1</a>
      <a href="https://www.bedetheque.com/BD-Naruto-Tome-2-Un-client-embarrassant-24064.html">2</a>
    `);

    expect(links).toEqual([
      {
        issue: "1",
        albumId: "24065",
        albumPath: "BD-Naruto-Tome-1-Naruto-Uzumaki-24065.html",
      },
      {
        issue: "2",
        albumId: "24064",
        albumPath: "BD-Naruto-Tome-2-Un-client-embarrassant-24064.html",
      },
    ]);
  });

  it("extrait les liens d'albums bis (Tome-100Bis / Numero-100-Bis)", () => {
    const links = parseBedethequeSeriesAlbumLinks(`
      <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-100Bis-Numero-100-Bis-75048.html">100 Bis</a>
      <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-97Bis-Numero-97-Bis-87680.html">97 Bis</a>
    `);

    expect(links).toEqual([
      {
        issue: "100bis",
        albumId: "75048",
        albumPath:
          "BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-100Bis-Numero-100-Bis-75048.html",
      },
      {
        issue: "97bis",
        albumId: "87680",
        albumPath:
          "BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-97Bis-Numero-97-Bis-87680.html",
      },
    ]);
    expect(pickBedethequeAlbumLink(links, "100bis")).toBe(
      "BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-100Bis-Numero-100-Bis-75048.html",
    );
    expect(pickBedethequeAlbumLink(links, "100")).toBeNull();
  });

  it("parse la fiche d'un numéro bis (h2 « 100Bis. ») sans le confondre avec le 100", () => {
    const album = parseBedethequeAlbumPage(
      bisAlbumHtml(),
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-100Bis-Numero-100-Bis-75048.html",
    );

    expect(album?.issueNumber).toBe("100bis");
    expect(album?.seriesPosition).toBe(100);
    expect(album?.title).toBe(
      "Super Picsou Géant (Supplément Picsou Magazine) n°100bis",
    );
  });

  it("extrait les entrées titrées d'une fiche série (label + titre complet)", () => {
    const entries = parseBedethequeSeriesAlbumEntries(hsSeriesListingHtml());

    expect(entries).toEqual([
      {
        albumPath:
          "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-1-Numero-1-478946.html",
        albumId: "478946",
        label: "1",
        title: "Super Picsou Géant -1- Numéro 1",
      },
      {
        albumPath:
          "https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-HDP1-497308.html",
        albumId: "497308",
        label: "HS-HDP1",
        title:
          "Super Picsou Géant -HS-HDP1- L'histoire de la dynastie Picsou Tome 1",
      },
      {
        albumPath:
          "https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-SPM1-468192.html",
        albumId: "468192",
        label: "HS-SPM1",
        title:
          "Super Picsou Géant -HS-SPM1- Picsou - Des souvenirs par millions Tome 1",
      },
    ]);
  });

  it("choisit le bon hors-série par similarité même quand deux HS partagent « Tome 1 »", () => {
    const entries = parseBedethequeSeriesAlbumEntries(hsSeriesListingHtml());

    expect(
      pickBedethequeHorsSerieAlbumPath(
        entries,
        "Super Picsou Géant - Hors-Série - Picsou - Des souvenirs par millions - Tome 1",
      ),
    ).toBe(
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-SPM1-468192.html",
    );

    expect(
      pickBedethequeHorsSerieAlbumPath(
        entries,
        "Super Picsou Géant - Hors-Série - L'histoire de la dynastie Picsou - Tome 1",
      ),
    ).toBe(
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-HDP1-497308.html",
    );
  });

  it("choisit les hors-série codés HS2017 (sans tiret après HS)", () => {
    const entries = parseBedethequeSeriesAlbumEntries(`
      <li>
        <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-SJ2-Picsou-et-l-enigme-de-l-Atlanduck-451487.html" title="Voir la fiche Album de Super Picsou Géant -HS-SJ2- Picsou et l'enigme de l'Atlanduck">
          <img src="https://www.bedetheque.com/cache/thb_couv/Couv_451487.jpg" alt="Super Picsou Géant -HS-SJ2- Picsou et l'enigme de l'Atlanduck">
        </a>
        <div class="sous-titre"><span class="numa-serie"><b>HS-SJ2</b> - </span> Picsou et l'enigme de l'Atlanduck</div>
      </li>
      <li>
        <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-HS2017-Tout-Picsou-de-A-a-Z-315785.html" title="Voir la fiche Album de Super Picsou Géant -HS2017- Tout Picsou de A à Z">
          <img src="https://www.bedetheque.com/cache/thb_couv/Couv_315785.jpg" alt="Super Picsou Géant -HS2017- Tout Picsou de A à Z">
        </a>
        <div class="sous-titre"><span class="numa-serie"><b>HS2017</b> - </span> Tout Picsou de A à Z</div>
      </li>
    `);

    expect(
      pickBedethequeHorsSerieAlbumPath(
        entries,
        "Super Picsou Géant - Hors-Série - Tout Picsou de A à Z",
      ),
    ).toBe(
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-HS2017-Tout-Picsou-de-A-a-Z-315785.html",
    );
  });

  it("ne choisit jamais un numéro ordinaire pour une demande hors-série", () => {
    const entries = parseBedethequeSeriesAlbumEntries(hsSeriesListingHtml());
    // Aucun HS ne colle : la Tome-1 ordinaire ne doit pas servir de repli.
    expect(
      pickBedethequeHorsSerieAlbumPath(
        entries,
        "Une toute autre série - Hors-Série - Sujet inconnu",
      ),
    ).toBeNull();
  });

  it("parse la fiche d'un hors-série sans confondre le « Tome 1 » du sous-titre", () => {
    const album = parseBedethequeAlbumPage(
      hsAlbumHtml(),
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-SPM1-468192.html",
    );

    expect(album?.issueNumber).toBe("hs-spm1");
    expect(album?.seriesPosition).toBeUndefined();
    expect(album?.title).toBe(
      "Super Picsou Géant - Picsou - Des souvenirs par millions Tome 1",
    );
  });

  it("lit le sous-titre du balisage actuel (h2.bdt-ah-sub), pas le h2 « Connexion »", () => {
    const html = `
      <title>Super Picsou Géant -HS2022/11- Histoires de Noël</title>
      <meta property="og:title" content="Super Picsou Géant -HS2022/11- Histoires de Noël" />
      <input type="hidden" id="IdAlbum" value="462620" />
      <h2><i class="fa-solid fa-right-to-bracket"></i> Connexion</h2>
      <h1><a href="https://www.bedetheque.com/serie-11795-BD-Super-Picsou-Geant.html" title="Super Picsou Géant">Super Picsou Géant</a></h1>
      <h2 class="bdt-ah-sub">
        <span class="bdt-numa">HS2022/11</span>. Histoires de Noël      </h2>
      <h2>287 albums</h2>
    `;
    const album = parseBedethequeAlbumPage(
      html,
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-HS2022-11-Histoires-de-Noel-462620.html",
    );

    expect(album?.title).toBe("Super Picsou Géant - Histoires de Noël");
    expect(album?.seriesPosition).toBeUndefined();

    const numbered = parseBedethequeAlbumPage(
      `<input type="hidden" id="IdAlbum" value="56638" />
      <h2><i class="fa-solid fa-right-to-bracket"></i> Connexion</h2>
      <h1><a href="https://www.bedetheque.com/serie-11795-BD-Super-Picsou-Geant.html" title="Super Picsou Géant">Super Picsou Géant</a></h1>
      <h2 class="bdt-ah-sub">10<span class="bdt-numa"></span>. Numéro 10</h2>`,
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-10-Numero-10-56638.html",
    );
    expect(numbered?.title).toBe("Super Picsou Géant n°10");
  });

  it("garde la série variante en fallback derrière la série principale", () => {
    const ranked = rankBedethequeSeriesCandidates(
      "Super Picsou Géant n°100bis",
      [
        { id: 11795, label: "Super Picsou Géant" },
        {
          id: 18476,
          label: "Super Picsou Géant (Supplément Picsou Magazine)",
        },
      ],
    );

    expect(ranked.map((candidate) => candidate.id)).toEqual([11795, 18476]);
  });

  it("écarte une série spinoff quand le tome demandé ne la mentionne pas", () => {
    const picked = pickBedethequeSeriesCandidate("One Piece n°02", [
      { id: 4594, label: "One Piece" },
      { id: 999, label: "One Piece Z" },
    ]);

    expect(picked?.label).toBe("One Piece");
  });

  it("choisit la bonne série quand l'autocomplete en propose plusieurs", () => {
    const picked = pickBedethequeSeriesCandidate("Super Picsou Géant n°7", [
      { id: 11795, label: "Super Picsou Géant" },
      {
        id: 18476,
        label: "Super Picsou Géant (Supplément Picsou Magazine)",
      },
    ]);

    expect(picked?.id).toBe(11795);
  });

  it("accepte un album sans EAN quand un barcode est fourni", () => {
    const album = parseBedethequeAlbumPage(
      albumHtml(),
      "https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html",
    );
    expect(bedethequeAlbumMatchesBarcode(album!, "9782344072578")).toBe(true);
  });

  it("rejette un album dont l'EAN ne correspond pas au barcode attendu", () => {
    const album = parseBedethequeAlbumPage(
      albumHtml({ ean: "9782803604562" }),
      "https://www.bedetheque.com/BD-Asterix-le-Gaulois-1.html",
    );
    expect(bedethequeAlbumMatchesBarcode(album!, "9782344072578")).toBe(false);
    expect(bedethequeAlbumMatchesBarcode(album!, "9782803604562")).toBe(true);
  });

  it("résout Super Picsou n°7 via autocomplete + fiche série + album", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/ajax/tout")) {
        return {
          status: 200,
          data: [{ id: "S11795", label: "Super Picsou Géant" }],
        };
      }
      if (url.includes("/albums-11795-")) {
        return {
          status: 200,
          data: `<a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html">7</a>`,
        };
      }
      if (url.includes("BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html")) {
        return { status: 200, data: albumHtml() };
      }
      return { status: 404, data: "" };
    });

    const album = await fetchBedethequeMetadata("Super Picsou Géant n°7");
    expect(album?.id).toBe("56641");
    expect(album?.imageUrl).toContain("Couv_56641.jpg");
  });

  it("lit un numéro nu final comme le tome : « Super Picsou Géant 7 »", async () => {
    const terms: string[] = [];
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/ajax/tout")) {
        const term = new URL(url).searchParams.get("term") ?? "";
        terms.push(term);
        // L'autocomplete ne connaît que les séries : le titre avec son
        // numéro ne donne rien.
        return {
          status: 200,
          data: /\d/.test(term)
            ? []
            : [{ id: "S11795", label: "Super Picsou Géant" }],
        };
      }
      if (url.includes("/albums-11795-")) {
        return {
          status: 200,
          data: `<a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-1-Numero-1-50001.html">1</a>
            <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html">7</a>`,
        };
      }
      if (url.includes("BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html")) {
        return { status: 200, data: albumHtml() };
      }
      return { status: 404, data: "" };
    });

    const album = await fetchBedethequeMetadata("Super Picsou Géant 7");
    expect(album?.id).toBe("56641");
    expect(terms).toEqual(["super picsou geant"]);
  });

  it("ne demande pas deux fois la même série à la casse près", async () => {
    const terms: string[] = [];
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/ajax/tout")) {
        terms.push(new URL(url).searchParams.get("term") ?? "");
        return { status: 200, data: [] };
      }
      return { status: 404, data: "" };
    });

    await fetchBedethequeMetadata("Trésors de Donald");
    expect(terms).toHaveLength(1);
  });

  it("résout un numéro bis via la série variante quand la principale ne l'a pas", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/ajax/tout")) {
        return {
          status: 200,
          data: [
            { id: "S11795", label: "Super Picsou Géant" },
            {
              id: "S18476",
              label: "Super Picsou Géant (Supplément Picsou Magazine)",
            },
          ],
        };
      }
      if (url.includes("/albums-11795-")) {
        return {
          status: 200,
          data: `<a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-100-Numero-100-56800.html">100</a>`,
        };
      }
      if (url.includes("/albums-18476-")) {
        return {
          status: 200,
          data: `<a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-100Bis-Numero-100-Bis-75048.html">100 Bis</a>`,
        };
      }
      if (url.includes("Tome-100Bis-Numero-100-Bis-75048.html")) {
        return { status: 200, data: bisAlbumHtml() };
      }
      return { status: 404, data: "" };
    });

    const album = await fetchBedethequeMetadata("Super Picsou Géant n°100bis");
    expect(album?.id).toBe("75048");
    expect(album?.issueNumber).toBe("100bis");
    expect(album?.title).toBe(
      "Super Picsou Géant (Supplément Picsou Magazine) n°100bis",
    );
  });

  it("cherche la série seule pour un numéro bis nu : « Super Picsou Géant 100bis »", async () => {
    const terms: string[] = [];
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/ajax/tout")) {
        const term = new URL(url).searchParams.get("term") ?? "";
        terms.push(term);
        return {
          status: 200,
          data: /\d/.test(term)
            ? []
            : [
                {
                  id: "S18476",
                  label: "Super Picsou Géant (Supplément Picsou Magazine)",
                },
              ],
        };
      }
      if (url.includes("/albums-18476-")) {
        return {
          status: 200,
          data: `<a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Supplement-Picsou-Magazine-Tome-100Bis-Numero-100-Bis-75048.html">100 Bis</a>`,
        };
      }
      if (url.includes("Tome-100Bis-Numero-100-Bis-75048.html")) {
        return { status: 200, data: bisAlbumHtml() };
      }
      return { status: 404, data: "" };
    });

    const album = await fetchBedethequeMetadata("Super Picsou Géant 100bis");
    expect(album?.id).toBe("75048");
    expect(terms).toEqual(["super picsou geant"]);
  });

  it("résout un hors-série via la partie série du titre + similarité de sous-titre", async () => {
    mockedGet.mockImplementation(
      async (url: string, config?: AxiosRequestConfig) => {
        if (url.includes("/ajax/tout")) {
          // Comme en réel : l'autocomplete ne répond qu'au nom de série seul,
          // pas au titre complet contenant « Hors-Série » et le sous-titre.
          const term = String(config?.params?.term ?? "").toLowerCase();
          if (term.includes("hors") || term.includes("souvenirs")) {
            return { status: 200, data: [] };
          }
          return {
            status: 200,
            data: [{ id: "S11795", label: "Super Picsou Géant" }],
          };
        }
        if (url.includes("/albums-11795-")) {
          return { status: 200, data: hsSeriesListingHtml() };
        }
        if (url.includes("BD-Super-Picsou-Geant-HS-SPM1-468192.html")) {
          return { status: 200, data: hsAlbumHtml() };
        }
        return { status: 404, data: "" };
      },
    );

    const album = await fetchBedethequeMetadata(
      "Super Picsou Géant - Hors-Série - Picsou - Des souvenirs par millions - Tome 1",
    );
    expect(album?.id).toBe("468192");
    expect(album?.issueNumber).toBe("hs-spm1");
  });

  it("une demande numérotée ordinaire ne suit jamais un lien hors-série", async () => {
    const fetchedUrls: string[] = [];
    mockedGet.mockImplementation(async (url: string) => {
      fetchedUrls.push(url);
      if (url.includes("/ajax/tout")) {
        return {
          status: 200,
          data: [{ id: "S11795", label: "Super Picsou Géant" }],
        };
      }
      if (url.includes("/albums-11795-")) {
        return { status: 200, data: hsSeriesListingHtml() };
      }
      return { status: 404, data: "" };
    });

    await fetchBedethequeMetadata("Super Picsou Géant n°1");

    expect(
      fetchedUrls.some((url) => url.includes("Tome-1-Numero-1-478946")),
    ).toBe(true);
    expect(fetchedUrls.some((url) => url.includes("-HS-"))).toBe(false);
  });

  it("écarte un hit titre si l'EAN de la fiche contredit le barcode", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (url.includes("/ajax/tout")) {
        return {
          status: 200,
          data: [{ id: "S11795", label: "Super Picsou Géant" }],
        };
      }
      if (url.includes("/albums-11795-")) {
        return {
          status: 200,
          data: `<a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html">7</a>`,
        };
      }
      if (url.includes("BD-Super-Picsou-Geant-Tome-7-Numero-7-56641.html")) {
        return { status: 200, data: albumHtml({ ean: "9782803604562" }) };
      }
      return { status: 404, data: "" };
    });

    const album = await fetchBedethequeMetadata("Super Picsou Géant n°7", {
      barcode: "9782344072578",
    });
    expect(album).toBeNull();
  });

  it("réutilise ProviderEvidence series SearchYield sans HTTP", async () => {
    const hits = [{ id: 11795, label: "Super Picsou Géant" }];
    readBedethequeSeriesEvidence.mockResolvedValueOnce(hits);

    await expect(searchBedethequeSeries("Super Picsou Géant")).resolves.toEqual(
      hits,
    );
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promoteBedethequeSeriesEvidence).not.toHaveBeenCalled();
  });

  it("promotes series SearchYield after a live ajax GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: [{ id: "S11795", label: "Super Picsou Géant" }],
    } as never);

    await expect(searchBedethequeSeries("Super Picsou Géant")).resolves.toEqual(
      [{ id: 11795, label: "Super Picsou Géant" }],
    );
    expect(promoteBedethequeSeriesEvidence).toHaveBeenCalledWith(
      expect.stringContaining("/ajax/tout?term="),
      [{ id: 11795, label: "Super Picsou Géant" }],
    );
  });
});

function albumHtml(
  options: {
    ean?: string;
    seriesTitle?: string;
    extraMedia?: string;
    saleRows?: string;
    retailNewPrice?: string;
    priceEstimate?: string;
  } = {},
) {
  const ean = options.ean ?? "";
  const seriesTitle = options.seriesTitle ?? "Super Picsou Géant";
  const extraMedia = options.extraMedia ?? "";
  const saleRows = options.saleRows ?? "";
  const retailNewPrice = options.retailNewPrice ?? "";
  const priceEstimate = options.priceEstimate ?? "de 5 à 10 euros";
  return `
    <title>Super Picsou Géant -7- Numéro 7</title>
    <meta property="og:title" content="Super Picsou Géant -7- Numéro 7" />
    <meta property="og:image" content="https://www.bedetheque.com/media/Couvertures/Couv_56641.jpg" />
    <input type="hidden" id="IdAlbum" value="56641" />
    <input type="hidden" id="EAN" value="${ean}">
    <input type="hidden" id="Couverture" value="https://www.bedetheque.com/media/Couvertures/Couv_56641.jpg">
    <h1><a href="https://www.bedetheque.com/serie-11795-BD-Super-Picsou-Geant.html" title="${seriesTitle}">${seriesTitle}</a></h1>
    <h2>7<span class="numa"></span>. Numéro 7</h2>
    <span itemprop="publisher" class='editeur'>EDI-Monde</span>
    <span class='annee'>1984</span>
    <span itemprop="ratingValue">4.0</span>
    <span itemprop="ratingCount">5</span>
    <meta itemprop="genre" content="Europe - Jeunesse">
    <span itemprop="numberOfPages">192</span> pages
    <p id="p-serie"><span itemprop="description">Histoires Inclues :
1 Picsou et les mousquetaires de l'espace
2 Sir Lock à la chasse au renard
 </span></p>
    <input type="hidden" id="prix_bdfugue" value="${retailNewPrice}">
    <div class='liste-auteurs'>
      <span class='metier'>(Scénario)</span><a href="#" title="Voir la fiche de Barosso, Abramo">Barosso, Abramo</a>
      <span class='metier'>(Dessin)</span><a href="#" title="Voir la fiche de Croci, Patrice">Croci, Patrice</a>
      <span class='metier'>(Couverture)</span><a href="#" title="Voir la fiche de Croci, Patrice">Croci, Patrice</a>
      <span class='metier'>(Couverture)</span><a href="#" title="Voir la fiche de Guillaume, René">Guillaume, René</a>
    </div>
    <ul>
      <li><label>Dépot légal : </label>05/1983</li>
      <li><label>Estimation : </label>${priceEstimate}</li>
      <li><label>Editeur : </label>EDI-Monde</li>
      <li><label>Format : </label>Format normal</li>
      <li><label>Planches :</label>192</li>
      <li><label>Poids :</label>390 g</li>
    </ul>
    ${extraMedia}
    <table>${saleRows}</table>
  `;
}

function hsSeriesListingHtml() {
  return `
    <li>
      <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-1-Numero-1-478946.html" title="Voir la fiche Album de Super Picsou Géant -1- Numéro 1">
        <img src="https://www.bedetheque.com/cache/thb_couv/Couv_478946.jpg" alt="Super Picsou Géant -1- Numéro 1">
      </a>
      <div class="sous-titre"><span class="numa-serie"><b>1</b> - </span> Numéro 1</div>
    </li>
    <li>
      <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-HDP1-497308.html" title="Voir la fiche Album de Super Picsou Géant -HS-HDP1- L&#039;histoire de la dynastie Picsou Tome 1">
        <img src="https://www.bedetheque.com/cache/thb_couv/Couv_497308.jpg" alt="Super Picsou Géant -HS-HDP1- L'histoire de la dynastie Picsou Tome 1">
      </a>
      <div class="sous-titre"><span class="numa-serie"><b>HS-HDP1</b> - </span> L'histoire de la dynastie Picsou Tome 1</div>
    </li>
    <li>
      <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-HS-SPM1-468192.html" title="Voir la fiche Album de Super Picsou Géant -HS-SPM1- Picsou - Des souvenirs par millions Tome 1">
        <img src="https://www.bedetheque.com/cache/thb_couv/Couv_468192.jpg" alt="Super Picsou Géant -HS-SPM1- Picsou - Des souvenirs par millions Tome 1">
      </a>
      <div class="sous-titre"><span class="numa-serie"><b>HS-SPM1</b> - </span> Picsou - Des souvenirs par millions Tome 1</div>
    </li>
  `;
}

function hsAlbumHtml() {
  return `
    <title>Super Picsou Géant -HS-SPM1- Picsou - Des souvenirs par millions Tome 1</title>
    <meta property="og:title" content="Super Picsou Géant -HS-SPM1- Picsou - Des souvenirs par millions Tome 1" />
    <meta property="og:image" content="https://www.bedetheque.com/media/Couvertures/Couv_468192.jpg" />
    <input type="hidden" id="IdAlbum" value="468192" />
    <h1><a href="https://www.bedetheque.com/serie-11795-BD-Super-Picsou-Geant.html" title="Super Picsou Géant">Super Picsou Géant</a></h1>
    <h2><span class="numa">HS-SPM1</span>. Picsou - Des souvenirs par millions Tome 1</h2>
    <span itemprop="publisher" class='editeur'>Unique Héritage Media</span>
    <span class='annee'>2023</span>
    <ul>
      <li><label>Estimation : </label>non coté</li>
    </ul>
  `;
}

function bisAlbumHtml() {
  return `
    <title>Super Picsou Géant (Supplément Picsou Magazine) -100Bis- Numéro 100 Bis</title>
    <meta property="og:title" content="Super Picsou Géant (Supplément Picsou Magazine) -100Bis- Numéro 100 Bis" />
    <meta property="og:image" content="https://www.bedetheque.com/media/Couvertures/Couv_75048.jpg" />
    <input type="hidden" id="IdAlbum" value="75048" />
    <h1><a href="https://www.bedetheque.com/serie-18476-BD-Super-Picsou-Geant-Supplement-Picsou-Magazine.html" title="Super Picsou Géant (Supplément Picsou Magazine)">Super Picsou Géant (Supplément Picsou Magazine)</a></h1>
    <h2>100<span class="numa">Bis</span>. Numéro 100 Bis</h2>
    <span itemprop="publisher" class='editeur'>EDI-Monde</span>
    <span class='annee'>2000</span>
    <ul>
      <li><label>Estimation : </label>non coté</li>
    </ul>
  `;
}

function modernTomeAlbumHtml() {
  return `
    <title>Super Picsou Géant -178- Picsou Contre Gripsou !</title>
    <meta property="og:title" content="Super Picsou Géant -178- Picsou Contre Gripsou !" />
    <meta property="og:url" content="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-178-Picsou-Contre-Gripsou-204343.html" />
    <input type="hidden" id="IdAlbum" value="204343" />
    <h1><a href="https://www.bedetheque.com/serie-11795-BD-Super-Picsou-Geant.html" title="Super Picsou Géant">Super Picsou Géant</a></h1>
    <h2>178<span class="numa"></span>. Picsou Contre Gripsou !</h2>
    <a href="https://www.bedetheque.com/BD-Super-Picsou-Geant-Tome-1-Numero-1-478946.html">1</a>
    <ul>
      <li><label>Estimation : </label>non coté</li>
    </ul>
  `;
}

/** Gabarit actuel (2026-12-19) : en-tête `bdt-ah`, fiches `dl.bdt-sheet`, annonces `bdt-classified`. */
function currentAlbumHtml(options: {
  id: string;
  sheetEan: string;
  hiddenEan: string;
  siblingEan?: string;
}) {
  const sheet = (id: string, ean: string) => `
    <dl class="bdt-sheet bdt-sheet--compact">
      <dt>Titre</dt><dd><b>Astérix en Lusitanie</b></dd>
      <dt>Identifiant</dt><dd><span class="bdt-id">${id}</span></dd>
      <dt>Scénario</dt>
      <dd><a href="https://www.bedetheque.com/auteur-11028-BD-Fabcaro.html" title="Voir la fiche de Fabcaro">Fabcaro</a></dd>
      <dt>Dépôt légal</dt>
      <dd>10/2025 · parution 23/10/2025</dd>
      <dt>Estimation</dt><dd>de 10 à 15 euros</dd>
      <dt>Éditeur</dt>
      <dd>Hachette</dd>
      <dt>Format</dt><dd>Format normal</dd>
      <dt>EAN/ISBN</dt><dd>${ean}</dd>
      <dt>Planches</dt><dd>48</dd>
      <dt>Poids</dt><dd>359 g</dd>
    </dl>`;
  return `<html><head>
    <meta property="og:title" content="Astérix -41- Astérix en Lusitanie" />
    </head><body>
    <input type="hidden" id="IdAlbum" value="${options.id}" />
    <input type="hidden" id="EANs" value="${options.hiddenEan}">
    <input type="hidden" id="prix_bdfugue" value="">
    <input type="hidden" id="EAN" value="${options.hiddenEan}">
    <h1><a href="https://www.bedetheque.com/serie-59-BD-Asterix.html" title="Astérix">Astérix</a></h1>
    <h2 class="bdt-ah-sub">41<span class="bdt-numa"></span>. Astérix en Lusitanie</h2>
    <div class="bdt-ah-by">
      Une BD de
      <a href="https://www.bedetheque.com/auteur-11028-BD-Fabcaro.html" title="Voir la fiche de Fabcaro"><span itemprop="author">Fabcaro</span></a>
      et
      <a href="https://www.bedetheque.com/auteur-436-BD-Conrad-Didier.html" title="Voir la fiche de Didier Conrad"><span itemprop="illustrator">Didier Conrad</span></a>
      · <span itemprop="publisher">Hachette</span>
      · 2025
    </div>
    <div class="bdt-ah-auteurs liste-auteurs">
      <span>
        <a href="https://www.bedetheque.com/auteur-11028-BD-Fabcaro.html" title="Voir la fiche de Fabcaro">Fabcaro</a>
        <small>(Scénario)</small>
      </span>
      <span>
        <a href="https://www.bedetheque.com/auteur-436-BD-Conrad-Didier.html" title="Voir la fiche de Conrad, Didier">Conrad, Didier</a>
        <small>(Dessin)</small>
      </span>
    </div>
    <ul class="bdt-ah-pastilles">
      <li title="Dépôt légal"><b>10/2025</b>
        <meta itemprop="datePublished" content="2025-10-23">
        (23 octobre 2025)
      </li>
      <li><b itemprop="numberOfPages">48</b> pages</li>
    </ul>
    <div class="bdt-ads-list">
      <div class="bdt-classified" id="Vente_1243810">
        <span class="tdv">41<span class="bdt-numa"></span>. Astérix en Lusitanie</span>
        <span class="tdv"><a href="https://www.bedetheque.com/ventes/search?RechVendeur=Didierbd" title="Voir toutes les ventes de ce vendeur">Didierbd</a></span>
        <span class="tdv"><span class="bdt-etat-pastille bdt-etat-pastille--1" title="Très bon état">Très bon</span></span>
        <span class="tdv bdt-classified-price">12,00 €</span>
      </div>
    </div>
    ${sheet(options.id, options.sheetEan)}
    ${options.siblingEan ? sheet("530375", options.siblingEan) : ""}
  </body></html>`;
}

describe("parseBedethequeAlbumPage — gabarit du 2026-12-19", () => {
  const url =
    "https://www.bedetheque.com/BD-Asterix-Tome-41-Asterix-en-Lusitanie-527581.html";

  it("lit éditeur, année, dépôt légal, auteurs, fiche et annonces", () => {
    const album = parseBedethequeAlbumPage(
      currentAlbumHtml({
        id: "527581",
        sheetEan: "978-2-01-725370-9",
        hiddenEan: "9782017253723",
        siblingEan: "978-2-01-725372-3",
      }),
      url,
    );
    expect(album).toMatchObject({
      title: "Astérix n°41",
      publisher: "Hachette",
      releaseYear: 2025,
      legalDeposit: "10/2025",
      credits: [
        { role: "Scénario", names: ["Fabcaro"] },
        { role: "Dessin", names: ["Conrad, Didier"] },
      ],
      authors: ["Fabcaro", "Conrad, Didier"],
      pageCount: 48,
      format: "Format normal",
      weight: "359 g",
      priceEstimate: "de 10 à 15 euros",
      saleListings: [
        {
          listingId: "1243810",
          seller: "Didierbd",
          condition: "Très bon",
          priceCents: 1200,
        },
      ],
      // L'EAN caché du widget d'achat est celui de l'édition voisine.
      barcode: "9782017253709",
    });
  });

  it("ne prend pas l'EAN d'une autre édition quand la fiche de l'album n'en a pas", () => {
    const album = parseBedethequeAlbumPage(
      currentAlbumHtml({
        id: "92",
        sheetEan: "",
        hiddenEan: "9782012101531",
      }),
      url,
    );
    expect(album?.barcode).toBeUndefined();
  });

  it("convertit l'ISBN-10 de la fiche en EAN-13", () => {
    const album = parseBedethequeAlbumPage(
      currentAlbumHtml({
        id: "2160",
        sheetEan: "2-86497-143-7",
        hiddenEan: "9782864971450",
      }),
      url,
    );
    expect(album?.barcode).toBe("9782864971436");
  });
});

describe("parseBedethequeAlbumPage — one-shot et collectif (2026-12-19)", () => {
  it("garde « <Collectif> » et ne prend pas le h2 « Connexion » d'un one-shot", () => {
    const html = `<html><head>
      <meta property="og:title" content="Corps sacrés" />
      </head><body>
      <input type="hidden" id="IdAlbum" value="550321" />
      <div class="bdt-modal-head"><h2><i class="fa-solid fa-right-to-bracket"></i> Connexion</h2></div>
      <h1><a href="https://www.bedetheque.com/serie-100345-BD-Corps-sacres.html" title="Corps sacrés">Corps sacrés</a></h1>
      <div class="bdt-ah-auteurs liste-auteurs">
        <span><a href="https://www.bedetheque.com/auteur-734-BD-Collectif.html" title="Voir la fiche de &lt;Collectif&gt;">&lt;Collectif&gt;</a> <small>(Scénario)</small></span>
      </div>
      <h2>Poster un avis sur cet album</h2>
      <dl class="bdt-sheet"><dt>Identifiant</dt><dd>550321</dd><dt>Éditeur</dt><dd>Delcourt</dd></dl>
    </body></html>`;
    const album = parseBedethequeAlbumPage(
      html,
      "https://www.bedetheque.com/BD-Corps-sacres-550321.html",
    );
    expect(album?.title).toBe("Corps sacrés");
    expect(album?.credits).toEqual([
      { role: "Scénario", names: ["<Collectif>"] },
    ]);
  });
});
