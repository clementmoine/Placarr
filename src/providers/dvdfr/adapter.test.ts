import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchDvdfrByTitle = vi.hoisted(() => vi.fn());
const fetchDvdfrByBarcode = vi.hoisted(() => vi.fn());

vi.mock("./fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fetch")>()),
  fetchDvdfrByTitle,
  fetchDvdfrByBarcode,
}));

import { dvdfrModule } from "./index";

const edition = {
  title: "Là-haut",
  barcode: "8717418217532",
  productUrl:
    "https://www.dvdfr.com/dvd/8717418217532-la-haut-pete-docter-bob-peterson/",
  imageUrl: null,
  directors: ["Pete Docter"],
  publisher: "Disney - PIXAR",
};

describe("DVDfr adapter", () => {
  beforeEach(() => {
    fetchDvdfrByTitle.mockReset().mockResolvedValue(edition);
    fetchDvdfrByBarcode.mockReset().mockResolvedValue(edition);
  });

  it("sans EAN, cherche par titre au support de l'étagère et à l'année connue", async () => {
    const adapter = dvdfrModule.createMetadataAdapter!()!;
    const metadata = await adapter.resolve({
      name: "Là-haut",
      type: "movies",
      shelfName: "DVD",
      releaseDate: "2009-07-29",
    });

    expect(fetchDvdfrByTitle).toHaveBeenCalledWith(
      "Là-haut",
      { format: "DVD", year: 2009 },
      undefined,
    );
    expect(fetchDvdfrByBarcode).not.toHaveBeenCalled();
    expect(metadata?.title).toBe("Là-haut");
    expect(metadata?.barcode).toBeUndefined();
    expect(metadata?.publishers).toBeUndefined();
  });

  it("avec un EAN, reste sur la recherche par EAN", async () => {
    const adapter = dvdfrModule.createMetadataAdapter!()!;
    const metadata = await adapter.resolve({
      name: "Là-haut",
      type: "movies",
      barcode: "8717418217532",
      shelfName: "DVD",
    });

    expect(fetchDvdfrByBarcode).toHaveBeenCalled();
    expect(fetchDvdfrByTitle).not.toHaveBeenCalled();
    expect(metadata?.barcode).toBe("8717418217532");
  });
});
