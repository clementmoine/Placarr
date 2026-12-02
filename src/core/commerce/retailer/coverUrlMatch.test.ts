import { describe, expect, it } from "vitest";

import { isRetailerCoverUrlAlignedWithTitle } from "./coverUrlMatch";

describe("isRetailerCoverUrlAlignedWithTitle", () => {
  it("accepts a cover filename that matches the catalog title", () => {
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://cdn.example.com/photoProd/zoom/outer-wilds-archaeologist-edition.jpg",
        "Outer Wilds Archaeologist Edition PS5",
      ),
    ).toBe(true);
  });

  it("ne juge pas une image servie par un script : le nom ne dit rien du produit", () => {
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://media.example.org/api/mediaJeu.php?gameid=86670&media=box-2D(fr)",
        "Alexandra Ledermann 2",
      ),
    ).toBe(true);
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://shop.example.org/image.aspx?sku=123",
        "Alexandra Ledermann 2",
      ),
    ).toBe(true);
  });

  it("rejects a cover filename for a different game", () => {
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://www.achatmoinscher.com/photoProd/zoom/2309/the-walking-dead-saints-and-sinners-chapter-2-retribution-payback-edit-203847518.jpg",
        "Outer Wilds Archaeologist Edition PS5 (Playstation 5)",
      ),
    ).toBe(false);
  });

  it("ne prend pas un identifiant d'image mêlant lettres et chiffres pour un titre", () => {
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://images.example/zmx1/41Yior2iEaL._QL100_.jpg",
        "Anastasia",
      ),
    ).toBe(true);
  });

  it("ne juge pas un nom de fichier opaque (identifiant, empreinte)", () => {
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://images.example.org/r2_c3f338dd-5f21-46c7-8919-f3e185fa1d7d.png",
        "Let's Play: Pet Hospitals",
      ),
    ).toBe(true);
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://cdn.example.org/6f4849d5bcf38701de45e381443bcb1276/1600.jpg",
        "Let's Play: Pet Hospitals",
      ),
    ).toBe(true);
  });

  it("rejects a Sirènes cover slug for Black Stories Femmes Fatales", () => {
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://cdn.example.com/photoProd/zoom/sirenes-femmes-fatales.jpg",
        "Black Stories - Femmes Fatales",
      ),
    ).toBe(false);
  });

  it("keeps PriceCharting content-addressed CDN covers", () => {
    expect(
      isRetailerCoverUrlAlignedWithTitle(
        "https://storage.googleapis.com/images.pricecharting.com/6f4849d5bcf38701de45e381443bcb1276/1600.jpg",
        "Nintendo Switch OLED Édition The Legend of Zelda",
      ),
    ).toBe(true);
  });
});
