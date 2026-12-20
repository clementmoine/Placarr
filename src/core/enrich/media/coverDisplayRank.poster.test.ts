import { describe, expect, it } from "vitest";

import {
  pickBestCoverFromAttachments,
  rankCoversForDisplay,
} from "@/core/enrich/media/coverDisplayRank";
import { imageRole } from "@/core/enrich/media/imageRoles";

const options = { uiLocale: "fr" as const };

describe("affiche de l'œuvre face à la jaquette d'édition", () => {
  // Tarzan 2 (DVD) : jaquette DVDFr sans région, affiches TMDB en français.
  const editionFront = {
    type: "cover" as const,
    url: "https://images.example/edition-front.jpg",
    role: imageRole("front"),
    source: "edition-shop",
  };
  const frenchPoster = {
    type: "cover" as const,
    url: "https://images.example/poster-fr.jpg",
    role: imageRole("poster", "fr"),
    source: "film-db",
  };
  const worldPoster = {
    type: "cover" as const,
    url: "https://images.example/poster-wor.jpg",
    role: imageRole("poster", "wor"),
    source: "film-db",
  };

  it("place la jaquette de l'édition devant l'affiche, même française", () => {
    const ranked = rankCoversForDisplay(
      [frenchPoster, worldPoster, editionFront],
      undefined,
      options,
    );
    expect(ranked.map((a) => a.url)[0]).toBe(editionFront.url);
    expect(
      pickBestCoverFromAttachments(
        [frenchPoster, worldPoster, editionFront],
        undefined,
        options,
      ),
    ).toBe(editionFront.url);
  });

  it("garde l'affiche dans la langue préférée quand il n'y a que des affiches", () => {
    const ranked = rankCoversForDisplay(
      [worldPoster, frenchPoster],
      undefined,
      options,
    );
    expect(ranked.map((a) => a.url)).toEqual([
      frenchPoster.url,
      worldPoster.url,
    ]);
  });
});

describe("score d'une affiche de l'œuvre", () => {
  it("compte moins qu'une jaquette d'édition de même source", async () => {
    const { scoreAttachmentForDisplay } =
      await import("@/core/enrich/media/attachmentDisplayScoring");
    const front = {
      type: "cover" as const,
      url: "https://images.example/a.jpg",
      role: imageRole("front", "fr"),
    };
    const poster = { ...front, role: imageRole("poster", "fr") };
    expect(scoreAttachmentForDisplay(poster)).toBeLessThan(
      scoreAttachmentForDisplay(front),
    );
  });
});
