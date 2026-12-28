import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fetch")>()),
  searchNesCartDb: vi.fn(),
  fetchNesCartDbTopPhoto: vi.fn(),
}));

import {
  fetchNesCartDbTopPhoto,
  nesCartDbSearchUrl,
  parseNesCartDbTopPhoto,
  parseNesCartDbSearch,
  searchNesCartDb,
} from "./fetch";
import { nescartdbModule } from "./index";
import { fetchFromNesCartDb, pickNesCartDbEditions } from "./resolver";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const rows = parseNesCartDbSearch(fixture("search-batman.html"));

describe("NesCartDB", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(searchNesCartDb).mockResolvedValue(rows);
    vi.mocked(fetchNesCartDbTopPhoto).mockResolvedValue(
      parseNesCartDbTopPhoto(fixture("profile-165.html")),
    );
  });

  it("lit chaque édition de la recherche, sans le bandeau des derniers ajouts", () => {
    expect(rows).toHaveLength(13);
    expect(rows[0]).toEqual({
      profileId: "165",
      title: "Batman",
      region: "USA",
      publisher: "Sunsoft",
      catalogId: "NES-B4-USA",
    });
    expect(nesCartDbSearchUrl("Fester's Quest")).toBe(
      "https://nescartdb.com/search/basic?keywords=Fester%27s+Quest&kwtype=game",
    );
  });

  it("lit la photo du dessus d'une fiche, en grande taille", () => {
    expect(parseNesCartDbTopPhoto(fixture("profile-165.html"))).toBe(
      "/images/700/913358c17edd863285c31634da4e58e9.jpg",
    );
    expect(parseNesCartDbTopPhoto("<p>rien</p>")).toBeNull();
  });

  it("garde le même titre, une édition par région, jamais la Famicom", () => {
    const picked = pickNesCartDbEditions(rows, "Batman");
    expect(picked.map((row) => row.region)).toEqual([
      "Europe",
      "USA",
      "Germany",
      "Spain",
    ]);
    expect(picked.every((row) => row.title === "Batman")).toBe(true);
    expect(pickNesCartDbEditions(rows, "Batman Begins")).toEqual([]);
    const legend = { ...rows[0], title: "Legend of Zelda, The" };
    expect(pickNesCartDbEditions([legend], "The Legend of Zelda")).toEqual([
      legend,
    ]);
  });

  it("donne la tranche de chaque édition, avec sa fiche", async () => {
    const result = await fetchFromNesCartDb(["Batman"], "Nintendo NES");
    expect(result?.attachments?.map(({ role }) => role)).toEqual([
      "cart-end-eu",
      "cart-end-us",
      "cart-end-de",
      "cart-end-sp",
    ]);
    expect(result?.attachments?.[1]).toEqual({
      type: "image",
      url: "https://nescartdb.com/images/700/913358c17edd863285c31634da4e58e9.jpg",
      role: "cart-end-us",
      title: "Batman — Sunsoft · NES-B4-USA",
      source: "nescartdb",
      sourceUrl: "https://nescartdb.com/profile/view/165",
      platformKey: "nes",
    });
  });

  it("s'arrête au premier refus du site, sans essayer les autres titres", async () => {
    vi.mocked(searchNesCartDb).mockResolvedValue(null);
    expect(await fetchFromNesCartDb(["Batman", "Hell Fire"], "nes")).toBeNull();
    expect(searchNesCartDb).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    vi.mocked(searchNesCartDb).mockResolvedValue(rows);
    vi.mocked(fetchNesCartDbTopPhoto).mockResolvedValue(undefined);
    expect(await fetchFromNesCartDb(["Batman"], "nes")).toBeNull();
    expect(fetchNesCartDbTopPhoto).toHaveBeenCalledTimes(1);
  });

  it("ne cherche rien hors de la NES", async () => {
    expect(await fetchFromNesCartDb(["Batman"], "famicom")).toBeNull();
    expect(await fetchFromNesCartDb(["Batman"], null)).toBeNull();
    expect(searchNesCartDb).not.toHaveBeenCalled();
  });

  it("copie ses images localement, sans hôte à charger dans le navigateur", () => {
    expect(nescartdbModule.info.localImageCopyOnly).toBe(true);
    expect(nescartdbModule.info.websiteUrl).toBe("https://nescartdb.com/");
  });
});
