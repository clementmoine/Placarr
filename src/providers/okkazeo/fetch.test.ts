import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

const readOkkazeoSearchEvidence = vi.fn();
const promoteOkkazeoSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readOkkazeoSearchEvidence(url),
    promote: (url, hits) => promoteOkkazeoSearchEvidence(url, hits),
  }),
);

import axios from "axios";

import {
  parseOkkazeoCategoriesFromDescription,
  parseOkkazeoGameHtml,
  parseOkkazeoJsonLd,
  parseOkkazeoListingTitles,
  parseOkkazeoSearchHit,
  parseOkkazeoSearchHits,
  searchOkkazeoHits,
} from "./fetch";

const mockedGet = vi.mocked(axios.get);

beforeEach(() => {
  mockedGet.mockReset();
  readOkkazeoSearchEvidence.mockReset();
  promoteOkkazeoSearchEvidence.mockReset();
  readOkkazeoSearchEvidence.mockResolvedValue(null);
  promoteOkkazeoSearchEvidence.mockResolvedValue(undefined);
});

const GAME_HTML = `
<html><head>
<meta property="og:title" content="Mille Sabords - Jeu de société"/>
<meta property="og:description" content="Mille Sabords - 4 annonces à partir de 5€ - 2 à 5 joueurs - 2013 - Jeu de dés,Pirates"/>
<meta property="og:image" content="https://www.okkazeo.com/images/jeux/10267_1.jpg"/>
<script type="application/ld+json">
{
  "@context": "https://schema.org/",
  "@type": "Product",
  "name": "Mille Sabords",
  "description": "Le trésor se gagne aux dés. À l'aide des cartes Pirate, défiez la chance.",
  "image": "https://www.okkazeo.com/images/jeux/10267_1.jpg",
  "gtin13": "3421272109517",
  "weight": { "@type": "QuantitativeValue", "value": "212", "unitCode": "g" },
  "offers": { "@type": "AggregateOffer", "offerCount": 4, "lowPrice": 5, "highPrice": 10, "priceCurrency": "EUR" }
}
</script>
</head><body>
<div><i class="fas fa-fw fa-users" title="Nombre de joueurs"></i> 2 à 5 joueurs </div>
<div><i class="fas fa-fw fa-birthday-cake" title="Age conseillé"></i> 8+ </div>
<div><i class="fas fa-fw fa-clock" title="Durée d'une partie"></i> 30 mn </div>
</body></html>`;

const URL = "https://www.okkazeo.com/jeux/10267/mille-sabords";

describe("parseOkkazeoJsonLd", () => {
  it("extracts the clean canonical product data", () => {
    const data = parseOkkazeoJsonLd(GAME_HTML);
    expect(data.name).toBe("Mille Sabords");
    expect(data.gtin13).toBe("3421272109517");
    expect(data.image).toBe("https://www.okkazeo.com/images/jeux/10267_1.jpg");
    expect(data.description).toContain("Le trésor se gagne aux dés");
    expect(data.priceCents).toBe(500); // lowPrice 5€ → 500 cents
  });

  it("returns empty for HTML without a Product block", () => {
    expect(parseOkkazeoJsonLd("<html><body>nope</body></html>")).toEqual({});
  });
});

describe("parseOkkazeoGameHtml", () => {
  it("prefers the JSON-LD clean name over the noisy og:title", () => {
    const game = parseOkkazeoGameHtml(GAME_HTML, URL);
    // og:title is "Mille Sabords - Jeu de société"; JSON-LD name is clean.
    expect(game.title).toBe("Mille Sabords");
    expect(game.barcode).toBe("3421272109517");
    expect(game.imageUrl).toBe(
      "https://www.okkazeo.com/images/jeux/10267_1.jpg",
    );
  });

  it("extracts the labelled facts", () => {
    const game = parseOkkazeoGameHtml(GAME_HTML, URL);
    expect(game.players).toBe("2 à 5 joueurs");
    expect(game.playtime).toBe("30 mn");
    expect(game.ageRating).toBe("8+");
    expect(game.year).toBe("2013");
    expect(game.categories).toEqual(["Jeu de dés", "Pirates"]);
    expect(game.priceCents).toBe(500);
  });

  it("falls back to a cleaned og:title when JSON-LD has no name", () => {
    const noJsonLd = GAME_HTML.replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      "",
    );
    const game = parseOkkazeoGameHtml(noJsonLd, URL);
    expect(game.title).toBe("Mille Sabords"); // " - Jeu de société" stripped
  });

  it("keeps categories intact when og:description contains an apostrophe", () => {
    const html = `<html><head>
<meta property="og:description" content="Black stories - Autour du monde - 2 à 4 joueurs - 2018 - Jeux d'ambiance,Grand public"/>
</head></html>`;
    const game = parseOkkazeoGameHtml(html, URL);
    expect(game.categories).toEqual(["Jeux d'ambiance", "Grand public"]);
  });
});

