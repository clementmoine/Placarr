import { describe, expect, it } from "vitest";

import { mapDvdfrMetadata } from "./index";
import type { DvdfrProduct } from "./parse";

const product: DvdfrProduct = {
  title: "Shin Godzilla",
  barcode: "3760133691557",
  productUrl:
    "https://www.dvdfr.com/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/",
  imageUrl:
    "https://images.epagine.fr/c7d4/c7d44d48ebae3c8a47f9a77e18e40d33_1.jpg",
  directors: ["Hideaki Anno", "Shinji Higuchi"],
  originalTitle: "Shin Gojira",
};

describe("DVDfr metadata mapping", () => {
  it("labels the single attested image as a front cover and preserves its product citation", () => {
    const metadata = mapDvdfrMetadata(product);

    expect(metadata?.attachments).toEqual([
      {
        type: "cover",
        url: product.imageUrl,
        title: product.title,
        role: "front",
        source: "dvdfr",
        sourceUrl: product.productUrl,
      },
    ]);
    expect(
      metadata?.observations?.find(
        (observation) => observation.kind === "image",
      ),
    ).toMatchObject({
      kind: "image",
      role: "cover_front",
      url: product.imageUrl,
    });
    expect(
      metadata?.observations?.find(
        (observation) => observation.kind === "alias",
      ),
    ).toMatchObject({ language: "unknown" });
  });
});

describe("DVDfr title match", () => {
  const titled: DvdfrProduct = {
    ...product,
    publisher: "Moon Squad Studio",
    releaseDate: "2027-04-07",
    mediaFormat: "4K Ultra HD",
    ageRating: "Tous publics",
  };

  it("ne reprend de l'édition trouvée par titre ni l'EAN, ni l'éditeur, ni la date, ni le support", () => {
    const metadata = mapDvdfrMetadata(titled, "title");
    const kinds = metadata?.facts?.map((fact) => fact.kind) ?? [];

    expect(metadata?.barcode).toBeUndefined();
    expect(metadata?.externalIds).toBeUndefined();
    expect(metadata?.releaseDate).toBeUndefined();
    expect(metadata?.publishers).toBeUndefined();
    expect(kinds).not.toEqual(expect.arrayContaining(["identifier"]));
    for (const kind of [
      "identifier",
      "publisher",
      "release-date",
      "media-format",
    ]) {
      expect(kinds).not.toContain(kind);
    }
    expect(kinds).toEqual(
      expect.arrayContaining(["external-link", "age-rating", "artist"]),
    );
    expect(metadata?.attachments?.[0]).toMatchObject({ role: "front" });
    expect(metadata?.observations?.[0]?.provenance.evidenceSignals).toContain(
      "title_match",
    );
    expect(
      metadata?.observations?.[0]?.provenance.evidenceSignals,
    ).not.toContain("barcode_match");
  });

  it("expose le libellé d'édition (steelbook) pour l'exemplaire trouvé par EAN", () => {
    const steelbook = {
      ...titled,
      editionLabel: "4K Ultra HD + Blu-ray bonus - Édition boîtier SteelBook®",
    };
    expect(
      mapDvdfrMetadata(steelbook)?.facts?.find(
        (fact) => fact.kind === "edition",
      ),
    ).toMatchObject({
      label: "Édition",
      value: "4K Ultra HD + Blu-ray bonus - Édition boîtier SteelBook®",
      url: steelbook.productUrl,
    });
    // Trouvée par titre, l'édition n'est pas celle de l'utilisateur.
    expect(
      mapDvdfrMetadata(steelbook, "title")?.facts?.some(
        (fact) => fact.kind === "edition",
      ),
    ).toBe(false);
  });

  it("garde tout pour une correspondance par EAN", () => {
    const metadata = mapDvdfrMetadata(titled);
    expect(metadata?.barcode).toBe(titled.barcode);
    expect(metadata?.facts?.map((fact) => fact.kind)).toEqual(
      expect.arrayContaining(["identifier", "publisher", "release-date"]),
    );
  });
});
