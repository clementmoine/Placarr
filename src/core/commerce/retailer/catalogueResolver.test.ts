import { describe, expect, it, vi } from "vitest";

import { createRetailerCatalogueResolver } from "./catalogueResolver";

const EAN = "3760146642004";
const URL = "https://boutique.example/jeu/dixit";

type Game = { productUrl: string; title?: string; year?: string };

function adapter(options: {
  barcodeSearchConfirms?: boolean;
  map?: (game: Game) => { title?: string; releaseDate?: string };
}) {
  const search = vi.fn(async () => [{ url: URL, title: "Dixit" }]);
  const fetchProduct = vi.fn(async (): Promise<Game> => ({
    productUrl: URL,
    title: "Dixit",
    year: "2008",
  }));
  return {
    search,
    resolver: createRetailerCatalogueResolver<Game>({
      id: "boutique",
      label: "Boutique",
      search,
      fetchProduct,
      ...options,
    }),
  };
}

describe("createRetailerCatalogueResolver", () => {
  it("refuse une fiche sans code-barres trouvée par code-barres", async () => {
    const { resolver } = adapter({});
    await expect(resolver({ name: "Dixit", barcode: EAN })).resolves.toBeNull();
  });

  it("accepte une fiche sans code-barres quand la recherche par code-barres de la source fait foi", async () => {
    const { resolver } = adapter({ barcodeSearchConfirms: true });
    const result = await resolver({ name: "Dixit", barcode: EAN });
    expect(result?.title).toBe("Dixit");
  });

  it("passe la fiche à la mise en forme propre à la source", async () => {
    const { resolver } = adapter({
      barcodeSearchConfirms: true,
      map: (game) => ({ title: game.title, releaseDate: game.year }),
    });
    await expect(resolver({ name: "Dixit", barcode: EAN })).resolves.toEqual({
      title: "Dixit",
      releaseDate: "2008",
    });
  });

  it("cherche par le seul code-barres quand l'objet n'a pas de nom", async () => {
    const { resolver, search } = adapter({ barcodeSearchConfirms: true });
    await resolver({ name: "", barcode: EAN });
    expect(search).toHaveBeenCalledWith("", EAN, expect.any(Number));
  });
});
