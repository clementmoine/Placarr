import { describe, expect, it } from "vitest";

import {
  dropCoversSharedWithOtherItems,
  metadataCoverOutsideSharedImages,
} from "@/core/enrich/media/sharedImageGuard";

// dHash réel de la couverture de « Noces de sang » que booknode range sous
// plusieurs numéros de Super Picsou Géant (06/12/2026).
const LORCA =
  "1101011110010110111000111110010110000101000011110110111101110111";
const SPG10 =
  "0111100010010001011010011100110001101110011001100111010011110000";
// Même image à quelques bits près (autre encodage).
const LORCA_REENCODED = `${LORCA.slice(0, 60)}0000`;

const cover = (url: string, perceptualHash: string | null) => ({
  type: "cover" as const,
  url,
  source: "booknode",
  perceptualHash,
});

describe("dropCoversSharedWithOtherItems", () => {
  it("retire une couverture que porte aussi un objet d'un autre numéro", () => {
    const kept = dropCoversSharedWithOtherItems(
      [cover("/lorca.jpg", LORCA), cover("/spg10.jpg", SPG10)],
      [{ hash: LORCA_REENCODED, itemName: "Super Picsou Géant 4" }],
      { itemName: "Super Picsou Géant 10", shelfType: "books" },
    );
    expect(kept.map((attachment) => attachment.url)).toEqual(["/spg10.jpg"]);
  });

  it("compare les numéros nus que la similarité de titre ne sépare pas (102 / 107)", () => {
    const kept = dropCoversSharedWithOtherItems(
      [cover("/q-galaxy.webp", LORCA)],
      [{ hash: LORCA, itemName: "Super Picsou Géant 107" }],
      { itemName: "Super Picsou Géant 102", shelfType: "books" },
    );
    expect(kept).toEqual([]);
  });

  it("garde l'image d'un autre exemplaire du même objet", () => {
    const attachments = [cover("/naruto1.webp", SPG10)];
    expect(
      dropCoversSharedWithOtherItems(
        attachments,
        [{ hash: SPG10, itemName: "Naruto Tome 1" }],
        { itemName: "Naruto 1", shelfType: "books" },
      ),
    ).toEqual(attachments);
  });

  it("ne touche ni aux images sans empreinte ni aux planches et dos", () => {
    const attachments = [
      cover("/remote.jpg", null),
      { ...cover("/verso.webp", LORCA), type: "image" as const },
    ];
    expect(
      dropCoversSharedWithOtherItems(
        attachments,
        [{ hash: LORCA, itemName: "Super Picsou Géant 4" }],
        { itemName: "Super Picsou Géant 10", shelfType: "books" },
      ),
    ).toEqual(attachments);
  });

  it("garde toujours l'image choisie par l'utilisateur", () => {
    const mine = { ...cover("/mine.jpg", LORCA), source: "user" };
    expect(
      dropCoversSharedWithOtherItems(
        [mine],
        [{ hash: LORCA, itemName: "Super Picsou Géant 4" }],
        { itemName: "Super Picsou Géant 10", shelfType: "books" },
      ),
    ).toEqual([mine]);
  });

  it("reconnaît aussi une image distante par son URL identique (jamais téléchargée)", () => {
    const babelio = {
      type: "cover" as const,
      url: "https://www.babelio.com/couv/CVT_18780_aj_m_1843.jpg",
      source: "babelio",
      perceptualHash: null,
    };
    expect(
      dropCoversSharedWithOtherItems(
        [babelio],
        [{ url: babelio.url, hash: null, itemName: "Super Picsou Géant 101" }],
        { itemName: "Super Picsou Géant 107", shelfType: "books" },
      ),
    ).toEqual([]);
  });
});

describe("metadataCoverOutsideSharedImages", () => {
  const shared = "https://www.babelio.com/couv/CVT_18780_aj_m_1843.jpg";

  it("l'image de la fiche ne reprend pas une couverture écartée de la galerie", () => {
    expect(metadataCoverOutsideSharedImages(shared, [shared])).toBeNull();
  });

  it("garde l'image de la fiche quand elle n'a pas été écartée", () => {
    expect(
      metadataCoverOutsideSharedImages("/uploads/bdphile.webp", [shared]),
    ).toBe("/uploads/bdphile.webp");
  });
});
