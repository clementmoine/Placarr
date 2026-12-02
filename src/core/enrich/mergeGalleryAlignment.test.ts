import { describe, expect, it } from "vitest";

import { mergeMetadata } from "@/core/enrich/merge";
import { shelfQualifiedTitles } from "@/core/enrich/titles/shelfQualifiedTitle";
import type { MetadataResult } from "@/types/metadataProvider";

// Nom saisi plus court que le titre réel ; le code-barres scanné donne le
// titre complet. La source est acceptée pour son titre et sa description :
// ses images doivent l'être aussi.
const catalogue: MetadataResult = {
  title: "Gym des Yeux : Exercer et Relaxer vos Yeux",
  description: "Si travailler toute la journée devant un écran…",
  platformKey: "ds",
  attachments: [
    {
      type: "cover",
      role: "eu",
      url: "https://images.example/gym-cover.png",
      source: "catalogue",
    },
    {
      type: "screenshot",
      url: "https://images.example/gym-shot.png",
      source: "catalogue",
    },
  ],
};

describe("gallery alignment uses the names that accepted the result", () => {
  it("keeps the images of a source accepted through the scanned barcode's name", () => {
    const merged = mergeMetadata(
      "games",
      [{ providerId: "catalogue", metadata: catalogue }],
      {
        requestedTitle: "Gym des Yeux",
        requestedPlatformKey: "ds",
        galleryAlignmentNames: [
          "Gym des Yeux",
          "Gym Des Yeux Exercer Et Relaxer Vos Yeux",
        ],
      },
    );
    expect(merged.attachments?.map((a) => a.url)).toEqual(
      expect.arrayContaining([
        "https://images.example/gym-cover.png",
        "https://images.example/gym-shot.png",
      ]),
    );
  });

  it("still drops images of a source that matches neither name", () => {
    const merged = mergeMetadata(
      "games",
      [
        { providerId: "catalogue", metadata: catalogue },
        {
          providerId: "other",
          metadata: {
            title: "Brain Age: Train Your Brain in Minutes a Day",
            attachments: [
              {
                type: "cover",
                url: "https://images.example/brain-age.png",
                source: "other",
              },
            ],
          },
        },
      ],
      {
        requestedTitle: "Gym des Yeux",
        requestedPlatformKey: "ds",
        galleryAlignmentNames: [
          "Gym des Yeux",
          "Gym Des Yeux Exercer Et Relaxer Vos Yeux",
        ],
      },
    );
    expect(merged.attachments?.map((a) => a.url)).not.toContain(
      "https://images.example/brain-age.png",
    );
  });
});

describe("gallery alignment accepts the shelf-qualified name", () => {
  it("garde les images d'une boutique qui préfixe le titre par la série de l'étagère", () => {
    const merged = mergeMetadata(
      "boardgames",
      [
        {
          providerId: "shop",
          metadata: {
            title: "Unlock ! Short Adventures : Le Réveil de la Momie",
            attachments: [
              {
                type: "cover",
                url: "https://shop.example/unlock-short-adventures-le-reveil-de-la-momie.jpg",
                source: "shop",
              },
            ],
          },
        },
      ],
      {
        requestedTitle: "Short Adventures : Le Réveil de la Momie",
        galleryAlignmentNames: ["Short Adventures : Le Réveil de la Momie"],
        galleryAlternateNames: shelfQualifiedTitles(
          "Short Adventures : Le Réveil de la Momie",
          "Unlock!",
        ),
      },
    );
    expect(merged.attachments?.map((a) => a.url)).toContain(
      "https://shop.example/unlock-short-adventures-le-reveil-de-la-momie.jpg",
    );
  });

  it("garde la jaquette d'une édition dont le titre porte le format de l'étagère", () => {
    const merged = mergeMetadata(
      "movies",
      [
        {
          providerId: "shop",
          metadata: {
            title: "Là-haut [Blu-ray]",
            attachments: [
              {
                type: "cover",
                url: "https://images.example/zmx1/5158JSkkFCL._QL100_.jpg",
                source: "shop",
              },
            ],
          },
        },
      ],
      {
        requestedTitle: "Là-haut",
        galleryAlignmentNames: [
          "Là-haut",
          ...shelfQualifiedTitles("Là-haut", "Blu-ray"),
        ],
      },
    );
    expect(merged.attachments?.map((a) => a.url)).toContain(
      "https://images.example/zmx1/5158JSkkFCL._QL100_.jpg",
    );
  });
});
