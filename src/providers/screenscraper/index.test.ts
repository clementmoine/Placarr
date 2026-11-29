import { afterEach, describe, expect, it, vi } from "vitest";

const quotaBlocked = vi.hoisted(() => vi.fn(() => false));
const mockHttpGet = vi.hoisted(() => vi.fn());

vi.mock("./cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./cache")>();
  return {
    ...actual,
    isScreenScraperQuotaBlocked: quotaBlocked,
  };
});

vi.mock("@/lib/http/httpClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/http/httpClient")>();
  return { ...actual, httpGet: mockHttpGet };
});

import { screenscraperModule } from "./index";
import { SCREEN_SCRAPER_ENV_NAMES } from "./env";

describe("screenscraperModule runMappingProbe", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    quotaBlocked.mockReset();
    quotaBlocked.mockReturnValue(false);
  });

  it("returns blocked when credentials are missing", async () => {
    for (const name of SCREEN_SCRAPER_ENV_NAMES) {
      vi.stubEnv(name, "");
    }

    const result = await screenscraperModule.runMappingProbe?.();

    expect(result?.statusHint).toBe("blocked");
    expect(result?.reason).toContain("credentials missing");
  });

  it("returns blocked when the API quota cooldown is active", async () => {
    quotaBlocked.mockReturnValue(true);

    const result = await screenscraperModule.runMappingProbe?.();

    expect(result?.statusHint).toBe("blocked");
    expect(result?.reason).toContain("quota exceeded");
  });

  it("reports plain-text API credential refusals as down", async () => {
    vi.stubEnv("SCREENSCRAPER_DEV_PSEUDO", "dev-pseudo");
    vi.stubEnv("SCREENSCRAPER_PASSWORD", "dev-pass");
    mockHttpGet.mockResolvedValue({
      status: 200,
      data: "Erreur de login : Vérifier vos identifiants développeur !",
    });

    const result = await screenscraperModule.healthCheck?.run();

    expect(result?.status).toBe("down");
    expect(result?.error).toContain("identifiants développeur");
  });
});
