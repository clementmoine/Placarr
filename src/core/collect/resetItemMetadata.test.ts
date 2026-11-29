import { describe, expect, it } from "vitest";

import { itemMetadataResetPatch } from "./resetItemMetadata";

describe("itemMetadataResetPatch", () => {
  const base = {
    imageUrl: null,
    backgroundImageUrl: null,
    coverMode: null,
  };

  it("detaches the fiche so the next search starts from nothing", () => {
    expect(itemMetadataResetPatch(base)).toEqual({ metadataId: null });
  });

  it("drops remote images the old fiche chose automatically", () => {
    expect(
      itemMetadataResetPatch({
        imageUrl: "https://cdn.example/old-cover.jpg",
        backgroundImageUrl: "https://cdn.example/old-hero.jpg",
        coverMode: "auto",
      }),
    ).toEqual({
      metadataId: null,
      imageUrl: null,
      backgroundImageUrl: null,
      coverMode: null,
    });
  });

  it("keeps what the user chose or uploaded", () => {
    expect(
      itemMetadataResetPatch({
        imageUrl: "https://cdn.example/picked.jpg",
        backgroundImageUrl: "/uploads/my-hero.webp",
        coverMode: "pinned",
      }),
    ).toEqual({ metadataId: null });
    expect(
      itemMetadataResetPatch({
        ...base,
        imageUrl: "/uploads/my-photo.webp",
        coverMode: "auto",
      }),
    ).toEqual({ metadataId: null });
  });

  it("drops a local copy of a source image, not just remote URLs", () => {
    // Les jaquettes des sources sont copiées dans /uploads : une telle copie
    // gardée après reset devenait une image « Perso » prise pour un choix.
    expect(
      itemMetadataResetPatch(
        {
          imageUrl: "/uploads/provider-cover.webp",
          backgroundImageUrl: null,
          coverMode: null,
        },
        [{ url: "/uploads/provider-cover.webp", source: "steamgriddb" }],
      ),
    ).toEqual({ metadataId: null, imageUrl: null, coverMode: null });
  });

  it("keeps a local image the user uploaded", () => {
    expect(
      itemMetadataResetPatch(
        {
          imageUrl: "/uploads/my-photo.webp",
          backgroundImageUrl: null,
          coverMode: null,
        },
        [{ url: "/uploads/my-photo.webp", source: "user" }],
      ),
    ).toEqual({ metadataId: null });
  });
});
