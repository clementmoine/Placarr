import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fetch")>()),
  searchOkkazeoHits: vi.fn(),
  fetchOkkazeoGame: vi.fn(),
}));

import { METADATA_OBSERVATION_SCHEMA_VERSION } from "@/core/enrich/observations";

import { fetchOkkazeoGame, okkazeoGameSlug, searchOkkazeoHits } from "./fetch";
import { createOkkazeoResolver, mapOkkazeoMetadata } from "./resolver";

describe("mapOkkazeoMetadata observations", () => {
  it("emits catalog observations without dropping the legacy metadata shape", () => {
    const metadata = mapOkkazeoMetadata({
      title: "Mille Sabords",
      description: "Un jeu de dés pirate.",
      imageUrl: "https://www.okkazeo.com/images/jeux/10267_1.jpg",
      barcode: "3421272109517",
      players: "2 à 5 joueurs",
      playtime: "30 mn",
      ageRating: "8+",
      year: "2013",
      categories: ["Jeu de dés", "Pirates"],
      priceCents: 500,
      productUrl: "https://www.okkazeo.com/jeux/10267/mille-sabords",
    });

    expect(metadata).toMatchObject({
      title: "Mille Sabords",
      imageUrl: "https://www.okkazeo.com/images/jeux/10267_1.jpg",
      barcode: "3421272109517",
      regionalTitles: [{ region: "fr", text: "Mille Sabords" }],
      observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
    });

    expect(metadata.observations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "title",
          role: "catalog_title",
          value: "Mille Sabords",
          provenance: expect.objectContaining({
            providerId: "okkazeo",
            sourceDocumentRole: "catalog_product",
            evidenceSignals: ["structured_data", "barcode_match"],
          }),
          usage: expect.objectContaining({
            displayCandidate: true,
            searchAlias: "strong",
            evidence: "strong",
          }),
        }),
        expect.objectContaining({
          kind: "image",
          role: "cover_front",
          url: "https://www.okkazeo.com/images/jeux/10267_1.jpg",
        }),
        expect.objectContaining({
          kind: "fact",
          role: "structured_fact",
          factKind: "players",
          value: "2 à 5 joueurs",
        }),
        expect.objectContaining({
          kind: "offer",
          role: "price_snapshot",
          priceCents: 500,
          currency: "EUR",
          provenance: expect.objectContaining({
            sourceDocumentRole: "offer",
          }),
          usage: expect.objectContaining({
            displayCandidate: false,
            searchAlias: "none",
            evidence: "weak",
          }),
        }),
      ]),
    );
  });
});

describe("createOkkazeoResolver — fiches ouvertes", () => {
  beforeEach(() => {
    vi.mocked(searchOkkazeoHits).mockReset();
    vi.mocked(fetchOkkazeoGame).mockReset();
  });

  it("lit le slug d'une fiche jeu", () => {
    expect(
      okkazeoGameSlug(
        "https://www.okkazeo.com/jeux/9716/huit-minutes-pour-un-empire",
      ),
    ).toBe("huit-minutes-pour-un-empire");
  });

  it("n'ouvre pas les fiches dont le slug est sans rapport", async () => {
    vi.mocked(searchOkkazeoHits).mockResolvedValue([
      { url: "https://www.okkazeo.com/jeux/9716/huit-minutes-pour-un-empire" },
      {
        url: "https://www.okkazeo.com/jeux/46848/caesar-emparez-vous-de-rome-en-20-minutes",
      },
    ]);

    const result = await createOkkazeoResolver()({
      name: "Zombie - 60 minutes pour vous échapper",
      shelfName: "Escape box",
    });

    expect(result).toBeNull();
    expect(fetchOkkazeoGame).not.toHaveBeenCalled();
  });
});
