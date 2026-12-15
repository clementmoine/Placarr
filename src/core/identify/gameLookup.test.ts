import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildGameLookupContext,
  enrichGameBarcodeLookups,
  pickMovieTitleFromListings,
  type GameLookupInputs,
} from "@/core/identify/gameLookup";
import type { GameBarcodeEnrichmentDeps } from "@/types/providerModule";

const BARCODE = "0045496365226";

function makeInputs(
  overrides: Partial<GameLookupInputs> = {},
): GameLookupInputs {
  return {
    pc: null,
    sd: null,
    ice: null,
    catalogTitleHint: null,
    listingGroups: [],
    contextPlatformKey: null,
    ...overrides,
  };
}

function makeDeps(): GameBarcodeEnrichmentDeps & {
  fetchReferencePriceByBarcode: ReturnType<typeof vi.fn>;
  fetchGameMediaByBarcode: ReturnType<typeof vi.fn>;
} {
  return {
    fetchReferencePriceByBarcode: vi.fn(async () => null),
    fetchGameMediaByBarcode: vi.fn(async () => null),
  };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("enrichGameBarcodeLookups", () => {
  it("skips expensive game databases when no platform signal exists", async () => {
    const enrichmentDeps = makeDeps();
    const result = await enrichGameBarcodeLookups({
      cleanedBarcode: BARCODE,
      contextPlatformKey: null,
      pc: null,
      searchLabel: "generic",
      enrichmentDeps,
      inputs: makeInputs({
        listingGroups: [[{ name: "Mille Sabords Gigamic" }]],
      }),
    });

    expect(result).toEqual({ pc: null, ss: null });
    expect(enrichmentDeps.fetchReferencePriceByBarcode).not.toHaveBeenCalled();
    expect(enrichmentDeps.fetchGameMediaByBarcode).not.toHaveBeenCalled();
  });

  it("queries game databases when listings expose a platform signal", async () => {
    const enrichmentDeps = makeDeps();
    await enrichGameBarcodeLookups({
      cleanedBarcode: BARCODE,
      contextPlatformKey: null,
      pc: null,
      searchLabel: "generic",
      enrichmentDeps,
      inputs: makeInputs({
        listingGroups: [[{ name: "Mario Kart Wii" }]],
      }),
    });

    expect(enrichmentDeps.fetchReferencePriceByBarcode).toHaveBeenCalledWith(
      BARCODE,
      "Mario Kart Wii",
      "wii",
      true,
      false,
    );
    expect(enrichmentDeps.fetchGameMediaByBarcode).toHaveBeenCalledWith(
      "Mario Kart Wii",
      BARCODE,
      "wii",
    );
  });

  it("uses the shelf platform hint only when barcode sources expose no platform", async () => {
    const enrichmentDeps = makeDeps();
    await enrichGameBarcodeLookups({
      cleanedBarcode: BARCODE,
      contextPlatformKey: "xbox",
      pc: null,
      searchLabel: "games",
      enrichmentDeps,
      inputs: makeInputs({
        listingGroups: [[{ name: "Halo Combat Evolved" }]],
        contextPlatformKey: "xbox",
      }),
    });

    expect(enrichmentDeps.fetchGameMediaByBarcode).toHaveBeenCalledWith(
      "Halo Combat Evolved",
      BARCODE,
      "xbox",
    );
  });

  it("lets barcode platform evidence beat the shelf platform hint", async () => {
    const enrichmentDeps = makeDeps();
    await enrichGameBarcodeLookups({
      cleanedBarcode: "3307210117168",
      contextPlatformKey: "xbox",
      pc: null,
      searchLabel: "games",
      enrichmentDeps,
      inputs: makeInputs({
        listingGroups: [[{ name: "Tom Clancy's Ghost Recon - Big Box - PC" }]],
        contextPlatformKey: "xbox",
      }),
    });

    expect(enrichmentDeps.fetchGameMediaByBarcode).toHaveBeenCalledWith(
      "Tom Clancy's Ghost Recon - Big Box - PC",
      "3307210117168",
      "pc",
    );
  });

  it("uses catalog metadata for reference-price fallback when marketplaces are empty", async () => {
    const enrichmentDeps = makeDeps();
    await enrichGameBarcodeLookups({
      cleanedBarcode: BARCODE,
      contextPlatformKey: "wii",
      pc: null,
      searchLabel: "games",
      enrichmentDeps,
      inputs: makeInputs({
        ice: { title: "Mario Kart Wii", platform: "Nintendo Wii" },
        contextPlatformKey: "wii",
      }),
    });

    expect(enrichmentDeps.fetchReferencePriceByBarcode).toHaveBeenCalledWith(
      BARCODE,
      "Mario Kart Wii",
      "wii",
      true,
      false,
    );
  });

  it("uses catalog title hint when catalog platform disagrees with shelf hint", async () => {
    const enrichmentDeps = makeDeps();
    await enrichGameBarcodeLookups({
      cleanedBarcode: "0045496362409",
      contextPlatformKey: "wii",
      pc: null,
      searchLabel: "games",
      enrichmentDeps,
      inputs: makeInputs({
        catalogTitleHint: "The Legend of Zelda: Twilight Princess",
        contextPlatformKey: "wii",
      }),
    });

    expect(enrichmentDeps.fetchReferencePriceByBarcode).toHaveBeenCalledWith(
      "0045496362409",
      "The Legend of Zelda: Twilight Princess",
      "wii",
      true,
      false,
    );
  });
});

describe("titre de repli : l'accord des annonces, pas un ordre de sources", () => {
  const NOISY = "LA COULEUR DES SENTIMENTS Jessica CHASTAIN Viola DAVIS DVD";
  const CLEAN = "La Couleur des sentiments";

  it("retient le titre que les annonces corroborent, où qu'il soit rangé", () => {
    const first = buildGameLookupContext(
      makeInputs({
        listingGroups: [
          [{ name: NOISY }],
          [{ name: CLEAN }],
          [{ name: CLEAN }],
        ],
      }),
    );
    const last = buildGameLookupContext(
      makeInputs({
        listingGroups: [
          [{ name: CLEAN }],
          [{ name: CLEAN }],
          [{ name: NOISY }],
        ],
      }),
    );

    expect(first.gameTitle).toBe(CLEAN);
    expect(last.gameTitle).toBe(CLEAN);
  });

  it("garde l'unique annonce quand il n'y en a qu'une", () => {
    const context = buildGameLookupContext(
      makeInputs({ listingGroups: [[{ name: "Halo Combat Evolved" }]] }),
    );
    expect(context.gameTitle).toBe("Halo Combat Evolved");
  });

  it("une fiche de référence passe toujours avant les annonces", () => {
    const context = buildGameLookupContext(
      makeInputs({
        pc: { title: "Mario Kart Wii", platform: "Wii" },
        listingGroups: [[{ name: "lot jeux wii mario kart + volant" }]],
      }),
    );
    expect(context.gameTitle).toBe("Mario Kart Wii");
  });

  it("chaque source d'annonces compte pour une voix dans le choix de plateforme", () => {
    const context = buildGameLookupContext(
      makeInputs({
        listingGroups: [
          [{ name: "Mario Kart Wii" }, { name: "Mario Kart Wii PAL" }],
          [{ name: "Mario Kart Wii" }],
        ],
      }),
    );
    const voices = new Set(
      context.platformSignals.map((signal) => signal.providerKey),
    );
    expect(voices.size).toBe(2);
    expect(new Set(context.platformSignals.map((s) => s.weight)).size).toBe(1);
  });

  it("films : même accord, sans source préférée", () => {
    expect(
      pickMovieTitleFromListings([
        [{ name: "Anastasia Don Bluth •" }],
        [{ name: "Anastasia" }],
      ]),
    ).toBe("Anastasia");
    expect(pickMovieTitleFromListings([])).toBe("");
  });
});
