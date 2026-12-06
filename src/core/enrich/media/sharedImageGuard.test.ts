import { describe, expect, it } from "vitest";

import { markCoversSharedWithOtherItems } from "@/core/enrich/media/sharedImageGuard";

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

// URL des couvertures restées propres à l'objet (non marquées).
const ownCovers = (
  attachments: { url: string; sharedWith?: string | null }[],
) =>
  attachments
    .filter((attachment) => !attachment.sharedWith)
    .map((attachment) => attachment.url);

describe("markCoversSharedWithOtherItems", () => {
  it("marque une couverture que porte aussi un objet d'un autre numéro", () => {
    const kept = markCoversSharedWithOtherItems(
      [cover("/lorca.jpg", LORCA), cover("/spg10.jpg", SPG10)],
      [{ hash: LORCA_REENCODED, itemName: "Super Picsou Géant 4" }],
      { itemName: "Super Picsou Géant 10", shelfType: "books" },
    );
    expect(ownCovers(kept)).toEqual(["/spg10.jpg"]);
    // L'image reste dans la galerie, marquée : preuve pour les relances.
    expect(
      kept.find((attachment) => attachment.url === "/lorca.jpg"),
    ).toMatchObject({
      sharedWith: "Super Picsou Géant 4",
    });
  });

  it("compare les numéros nus que la similarité de titre ne sépare pas (102 / 107)", () => {
    const kept = markCoversSharedWithOtherItems(
      [cover("/q-galaxy.webp", LORCA)],
      [{ hash: LORCA, itemName: "Super Picsou Géant 107" }],
      { itemName: "Super Picsou Géant 102", shelfType: "books" },
    );
    expect(ownCovers(kept)).toEqual([]);
  });

  it("efface une ancienne marque quand plus aucun objet incompatible ne porte l'image", () => {
    expect(
      markCoversSharedWithOtherItems(
        [{ ...cover("/spg10.jpg", SPG10), sharedWith: "Super Picsou Géant 4" }],
        [],
        { itemName: "Super Picsou Géant 10", shelfType: "books" },
      )[0].sharedWith,
    ).toBeNull();
  });

  it("ne marque pas la couverture sur laquelle deux sources de l'objet s'accordent", () => {
    const marked = markCoversSharedWithOtherItems(
      [
        { ...cover("/bdphile.webp", LORCA), source: "bdphile" },
        { ...cover("/bedetheque.webp", LORCA_REENCODED), source: "bedetheque" },
      ],
      [{ hash: LORCA, itemName: "Super Picsou Géant 10" }],
      { itemName: "Super Picsou Géant 4", shelfType: "books" },
    );
    expect(ownCovers(marked)).toEqual(["/bdphile.webp", "/bedetheque.webp"]);
  });

  it("garde l'image d'un autre exemplaire du même objet", () => {
    const attachments = [cover("/naruto1.webp", SPG10)];
    expect(
      ownCovers(
        markCoversSharedWithOtherItems(
          attachments,
          [{ hash: SPG10, itemName: "Naruto Tome 1" }],
          { itemName: "Naruto 1", shelfType: "books" },
        ),
      ),
    ).toEqual(attachments.map((attachment) => attachment.url));
  });

  it("ne touche ni aux images sans empreinte ni aux planches et dos", () => {
    const attachments = [
      cover("/remote.jpg", null),
      { ...cover("/verso.webp", LORCA), type: "image" as const },
    ];
    expect(
      ownCovers(
        markCoversSharedWithOtherItems(
          attachments,
          [{ hash: LORCA, itemName: "Super Picsou Géant 4" }],
          { itemName: "Super Picsou Géant 10", shelfType: "books" },
        ),
      ),
    ).toEqual(attachments.map((attachment) => attachment.url));
  });

  it("garde toujours l'image choisie par l'utilisateur", () => {
    const mine = { ...cover("/mine.jpg", LORCA), source: "user" };
    expect(
      ownCovers(
        markCoversSharedWithOtherItems(
          [mine],
          [{ hash: LORCA, itemName: "Super Picsou Géant 4" }],
          { itemName: "Super Picsou Géant 10", shelfType: "books" },
        ),
      ),
    ).toEqual(["/mine.jpg"]);
  });

  it("reconnaît aussi une image distante par son URL identique (jamais téléchargée)", () => {
    const babelio = {
      type: "cover" as const,
      url: "https://www.babelio.com/couv/CVT_18780_aj_m_1843.jpg",
      source: "babelio",
      perceptualHash: null,
      sharedWith: null,
    };
    expect(
      markCoversSharedWithOtherItems(
        [babelio],
        [{ url: babelio.url, hash: null, itemName: "Super Picsou Géant 101" }],
        { itemName: "Super Picsou Géant 107", shelfType: "books" },
      ).map((attachment) => attachment.sharedWith),
    ).toEqual(["Super Picsou Géant 101"]);
  });
});
