import { beforeEach, describe, expect, it, vi } from "vitest";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  dvdfrBarcodeLookupTasks,
  fetchDvdfrByBarcode,
  fetchDvdfrByTitle,
} from "./fetch";

const fetchTextWithFlareFallback = vi.hoisted(() => vi.fn());

vi.mock("@/lib/http/scrapeFetch", () => ({
  fetchTextWithFlareFallback,
}));

const barcode = "3760133691557";

describe("DVDfr barcode fetch", () => {
  beforeEach(() => {
    fetchTextWithFlareFallback.mockReset();
  });

  it("uses the barcode search and requires the detail page to confirm gtin13", async () => {
    fetchTextWithFlareFallback
      .mockResolvedValueOnce(
        '<li><a href="/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/"><img src="https://images.epagine.fr/c7d4/c7d44d48ebae3c8a47f9a77e18e40d33_1_v.jpg" id="img3760133691557"></a><h2 class="livre_titre"><a href="/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/">Shin Godzilla (2016)</a></h2><span class="item_format">4K Ultra HD</span><span>3760133691557</span></li>',
      )
      .mockResolvedValueOnce(
        '<script type="application/ld+json">{"@type":"Product","name":"Shin Godzilla","gtin13":"3760133691557","url":"https://www.dvdfr.com/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/","image":"https://images.epagine.fr/c7d4/c7d44d48ebae3c8a47f9a77e18e40d33_1.jpg"}</script>',
      );

    await expect(fetchDvdfrByBarcode(barcode)).resolves.toMatchObject({
      title: "Shin Godzilla",
      barcode,
      imageUrl:
        "https://images.epagine.fr/c7d4/c7d44d48ebae3c8a47f9a77e18e40d33_1.jpg",
      mediaFormat: "4K Ultra HD",
    });

    expect(fetchTextWithFlareFallback).toHaveBeenCalledTimes(2);
    expect(fetchTextWithFlareFallback.mock.calls[0]?.[0]).toContain(
      "mots_recherche=3760133691557",
    );
    expect(fetchTextWithFlareFallback.mock.calls[1]?.[0]).toBe(
      "https://www.dvdfr.com/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/",
    );
  });

  it("rejects detail pages that disagree with the searched barcode", async () => {
    fetchTextWithFlareFallback
      .mockResolvedValueOnce(
        '<li><a href="/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/"><img id="img3760133691557"></a><h2><a href="/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/">Shin Godzilla</a></h2><span>3760133691557</span></li>',
      )
      .mockResolvedValueOnce(
        '<script type="application/ld+json">{"@type":"Product","name":"Other item","gtin13":"3770015571884","url":"https://www.dvdfr.com/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/"}</script>',
      );

    await expect(fetchDvdfrByBarcode(barcode)).resolves.toBeNull();
  });

  it("limits barcode lookup tasks to movies and generic scans", () => {
    expect(dvdfrBarcodeLookupTasks("books", barcode)).toEqual({});
    expect(dvdfrBarcodeLookupTasks("movies", barcode)).toHaveProperty("dvdfr");
    expect(dvdfrBarcodeLookupTasks("generic", barcode)).toHaveProperty("dvdfr");
  });
});

describe("DVDfr title fetch", () => {
  beforeEach(() => {
    fetchTextWithFlareFallback.mockReset();
  });

  it("cherche le titre puis lit la fiche de l'édition retenue, confirmée par son gtin13", async () => {
    const ean = "8717418217532";
    const url = `https://www.dvdfr.com/dvd/${ean}-la-haut-pete-docter-bob-peterson/`;
    fetchTextWithFlareFallback
      .mockResolvedValueOnce(
        readFileSync(
          join(__dirname, "fixtures", "title-search-la-haut.html"),
          "utf8",
        ),
      )
      .mockResolvedValueOnce(
        `<script type="application/ld+json">{"@type":"Product","name":"Là-haut","gtin13":"${ean}","url":"${url}"}</script>`,
      );

    await expect(
      fetchDvdfrByTitle("Là-haut", { format: "DVD" }),
    ).resolves.toMatchObject({
      title: "Là-haut",
      barcode: ean,
      mediaFormat: "DVD",
    });
    expect(fetchTextWithFlareFallback.mock.calls[0]?.[0]).toContain(
      "mots_recherche=L%C3%A0-haut",
    );
    expect(fetchTextWithFlareFallback.mock.calls[1]?.[0]).toBe(url);
  });

  it("ne cherche rien pour un titre vide", async () => {
    await expect(fetchDvdfrByTitle("  ")).resolves.toBeNull();
    expect(fetchTextWithFlareFallback).not.toHaveBeenCalled();
  });
});