describe("parseOkkazeoCategoriesFromDescription", () => {
  it("extracts categories after the release year", () => {
    expect(
      parseOkkazeoCategoriesFromDescription(
        "Black stories - Autour du monde - 2 à 4 joueurs - 2018 - Jeux d'ambiance,Grand public",
      ),
    ).toEqual(["Jeux d'ambiance", "Grand public"]);
  });
});

describe("parseOkkazeoSearchHit", () => {
  it("resolves the EAN search to the canonical game page", () => {
    const searchHtml = `
      <div class="results">
        <a href="/jeux/10267/mille-sabords">Mille Sabords</a>
      </div>`;
    const hit = parseOkkazeoSearchHit(searchHtml);
    expect(hit?.url).toBe("https://www.okkazeo.com/jeux/10267/mille-sabords");
    expect(hit?.gameId).toBe("10267");
  });

  it("returns null when no game link is present", () => {
    expect(parseOkkazeoSearchHit("<div>aucun résultat</div>")).toBeNull();
  });
});

describe("parseOkkazeoSearchHits", () => {
  it("deduplicates multiple links to the same game", () => {
    const searchHtml = `
      <a href="/jeux/10267/mille-sabords">A</a>
      <a href="/jeux/10267/mille-sabords">B</a>
      <a href="/jeux/40446/escape-room-2-joueurs-horreur">C</a>`;
    expect(parseOkkazeoSearchHits(searchHtml)).toEqual([
      {
        url: "https://www.okkazeo.com/jeux/10267/mille-sabords",
        gameId: "10267",
      },
      {
        url: "https://www.okkazeo.com/jeux/40446/escape-room-2-joueurs-horreur",
        gameId: "40446",
      },
    ]);
  });
});

describe("searchOkkazeoHits", () => {
  const SEARCH_HTML = `
    <a href="/jeux/10267/mille-sabords">Mille Sabords</a>`;

  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    readOkkazeoSearchEvidence.mockResolvedValueOnce([
      {
        url: "https://www.okkazeo.com/jeux/10267/mille-sabords",
        gameId: "10267",
      },
    ]);

    await expect(searchOkkazeoHits("", "3421272109517")).resolves.toEqual([
      {
        url: "https://www.okkazeo.com/jeux/10267/mille-sabords",
        gameId: "10267",
      },
    ]);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promoteOkkazeoSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: SEARCH_HTML,
    } as never);

    await expect(searchOkkazeoHits("Mille Sabords")).resolves.toEqual([
      {
        url: "https://www.okkazeo.com/jeux/10267/mille-sabords",
        gameId: "10267",
      },
    ]);
    expect(promoteOkkazeoSearchEvidence).toHaveBeenCalledWith(
      expect.stringContaining("titre_jeu=Mille"),
      [
        {
          url: "https://www.okkazeo.com/jeux/10267/mille-sabords",
          gameId: "10267",
        },
      ],
    );
  });
});

describe("parseOkkazeoListingTitles", () => {
  it("extracts marketplace listing titles from the offers block", () => {
    const html = `
      [titre] => Escape Room Le Jeu - 2 Joueurs - Petite Fille + Maison du Lac
      [prix] => 14.9`;
    expect(parseOkkazeoListingTitles(html)).toEqual([
      "Escape Room Le Jeu - 2 Joueurs - Petite Fille + Maison du Lac",
    ]);
  });
});
