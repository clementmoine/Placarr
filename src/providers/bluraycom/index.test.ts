import { describe, expect, it } from "vitest";

import { mapBluRayComMetadata } from "./index";
import type { BluRayComProduct } from "./parse";

const product: BluRayComProduct = {
  productId: "104820",
  productUrl: "https://www.blu-ray.com/movies/Any-Given-Sunday-Blu-ray/104820/",
  title: "Any Given Sunday Blu-ray (15th Anniversary Edition)",
  frontUrl: "https://images.static-bluray.com/movies/covers/104820_front.jpg",
  backUrl: "https://images.static-bluray.com/movies/covers/104820_back.jpg",
};

describe("Blu-ray.com metadata mapping", () => {
  it("preserves front and back roles without asserting an edition barcode", () => {
    const metadata = mapBluRayComMetadata(product);

    expect(metadata?.attachments).toEqual([
      {
        type: "cover",
        url: product.frontUrl,
        title: product.title,
        role: "front",
        source: "bluraycom",
        sourceUrl: product.productUrl,
      },
      {
        type: "cover",
        url: product.backUrl,
        title: product.title,
        role: "back",
        source: "bluraycom",
        sourceUrl: product.productUrl,
      },
    ]);
    expect(metadata?.barcode).toBeUndefined();
    expect(
      metadata?.observations
        ?.filter((observation) => observation.kind === "image")
        .map((observation) => observation.role),
    ).toEqual(["cover_front", "cover_back"]);
  });
});
