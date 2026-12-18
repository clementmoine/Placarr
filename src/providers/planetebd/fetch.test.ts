import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const readPlanetebdSearchEvidence = vi.fn();
const promotePlanetebdSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readPlanetebdSearchEvidence(url),
    promote: (url, hits) => promotePlanetebdSearchEvidence(url, hits),
  }),
);

vi.mock("@/lib/http/flareSolverr", () => ({
  flareSolverrRequestGet: vi.fn().mockResolvedValue(null),
}));

import {
  parsePlanetebdAlbumPage,
  parsePlanetebdSearchHits,
  planetebdSearchUrl,
  searchPlanetebdHits,
} from "./fetch";
import { mapPlanetebdMetadata } from "./index";

const mockedGet = vi.mocked(axios.get);

function searchHtml() {
  return `
<article class="featured article">
  <a href="/bd/albert-rene/asterix/asterix-en-lusitanie/58791.html#image"
     title=" Astérix T41 : Astérix en Lusitanie (0), bd chez Albert René de Fabcaro, Conrad">
    <img src="https://static.planetebd.com/dynamicImages/album/cover/normal/58/79/album-cover-normal-58791.jpg" />
  </a>
  <div class="rating">
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
  </div>
</article>`;
}

function albumHtml() {
  return `<!DOCTYPE html><html><head>
  <title>Astérix T41 : Astérix en Lusitanie (0), bd chez Albert René de Fabcaro, Conrad</title>
  <meta property="og:title" content="Astérix T41 chez Albert René" />
  <meta property="og:image" content="https://static.planetebd.com/dynamicImages/album/cover/normal/58/79/album-cover-normal-58791.jpg" />
  <meta property="og:description" content="Astérix et Obélix en Lusitanie." />
  <meta property="og:isbn" content="9782017253709" />
</head><body>
  <a href="/bd/series/asterix/1132.html">Astérix</a>
  <div class="album-details">
    <meta itemprop="datePublished" content="2025-10-23" />
    <span itemprop="editor">Albert René</span>
    <a itemprop="genre" href="/recherche/genre/humour.html">Humour</a>
    <meta itemprop="name" content="Astérix en Lusitanie Astérix T41" />
    <h1>Astérix T41</h1>
    <h2 class="album-title">Astérix en Lusitanie</h2>
    <h2 itemprop="description">Astérix et Obélix tentent de démêler un kompromat.</h2>
    <div class="mark-information"><h2>CHEF D'ŒUVRE</h2></div>
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
    <img src="/styles/originalversion/frontend/img/ico_star_y.png" />
  </div>
</body></html>`;
}

describe("planetebd", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    readPlanetebdSearchEvidence.mockReset();
    promotePlanetebdSearchEvidence.mockReset();
    readPlanetebdSearchEvidence.mockResolvedValue(null);
    promotePlanetebdSearchEvidence.mockResolvedValue(undefined);
  });

  it("construit l'URL mot-clef", () => {
    expect(planetebdSearchUrl("Astérix")).toContain("mot-clef=Ast%C3%A9rix");
  });

  it("parse les résultats de recherche", () => {
    const hits = parsePlanetebdSearchHits(searchHtml());
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      id: "58791",
      title: "Astérix T41 : Astérix en Lusitanie",
      ratingStars: 4,
    });
  });

  it("parse la fiche album", () => {
    const album = parsePlanetebdAlbumPage(
      albumHtml(),
      "https://www.planetebd.com/bd/albert-rene/asterix/asterix-en-lusitanie/58791.html",
    );
    expect(album).toMatchObject({
      id: "58791",
      title: "Astérix T41 : Astérix en Lusitanie",
      publisher: "Albert René",
      seriesName: "Astérix",
      barcode: "9782017253709",
      releaseDate: "2025-10-23",
      ratingLabel: "CHEF D'ŒUVRE",
    });
    expect(album?.genres).toContain("Humour");
    expect(album?.authors).toEqual(
      expect.arrayContaining(["Fabcaro", "Conrad"]),
    );
  });

  it("mappe rating / série / ISBN", () => {
    const metadata = mapPlanetebdMetadata(
      parsePlanetebdAlbumPage(
        albumHtml(),
        "https://www.planetebd.com/bd/albert-rene/asterix/asterix-en-lusitanie/58791.html",
      ),
    );
    expect(metadata?.externalIds).toEqual({ planetebd: "58791" });
    expect(metadata?.facts?.find((f) => f.kind === "rating")?.value).toContain(
      "CHEF D'ŒUVRE",
    );
    expect(metadata?.barcode).toBe("9782017253709");
  });

  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    const hits = [
      {
        id: "58791",
        title: "Astérix T41 : Astérix en Lusitanie",
        url: "https://www.planetebd.com/bd/albert-rene/asterix/asterix-en-lusitanie/58791.html",
        ratingStars: 4,
      },
    ];
    readPlanetebdSearchEvidence.mockResolvedValueOnce(hits);

    await expect(searchPlanetebdHits("Astérix")).resolves.toEqual(hits);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promotePlanetebdSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: searchHtml(),
    } as never);

    const hits = await searchPlanetebdHits("Astérix");
    expect(hits).toHaveLength(1);
    expect(promotePlanetebdSearchEvidence).toHaveBeenCalledWith(
      expect.stringContaining("mot-clef="),
      expect.arrayContaining([expect.objectContaining({ id: "58791" })]),
    );
  });
});

