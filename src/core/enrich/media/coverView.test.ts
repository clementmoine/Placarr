import { describe, expect, it } from "vitest";

import {
  getAttachmentGalleryLabels,
  kindFitsImageRole,
  resolveCoverView,
} from "./attachmentDisplayLabels";

describe("resolveCoverView — 2D / 3D only from what the source says", () => {
  it("is 3D when the source tags the packshot 3D", () => {
    expect(resolveCoverView({ type: "cover", role: "3d-eu" })).toBe("3d");
    expect(
      resolveCoverView({
        type: "cover",
        role: "eu",
        title: "Box - 3D",
        flatCoverScansSource: true,
      }),
    ).toBe("3d");
  });

  it("is 2D when a source that tells views apart did not say 3D", () => {
    expect(
      resolveCoverView({
        type: "cover",
        role: "eu",
        title: "Box - Front",
        flatCoverScansSource: true,
      }),
    ).toBe("2d");
    expect(
      resolveCoverView({
        type: "image",
        role: "back-eu",
        flatCoverScansSource: true,
      }),
    ).toBe("2d");
  });

  it("is 2D on an explicit box-2D hint", () => {
    expect(
      resolveCoverView({
        type: "cover",
        role: "fr",
        url: "https://cdn.example/media/box-2D/123.png",
      }),
    ).toBe("2d");
  });

  it("stays unknown when the source does not say", () => {
    expect(resolveCoverView({ type: "cover", role: "fr" })).toBeNull();
  });

  it("does not classify grids or non-cover images", () => {
    expect(
      resolveCoverView({
        type: "cover",
        role: "grid-vertical",
        flatCoverScansSource: true,
      }),
    ).toBeNull();
    expect(
      resolveCoverView({ type: "screenshot", flatCoverScansSource: true }),
    ).toBeNull();
  });
});

describe("gallery labels carry the known view", () => {
  it("names a known flat cover « Jaquette »", () => {
    expect(
      getAttachmentGalleryLabels({
        type: "cover",
        role: "fr",
        flatCoverScansSource: true,
      }).kind,
    ).toBe("Jaquette");
    expect(
      getAttachmentGalleryLabels(
        { type: "cover", role: "fr", flatCoverScansSource: true },
        "en",
      ).kind,
    ).toBe("Cover");
  });

  it("never calls a cover of unknown view a « Jaquette »", () => {
    expect(
      getAttachmentGalleryLabels({ type: "cover", role: "fr" }).kind,
    ).not.toBe("Jaquette");
  });
});

describe("image nature labels — what the image is, from the data", () => {
  const kind = (input: Parameters<typeof getAttachmentGalleryLabels>[0]) =>
    getAttachmentGalleryLabels(input).kind;

  it("calls a known 3D render a packshot", () => {
    expect(kind({ type: "cover", role: "3d-eu" })).toBe("Packshot");
  });

  it("calls a cover of unknown view a « Visuel », never a jaquette", () => {
    expect(kind({ type: "cover", role: "fr" })).toBe("Visuel");
  });

  it("calls a listing or user photo a photo", () => {
    expect(
      kind({
        type: "cover",
        role: "fr",
        coverProvenance: "listing_photo",
        flatCoverScansSource: true,
      }),
    ).toBe("Photo");
  });

  it("names a LaunchBox cartridge a cartridge, not a cover", () => {
    expect(
      kind({
        type: "cover",
        role: "eu",
        title: "Cart - Front",
        flatCoverScansSource: true,
      }),
    ).toBe("Cartouche");
  });

  it("splits a « support » image by the platform's retail media", () => {
    expect(kind({ type: "image", role: "eu-support", platformKey: "ds" })).toBe(
      "Cartouche",
    );
    expect(
      kind({ type: "image", role: "eu-support", platformKey: "ps2" }),
    ).toBe("Disque");
    expect(kind({ type: "image", role: "eu-support" })).toBe("Support");
    expect(
      kind({ type: "image", title: "Media du jeu", platformKey: "gba" }),
    ).toBe("Cartouche");
  });

  it("keeps an explicit disc a disc", () => {
    expect(kind({ type: "image", role: "disc-eu" })).toBe("Disque");
  });
});

describe("kindFitsImageRole — which images each edit tab shows by default", () => {
  it("keeps object faces and the game medium in the face tab", () => {
    for (const kind of [
      "cover",
      "cover3d",
      "face",
      "disc",
      "cart",
      "media",
    ] as const) {
      expect(kindFitsImageRole(kind, "face")).toBe(true);
    }
    expect(kindFitsImageRole("back", "face")).toBe(false);
    expect(kindFitsImageRole("artwork", "face")).toBe(false);
  });

  it("keeps only backs and spines in their tabs", () => {
    expect(kindFitsImageRole("back", "back")).toBe(true);
    expect(kindFitsImageRole("cover", "back")).toBe(false);
    expect(kindFitsImageRole("spine", "spine")).toBe(true);
    expect(kindFitsImageRole("back", "spine")).toBe(false);
  });

  it("keeps art and screenshots for the background, never box faces", () => {
    for (const kind of [
      "background",
      "artwork",
      "screenshot",
      "banner",
      "grid",
      "grid3d",
    ] as const) {
      expect(kindFitsImageRole(kind, "background")).toBe(true);
    }
    expect(kindFitsImageRole("cover", "background")).toBe(false);
  });
});
