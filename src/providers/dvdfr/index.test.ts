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