// Mise en page relevée le 2026-12-18 (site refondu en Nuxt) : extraits réels.
function currentSearchHtml() {
  return `<section class="search_result">
<article class="article featured" data-v-fc0cf9c9><div class="image"><a href="/bd/albert-rene/asterix/asterix-t41/58791.html" title="Astérix T41"><img src="https://static.planetebd.com/dynamicImages/album/cover/normal/58/79/album-cover-normal-58791.jpg" alt="Astérix T41"></a></div><div class="text yellow"><div class="cat">Bande dessinée</div><div class="rating-wrap"><span class="rating"><span class="stars" aria-label="Note : 3 sur 4"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span> <span class="mark-information" aria-hidden="true"><span class="mark-row"><span class="mark-label">CHEF D&#39;ŒUVRE</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">TRÈS BON</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BON</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BOF. MOYEN</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BIDE</span><span class="mark-stars"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span></span></span></div><h2><a href="/bd/albert-rene/asterix/asterix-t41/58791.html" title="Astérix T41">Astérix T41</a></h2><h4>Albert René</h4></div></article>
<article class="article"><div class="image"><a href="/manga/kana/naruto-konoha-shinden/naruto-konoha-shinden-t2/58563.html" title="Naruto Konoha Shinden  T2"><img src="https://static.planetebd.com/dynamicImages/album/cover/normal/58/56/album-cover-normal-58563.jpg"></a></div><div class="text red"><div class="rating-wrap"><span class="rating"><span class="stars" aria-label="Note : 1 sur 4"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span> <span class="mark-information" aria-hidden="true"><span class="mark-row"><span class="mark-label">CHEF D&#39;ŒUVRE</span><span class="mark-stars"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">TRÈS BON</span><span class="mark-stars"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BON</span><span class="mark-stars"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BOF. MOYEN</span><span class="mark-stars"><img src="/images/ui/ico_star_r.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BIDE</span><span class="mark-stars"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span></span></span></div><h2><a href="/manga/kana/naruto-konoha-shinden/naruto-konoha-shinden-t2/58563.html">Naruto Konoha Shinden  T2</a></h2></div></article>
</section>`;
}

