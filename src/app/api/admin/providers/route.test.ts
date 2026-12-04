import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  authReturn: { user: { role: "admin" } } as unknown,
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(async () => h.authReturn),
}));

import { GET } from "./route";

const TMDB_API_KEY = "TMDB_API_KEY";
const OMDB_API_KEY = "OMDB_API_KEY";
const GOOGLE_BOOKS_API_KEY = "GOOGLE_BOOKS_API_KEY";
const BGG_API_TOKEN = "BGG_API_TOKEN";

describe("GET /api/admin/providers", () => {
  beforeEach(() => {
    h.authReturn = { user: { role: "admin" } } as unknown;
    delete process.env[TMDB_API_KEY];
    delete process.env[OMDB_API_KEY];
    delete process.env[BGG_API_TOKEN];
  });

  it("renvoie directement la réponse d'auth quand non-admin", async () => {
    h.authReturn = NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 },
    );

    const response = await GET();

    expect(response.status).toBe(401);
  });

  it("signale les sources qui font lier un compte depuis l'admin", async () => {
    const { PROVIDER_MODULES } = await import("@/core/catalog/registry");
    const response = await GET();
    const payload = await response.json();
    const flagged = payload.providers
      .filter((entry: { accountLink: boolean }) => entry.accountLink)
      .map((entry: { id: string }) => entry.id)
      .sort();
    const expected = PROVIDER_MODULES.filter((mdl) => mdl.accountLink)
      .map((mdl) => mdl.info.id)
      .sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(flagged).toEqual(expected);
  });

  it("reconnaît DVDfr comme source ageRating sans clé API", async () => {
    const response = await GET();
    const payload = await response.json();
    const movies = payload.coverage.find(
      (entry: { type: string }) => entry.type === "movies",
    );
    const ageRating = movies.capabilities.find(
      (entry: { capability: string }) => entry.capability === "ageRating",
    );

    expect(ageRating.providers).toEqual(
      expect.arrayContaining(["tmdb", "omdb", "dvdfr"]),
    );
    expect(ageRating.providers).toHaveLength(3);
    expect(ageRating.configuredCount).toBe(1);
    expect(ageRating.risk).toBe("ok");
  });

  it("reconnaît deux sources ageRating lorsque TMDB et DVDfr sont actifs", async () => {
    process.env[TMDB_API_KEY] = "fake-key";

    const response = await GET();
    const payload = await response.json();
    const movies = payload.coverage.find(
      (entry: { type: string }) => entry.type === "movies",
    );
    const ageRating = movies.capabilities.find(
      (entry: { capability: string }) => entry.capability === "ageRating",
    );

    expect(ageRating.providers).toEqual(
      expect.arrayContaining(["tmdb", "omdb", "dvdfr"]),
    );
    expect(ageRating.providers).toHaveLength(3);
    expect(ageRating.configuredCount).toBe(2);
    expect(ageRating.risk).toBe("ok");
  });

  it("marque n/a les capacités sans provider déclaré", async () => {
    const response = await GET();
    const payload = await response.json();
    const movies = payload.coverage.find(
      (entry: { type: string }) => entry.type === "movies",
    );
    // screenshots is covered by SensCritique; pick a movies capability still
    // without any declared provider.
    const players = movies.capabilities.find(
      (entry: { capability: string }) => entry.capability === "players",
    );

    expect(players.providers).toHaveLength(0);
    expect(players.risk).toBe("n/a");
  });

  it("couvre duration pour les jeux via HLTB, IGDB et RAWG", async () => {
    process.env.IGDB_CLIENT_ID = "fake-id";
    process.env.IGDB_CLIENT_SECRET = "fake-secret";
    process.env.RAWG_API_KEY = "fake-key";

    const response = await GET();
    const payload = await response.json();
    const games = payload.coverage.find(
      (entry: { type: string }) => entry.type === "games",
    );
    const duration = games.capabilities.find(
      (entry: { capability: string }) => entry.capability === "duration",
    );

    expect(duration.providers).toEqual(
      expect.arrayContaining(["howlongtobeat", "igdb", "rawg"]),
    );
    expect(duration.providers).toHaveLength(3);
    expect(duration.configuredCount).toBe(3);
    expect(duration.risk).toBe("ok");
  });

  it("couvre pageCount livres via OpenLibrary, Google Books et retailers FR", async () => {
    process.env[GOOGLE_BOOKS_API_KEY] = "fake-key";

    const response = await GET();
    const payload = await response.json();
    const books = payload.coverage.find(
      (entry: { type: string }) => entry.type === "books",
    );
    const pageCount = books.capabilities.find(
      (entry: { capability: string }) => entry.capability === "pageCount",
    );

    expect(pageCount.providers).toEqual(
      expect.arrayContaining([
        "openlibrary",
        "googlebooks",
        "decitre",
        "bdfugue",
        "bubble",
        "babelio",
        "booknode",
        "canalbd",
        "furet",
        "gibert",
        "izneo",
        "nautiljon",
      ]),
    );
    expect(pageCount.configuredCount).toBe(12);
    expect(pageCount.risk).toBe("ok");
  });

  it("couvre rating livres via OpenLibrary, Google Books et Booknode", async () => {
    process.env[GOOGLE_BOOKS_API_KEY] = "fake-key";

    const response = await GET();
    const payload = await response.json();
    const books = payload.coverage.find(
      (entry: { type: string }) => entry.type === "books",
    );
    const rating = books.capabilities.find(
      (entry: { capability: string }) => entry.capability === "rating",
    );

    expect(rating.providers).toEqual(
      expect.arrayContaining([
        "openlibrary",
        "googlebooks",
        "booknode",
        "bedetheque",
      ]),
    );
    expect(rating.configuredCount).toBeGreaterThanOrEqual(3);
    expect(rating.risk).toBe("ok");
  });

  it("couvre tracksCount pour la musique via Deezer et MusicBrainz", async () => {
    const response = await GET();
    const payload = await response.json();
    const musics = payload.coverage.find(
      (entry: { type: string }) => entry.type === "musics",
    );
    const tracksCount = musics.capabilities.find(
      (entry: { capability: string }) => entry.capability === "tracksCount",
    );

    expect(tracksCount.providers).toEqual(
      expect.arrayContaining(["deezer", "musicbrainz"]),
    );
    expect(tracksCount.configuredCount).toBe(2);
    expect(tracksCount.risk).toBe("ok");
  });

  it("couvre identify et cover pour les jeux de société via plusieurs scrapers", async () => {
    const response = await GET();
    const payload = await response.json();
    const boardgames = payload.coverage.find(
      (entry: { type: string }) => entry.type === "boardgames",
    );
    const identify = boardgames.capabilities.find(
      (entry: { capability: string }) => entry.capability === "identify",
    );
    const cover = boardgames.capabilities.find(
      (entry: { capability: string }) => entry.capability === "cover",
    );
    const price = boardgames.capabilities.find(
      (entry: { capability: string }) => entry.capability === "price",
    );

    expect(identify.providers).toEqual(
      expect.arrayContaining([
        "boardgamegeek",
        "scandex",
        "chasseauxlivres",
        "achatmoinscher",
        "ebay",
        "ledenicheur",
      ]),
    );
    expect(identify.configuredCount).toBeGreaterThanOrEqual(4);
    expect(identify.risk).toBe("ok");

    expect(cover.providers).toEqual(
      expect.arrayContaining([
        "boardgamegeek",
        "chasseauxlivres",
        "achatmoinscher",
        "ebay",
        "ledenicheur",
      ]),
    );
    expect(cover.configuredCount).toBeGreaterThanOrEqual(4);
    expect(cover.risk).toBe("ok");

    expect(price.providers).toEqual(
      expect.arrayContaining([
        "chasseauxlivres",
        "achatmoinscher",
        "ebay",
        "ledenicheur",
        "philibert",
        "monsieurde",
        "ludifolie",
        "bcdjeux",
        "lepassetemps",
      ]),
    );
    expect(price.configuredCount).toBeGreaterThanOrEqual(9);
    expect(price.risk).toBe("ok");
  });

  it("n'alerte pas en single-source quand BGG manque mais Philibert est actif", async () => {
    const response = await GET();
    const payload = await response.json();
    const boardgames = payload.coverage.find(
      (entry: { type: string }) => entry.type === "boardgames",
    );
    const rating = boardgames.capabilities.find(
      (entry: { capability: string }) => entry.capability === "rating",
    );

    expect(rating.providers).toEqual(
      expect.arrayContaining(["boardgamegeek", "philibert"]),
    );
    expect(rating.configuredCount).toBeGreaterThanOrEqual(1);
    expect(rating.risk).toBe("ok");
  });

  it("n'alerte pas en single-source quand BGG manque mais Wikidata est actif", async () => {
    const response = await GET();
    const payload = await response.json();
    const boardgames = payload.coverage.find(
      (entry: { type: string }) => entry.type === "boardgames",
    );
    const releaseDate = boardgames.capabilities.find(
      (entry: { capability: string }) => entry.capability === "releaseDate",
    );

    expect(releaseDate.providers).toEqual(
      expect.arrayContaining(["boardgamegeek", "wikidata"]),
    );
    expect(releaseDate.configuredCount).toBeGreaterThanOrEqual(2);
    expect(releaseDate.risk).toBe("ok");
  });

  it("couvre people jeux de société via Philibert et Wikidata sans BGG", async () => {
    const response = await GET();
    const payload = await response.json();
    const boardgames = payload.coverage.find(
      (entry: { type: string }) => entry.type === "boardgames",
    );
    const people = boardgames.capabilities.find(
      (entry: { capability: string }) => entry.capability === "people",
    );

    expect(people.providers).toEqual(
      expect.arrayContaining(["boardgamegeek", "philibert", "wikidata"]),
    );
    expect(people.configuredCount).toBeGreaterThanOrEqual(2);
    expect(people.risk).toBe("ok");
  });

  it("couvre description jeux de société avec plusieurs sources metadata", async () => {
    process.env[BGG_API_TOKEN] = "fake-token";

    const response = await GET();
    const payload = await response.json();
    const boardgames = payload.coverage.find(
      (entry: { type: string }) => entry.type === "boardgames",
    );
    const description = boardgames.capabilities.find(
      (entry: { capability: string }) => entry.capability === "description",
    );

    expect(description.providers).toEqual(
      expect.arrayContaining(["boardgamegeek", "wikidata", "philibert"]),
    );
    expect(description.configuredCount).toBeGreaterThanOrEqual(3);
    expect(description.risk).toBe("ok");
  });
});
