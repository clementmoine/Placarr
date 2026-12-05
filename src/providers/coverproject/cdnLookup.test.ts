import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/assetExists", () => ({ remoteAssetExists: vi.fn() }));

import { remoteAssetExists } from "@/lib/http/assetExists";

import {
  buildCoverProjectCdnCandidates,
  fetchCoverFromCoverProjectCdn,
  resolveCoverProjectPlatformKey,
  slugCoverProjectTitle,
} from "./cdnLookup";

describe("coverproject cdnLookup", () => {
  it("slugifies titles for CDN paths", () => {
    expect(slugCoverProjectTitle("The Legend of Zelda: Skyward Sword")).toBe(
      "thelegendofzeldaskywardsword",
    );
    expect(slugCoverProjectTitle("Mario Kart Wii")).toBe("mariokartwii");
  });

  it("resolves platform keys from RAWG-style names", () => {
    expect(
      resolveCoverProjectPlatformKey(
        "The Legend of Zelda: Skyward Sword",
        "Nintendo Wii",
      ),
    ).toBe("wii");
    expect(
      resolveCoverProjectPlatformKey("Kingdom Hearts", "PlayStation 2"),
    ).toBe("ps2");
  });

  it("builds CDN candidates for Wii titles", () => {
    const candidates = buildCoverProjectCdnCandidates(
      "The Legend of Zelda: Skyward Sword",
      "Nintendo Wii",
    );
    expect(candidates[0]).toBe(
      "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_thelegendofzeldaskywardsword_thumb.jpg",
    );
    expect(candidates).toContain(
      "https://coverproject.sfo2.cdn.digitaloceanspaces.com/nintendo_wii/wii_thelegendofzeldaskywardsword_eu_thumb.jpg",
    );
    // Le CDN ne sert que des `_thumb`.
    expect(candidates.some((url) => url.endsWith("_cover.jpg"))).toBe(false);
  });

  it("essaie les adresses par lots et garde la première trouvée dans l'ordre", async () => {
    const candidates = buildCoverProjectCdnCandidates(
      "The Last Guardian",
      "PlayStation 4",
    );
    const hits = new Set([candidates[6], candidates[5]]);
    let inFlight = 0;
    let maxInFlight = 0;
    vi.mocked(remoteAssetExists).mockImplementation(async (url) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return hits.has(url);
    });

    await expect(
      fetchCoverFromCoverProjectCdn("The Last Guardian", "PlayStation 4"),
    ).resolves.toBe(candidates[5]);
    expect(maxInFlight).toBeGreaterThan(1);
    expect(vi.mocked(remoteAssetExists)).toHaveBeenCalledTimes(8);
  });
});
