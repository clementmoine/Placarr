import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ httpGet: vi.fn() }));

vi.mock("@/lib/http/httpClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/httpClient")>()),
  httpGet: h.httpGet,
}));

import { mobygamesModule } from "./index";
import {
  resetMobyGamesQuotaBlockForTests,
  markMobyGamesQuotaHit,
} from "./quota";

afterEach(() => {
  vi.unstubAllEnvs();
  resetMobyGamesQuotaBlockForTests();
  h.httpGet.mockReset();
});

describe("mobygamesModule", () => {
  it("declares a paid key read from MOBYGAMES_API_KEY", () => {
    expect(mobygamesModule.info.auth).toEqual({
      kind: "key",
      env: ["MOBYGAMES_API_KEY"],
      free: false,
    });
  });

  it("is blocked, without any request, when the key is missing", async () => {
    vi.stubEnv("MOBYGAMES_API_KEY", "");
    const probe = await mobygamesModule.runMappingProbe?.();
    expect(probe?.statusHint).toBe("blocked");
    expect(probe?.reason).toContain("MOBYGAMES_API_KEY");

    const health = await mobygamesModule.healthCheck?.run();
    expect(health?.status).toBe("unconfigured");
    expect(h.httpGet).not.toHaveBeenCalled();
  });

  it("reads the key at call time, not at import", async () => {
    vi.stubEnv("MOBYGAMES_API_KEY", "late-key");
    h.httpGet.mockResolvedValue({ status: 200, data: { genres: [] } });
    const health = await mobygamesModule.healthCheck?.run();
    expect(health?.status).toBe("up");
    expect(h.httpGet.mock.calls[0][1].params).toEqual({ api_key: "late-key" });
  });

  it("is blocked while the quota cooldown is active", async () => {
    markMobyGamesQuotaHit();
    const probe = await mobygamesModule.runMappingProbe?.();
    expect(probe?.statusHint).toBe("blocked");
    expect(probe?.reason).toContain("quota exceeded");
  });
});
