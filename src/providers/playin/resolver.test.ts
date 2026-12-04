import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fetch")>()),
  searchPlayInHits: vi.fn(),
  fetchPlayInProduct: vi.fn(),
}));

import {
  fetchPlayInProduct,
  playInProductSlug,
  searchPlayInHits,
} from "./fetch";
import { createPlayInResolver } from "./resolver";

const mockedSearch = vi.mocked(searchPlayInHits);
const mockedFetch = vi.mocked(fetchPlayInProduct);

beforeEach(() => {
  mockedSearch.mockReset();
  mockedFetch.mockReset();
});

describe("playInProductSlug", () => {
  it("lit le slug d'une fiche produit", () => {
    expect(
      playInProductSlug("https://www.play-in.com/fr/produit/514478/14-minutes"),
    ).toBe("14-minutes");
    expect(
      playInProductSlug("https://www.play-in.com/fr/carte/1/x"),
    ).toBeNull();
  });
});

describe("createPlayInResolver — fiches ouvertes", () => {
  it("n'ouvre pas les fiches dont le slug est sans rapport", async () => {
    mockedSearch.mockResolvedValue([
      { url: "https://www.play-in.com/fr/produit/514478/14-minutes" },
      { url: "https://www.play-in.com/fr/produit/602328/zombie-burrito" },
    ]);

    const result = await createPlayInResolver()({
      name: "Zombie - 60 minutes pour vous échapper",
      shelfName: "Escape box",
    });

    expect(result).toBeNull();
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("ouvre la fiche dont le slug couvre la demande", async () => {
    mockedSearch.mockResolvedValue([
      {
        url: "https://www.play-in.com/fr/produit/111/escape-box-zombie-60-minutes-pour-vous-echapper",
      },
    ]);
    mockedFetch.mockResolvedValue({
      title: "Escape Box Zombie - 60 minutes pour vous échapper",
      productUrl:
        "https://www.play-in.com/fr/produit/111/escape-box-zombie-60-minutes-pour-vous-echapper",
    });

    const result = await createPlayInResolver()({
      name: "Zombie - 60 minutes pour vous échapper",
      shelfName: "Escape box",
    });

    expect(mockedFetch).toHaveBeenCalledOnce();
    expect(result?.title).toContain("Zombie");
  });
});
