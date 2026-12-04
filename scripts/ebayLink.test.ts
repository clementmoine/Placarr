import { describe, expect, it } from "vitest";

import { authorizationCodeFrom } from "./ebayLink";

describe("authorizationCodeFrom", () => {
  it("lit le code décodé dans l'URL de retour d'eBay", () => {
    expect(
      authorizationCodeFrom(
        "https://signin.ebay.com/ws/eBayISAPI.dll?ThirdPartyAuthSucessFailure&isAuthSuccessful=true&code=v%5E1.1%23i%5E1&expires_in=299",
      ),
    ).toBe("v^1.1#i^1");
  });

  it("prend une valeur nue pour le code", () => {
    expect(authorizationCodeFrom("v^1.1#i^1")).toBe("v^1.1#i^1");
  });

  it("rend null sans code dans l'URL", () => {
    expect(
      authorizationCodeFrom("https://signin.ebay.com/?isAuthSuccessful=false"),
    ).toBeNull();
  });
});
