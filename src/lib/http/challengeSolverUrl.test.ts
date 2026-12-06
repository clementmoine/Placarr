import { describe, expect, it } from "vitest";

import { challengeSolverUrl } from "@/lib/http/challengeSolverUrl";

describe("challengeSolverUrl", () => {
  it("lit TRAWL_URL, puis les anciens noms BYPARR_URL et FLARESOLVERR_URL", () => {
    expect(
      challengeSolverUrl({
        TRAWL_URL: " http://127.0.0.1:8192/ ",
        BYPARR_URL: "http://old:8191",
      }),
    ).toBe("http://127.0.0.1:8192");
    expect(challengeSolverUrl({ BYPARR_URL: "http://byparr:8191" })).toBe(
      "http://byparr:8191",
    );
    expect(
      challengeSolverUrl({ FLARESOLVERR_URL: "http://flare:8191//" }),
    ).toBe("http://flare:8191");
  });

  it("null sans solveur configuré", () => {
    expect(challengeSolverUrl({ TRAWL_URL: "  " })).toBeNull();
  });
});
