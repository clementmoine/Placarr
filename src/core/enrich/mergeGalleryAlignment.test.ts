import { describe, expect, it } from "vitest";

import { mergeMetadata } from "@/core/enrich/merge";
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