function currentAlbumHtml() {
  return `<!DOCTYPE html><html><head>
<title>Astérix T41: Astérix en Lusitanie - PlaneteBD | PlaneteBD</title>
<meta property="og:image" content="https://static.planetebd.com/dynamicImages/album/cover/normal/58/79/album-cover-normal-58791.jpg">
<meta property="og:title" content="Astérix T41: Astérix en Lusitanie - PlaneteBD">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Book","name":"Astérix en Lusitanie Astérix T41","isbn":"9782017253709","author":[{"@type":"Person","name":"Fabrice Caro"},{"@type":"Person","name":"Didier Conrad"}],"publisher":{"@type":"Organization","name":"Albert René"},"datePublished":"2025-10-23","review":{"@type":"Review","reviewRating":{"@type":"Rating","ratingValue":3,"bestRating":4}}}</script>
</head><body>
<ul class="breadcrumb"><li><a href="/recherche/editeur/albert-rene-49">Albert René</a></li><li><a href="/bd/series/asterix/1132.html" class="">Astérix</a></li></ul>
<div class="album-details"><div class="meta"><span class="label">parution</span> 23 octobre 2025 <span class="label">Mots clés </span><a href="/recherche/genre/humour-2">Humour</a>, <a href="/recherche/genre/historique-3">Historique</a></div>
<h1>Astérix T41</h1><h2 class="album-title">Astérix en Lusitanie</h2><h3 class="album-summary">Astérix et Obélix tentent de démêler un kompromat.</h3>
<div class="left-side"><div class="rate"><ul><li><span class="label">Notre note</span><span class="rating"><span class="stars" aria-label="Note : 3 sur 4"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span> <span class="mark-information" aria-hidden="true"><span class="mark-row"><span class="mark-label">CHEF D&#39;ŒUVRE</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">TRÈS BON</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BON</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BOF. MOYEN</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BIDE</span><span class="mark-stars"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span></span></span></li></ul><ul><li><span class="label">Scénario</span><span class="rating"><span class="stars" aria-label="Note : 3 sur 4"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span> <span class="mark-information" aria-hidden="true"><span class="mark-row"><span class="mark-label">CHEF D&#39;ŒUVRE</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">TRÈS BON</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BON</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BOF. MOYEN</span><span class="mark-stars"><img src="/images/ui/ico_star_y.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span><span class="mark-row"><span class="mark-label">BIDE</span><span class="mark-stars"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"><img src="/images/ui/ico_star_g.png" alt="Star" width="13" height="13"></span></span></span></span></li></ul></div></div>
<div class="meta bottom"><span class="entitled">ISBN</span> <span>9782017253709</span></div></div>
<div class="acheter">Acheter cet album 16,00 €</div>
<aside class="sidebar"><div class="widget"><h3>scénariste</h3><div class="author"><h2><a href="/auteur/fabcaro/7339.html">Fabcaro</a></h2></div></div><div class="widget"><h3>dessinateur</h3><div class="author"><h2><a href="/auteur/didier-conrad/820.html">Didier Conrad</a></h2></div></div></aside>
</body></html>`;
}

describe("planetebd, mise en page actuelle", () => {
  it("lit la recherche, BD comme manga, sans compter la légende des notes", () => {
    const hits = parsePlanetebdSearchHits(currentSearchHtml());
    expect(hits).toEqual([
      expect.objectContaining({
        id: "58791",
        title: "Astérix T41",
        url: "https://www.planetebd.com/bd/albert-rene/asterix/asterix-t41/58791.html",
        ratingStars: 3,
      }),
      expect.objectContaining({
        id: "58563",
        title: "Naruto Konoha Shinden T2",
        ratingStars: 1,
      }),
    ]);
  });

  it("lit la fiche : JSON-LD, auteurs affichés, genres et note sur 4", () => {
    const album = parsePlanetebdAlbumPage(
      currentAlbumHtml(),
      "https://www.planetebd.com/bd/albert-rene/asterix/asterix-t41/58791.html",
    );
    expect(album).toMatchObject({
      id: "58791",
      title: "Astérix T41 : Astérix en Lusitanie",
      authors: ["Fabcaro", "Didier Conrad"],
      publisher: "Albert René",
      seriesName: "Astérix",
      barcode: "9782017253709",
      releaseDate: "2025-10-23",
      genres: ["Humour", "Historique"],
      description: "Astérix et Obélix tentent de démêler un kompromat.",
      ratingStars: 3,
      ratingBest: 4,
      ratingLabel: "TRÈS BON",
    });
    expect(
      mapPlanetebdMetadata(album)?.facts?.find((f) => f.kind === "rating")
        ?.value,
    ).toBe("TRÈS BON (3/4)");
  });
});
