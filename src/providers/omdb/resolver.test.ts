import { describe, expect, it } from "vitest";

import { buildMetadataFromOmdbDetails } from "./resolver";

describe("buildMetadataFromOmdbDetails", () => {
  it("déclare le Poster d'OMDb comme affiche de l'œuvre", () => {
    const metadata = buildMetadataFromOmdbDetails({
      Response: "True",
      Title: "Kubo and the Two Strings",
      Poster: "https://m.media-amazon.com/images/M/kubo.jpg",
      imdbID: "tt4302938",
    });
    expect(metadata?.attachments).toEqual([
      {
        type: "cover",
        url: "https://m.media-amazon.com/images/M/kubo.jpg",
        role: "poster",
        source: "omdb",
      },
    ]);
  });
});
