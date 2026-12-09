/**
 * Un film ou un album loose suit la règle des jeux disque (étape 0 du moteur
 * de présentation, écart E2) : l'image affichée est la face du disque quand une
 * source en a une, et `presentItem` le dit à la miniature (`coverIsDisc`).
 */
import { describe, expect, it } from "vitest";

import { presentItemFromStorage } from "@/core/collect/present";
import { withProviderAttachmentTraits } from "@/core/catalog/sourceTraits";

const POSTER = "https://images.example.org/akira-affiche.jpg";
const DISC = "https://images.example.org/akira-disque.png";
const at = new Date("2026-01-01T00:00:00.000Z");

function attachment(
  id: string,
  url: string,
  type: "cover" | "image",
  role: string | null,
) {
  return withProviderAttachmentTraits({
    id,
    metadataId: "meta-akira",
    type,
    source: "tmdb",
    url,
    title: null,
    duration: null,
    role,
    coverProvenance: null,
    platformKey: null,
    width: 1000,
    height: type === "cover" ? 1500 : 1000,
    meanLuminance: null,
    darkPixelRatio: null,
    createdAt: at,
    updatedAt: at,
  });
}

function akira(condition: string): {
  imageUrl?: string | null;
  coverIsDisc?: boolean;
} {
  return presentItemFromStorage({
    id: "item-akira",
    name: "Akira",
    condition,
    imageUrl: null,
    barcode: null,
    shelf: { type: "movies", name: "Films" },
    metadata: {
      id: "meta-akira",
      title: "Akira",
      description: null,
      duration: null,
      pageCount: null,
      tracksCount: null,
      releaseDate: null,
      imageUrl: POSTER,
      heroImageUrl: null,
      aliases: null,
      sourceType: "movies",
      sourceQuery: "",
      lastFetched: at,
      enrichmentRevision: null,
      createdAt: at,
      updatedAt: at,
      attachments: [
        attachment("a1", POSTER, "cover", null),
        attachment("a2", DISC, "image", "disc-fr"),
      ],
      facts: null,
    },
  } as unknown as Parameters<typeof presentItemFromStorage>[0]);
}

describe("disque loose de film", () => {
  it("montre la face du disque et le signale à la miniature", () => {
    const presented = akira("loose");
    expect(presented.imageUrl).toBe(DISC);
    expect(presented.coverIsDisc).toBe(true);
  });

  it("une copie complète garde son affiche", () => {
    const presented = akira("used");
    expect(presented.imageUrl).toBe(POSTER);
    expect(presented.coverIsDisc).toBeUndefined();
  });
});
