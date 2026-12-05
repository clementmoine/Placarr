import { beforeEach, describe, expect, it, vi } from "vitest";

import { METADATA_OBSERVATION_SCHEMA_VERSION } from "@/core/enrich/observations";

vi.mock("./search", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./search")>();
  return { ...actual, fetchCoverFromCoverProjectSite: vi.fn() };
});

vi.mock("./cdnLookup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./cdnLookup")>();
  return {
    ...actual,
    fetchCoverFromCoverProjectCdn: vi.fn(),
  };
});

import { fetchCoverFromCoverProjectCdn } from "./cdnLookup";
import { fetchCoverFromCoverProject, fetchFromCoverProject } from "./resolver";
import {
  coverProjectSearchUrl,
  fetchCoverFromCoverProjectSite,
} from "./search";

const mockedSite = vi.mocked(fetchCoverFromCoverProjectSite);
const mockedFetchCoverFromCoverProjectCdn = vi.mocked(
  fetchCoverFromCoverProjectCdn,
);

beforeEach(() => {
  mockedSite.mockReset();
  mockedFetchCoverFromCoverProjectCdn.mockReset();
});

describe("fetchCoverFromCoverProject", () => {
  it("utilise en priorité le resolver CDN", async () => {
    mockedFetchCoverFromCoverProjectCdn.mockResolvedValue(
      "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_test_cover.jpg",
    );

    const cover = await fetchCoverFromCoverProject(
      "The Legend of Zelda: Skyward Sword",
      "Nintendo Wii",
    );

    expect(cover).toBe(
      "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_test_cover.jpg",
    );
    expect(mockedSite).not.toHaveBeenCalled();
  });

  it("se replie sur la recherche du site si le CDN ne trouve rien", async () => {
    mockedFetchCoverFromCoverProjectCdn.mockResolvedValue(null);
    mockedSite.mockResolvedValue({
      url: "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_skyward_cover.jpg",
      sourceUrl: "https://www.thecoverproject.net/view.php?game_id=1",
      country: "us",
    });

    const cover = await fetchCoverFromCoverProject(
      "The Legend of Zelda: Skyward Sword",
      "Nintendo Wii",
    );

    expect(cover).toBe(
      "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_skyward_cover.jpg",
    );
    expect(mockedSite).toHaveBeenCalledTimes(1);
  });
});

describe("fetchFromCoverProject", () => {
  it("renvoie un metadata observation-first compatible legacy", async () => {
    mockedFetchCoverFromCoverProjectCdn.mockResolvedValue(
      "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_skyward_cover.jpg",
    );

    const metadata = await fetchFromCoverProject(
      "The Legend of Zelda: Skyward Sword",
      "Nintendo Wii",
    );

    expect(metadata).toMatchObject({
      imageUrl:
        "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_skyward_cover.jpg",
      observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
    });
    expect(metadata?.attachments).toEqual([
      {
        type: "cover",
        url: "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_skyward_cover.jpg",
        source: "coverproject",
        role: "eu",
        platformKey: "wii",
      },
    ]);
    expect(metadata?.observations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "image",
          role: "cover_front",
          type: "cover",
          url: "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_skyward_cover.jpg",
          provenance: expect.objectContaining({
            providerId: "coverproject",
            sourceDocumentRole: "reference_record",
            sourceUrl: coverProjectSearchUrl(
              "The Legend of Zelda: Skyward Sword",
            ),
            evidenceSignals: [
              "structured_data",
              "title_match",
              "platform_match",
            ],
          }),
        }),
      ]),
    );
  });

  it("cite la page du jeu et la région de la jaquette trouvée sur le site", async () => {
    mockedFetchCoverFromCoverProjectCdn.mockResolvedValue(null);
    mockedSite.mockResolvedValue({
      url: "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_ds/ds_mariokartds_au_thumb.jpg",
      sourceUrl: "https://www.thecoverproject.net/view.php?game_id=674",
      country: "au",
    });

    const metadata = await fetchFromCoverProject(
      "Mario Kart DS",
      "Nintendo DS",
    );

    expect(metadata?.attachments).toEqual([
      expect.objectContaining({
        url: "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_ds/ds_mariokartds_au_thumb.jpg",
        role: "eu",
      }),
    ]);
    expect(metadata?.observations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "image",
          provenance: expect.objectContaining({
            sourceUrl: "https://www.thecoverproject.net/view.php?game_id=674",
          }),
        }),
      ]),
    );
  });
});
