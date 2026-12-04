import { describe, expect, it } from "vitest";

import { parseEbayUserLink } from "./userTokenStore";

describe("parseEbayUserLink", () => {
  it("lit l'enregistrement JSON", () => {
    expect(
      parseEbayUserLink(
        JSON.stringify({
          refreshToken: "r",
          expiresAt: "2028-06-04T00:00:00.000Z",
          ruName: "Ru",
        }),
      ),
    ).toEqual({
      refreshToken: "r",
      expiresAt: "2028-06-04T00:00:00.000Z",
      ruName: "Ru",
    });
  });

  it("garde un jeton nu des premières liaisons", () => {
    expect(parseEbayUserLink("v^1.1#token")).toEqual({
      refreshToken: "v^1.1#token",
      expiresAt: null,
      ruName: null,
    });
  });

  it("ignore un JSON sans jeton", () => {
    expect(parseEbayUserLink('{"ruName":"Ru"}')).toBeNull();
  });
});
