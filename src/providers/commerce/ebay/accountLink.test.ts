import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./userTokenStore", () => ({
  readEbayUserLink: vi.fn(),
}));
vi.mock("./oauth", () => ({
  ebayUserConsentUrl: vi.fn(
    (clientId: string, ruName: string) =>
      `https://auth.ebay.com/oauth2/authorize?client_id=${clientId}&redirect_uri=${ruName}`,
  ),
  exchangeEbayAuthorizationCode: vi.fn(),
  isEbayUserLinkRefused: vi.fn(() => false),
}));

import { readEbayUserLink } from "./userTokenStore";
import { exchangeEbayAuthorizationCode, isEbayUserLinkRefused } from "./oauth";
import { authorizationCodeFrom, ebayAccountLink } from "./accountLink";

const mockedRead = vi.mocked(readEbayUserLink);
const mockedExchange = vi.mocked(exchangeEbayAuthorizationCode);
const mockedRefused = vi.mocked(isEbayUserLinkRefused);

describe("liaison du compte eBay", () => {
  beforeEach(() => {
    process.env.EBAY_CLIENT_ID = "app-id";
    process.env.EBAY_CLIENT_SECRET = "secret";
    delete process.env.EBAY_RUNAME;
    mockedRead.mockReset();
    mockedExchange.mockReset();
    mockedRefused.mockReturnValue(false);
  });

  afterEach(() => {
    delete process.env.EBAY_CLIENT_ID;
    delete process.env.EBAY_CLIENT_SECRET;
    delete process.env.EBAY_RUNAME;
  });

  it("donne la date d'expiration et la page de consentement du compte lié", async () => {
    mockedRead.mockResolvedValue({
      refreshToken: "r",
      expiresAt: "2028-06-04T00:00:00.000Z",
      ruName: "Stored-Ru",
    });
    const status = await ebayAccountLink.status();
    expect(status.linked).toBe(true);
    expect(status.expiresAt).toBe("2028-06-04T00:00:00.000Z");
    expect(status.consentUrl).toContain("redirect_uri=Stored-Ru");
  });

  it("n'est plus lié une fois la date passée ou le jeton refusé", async () => {
    mockedRead.mockResolvedValue({
      refreshToken: "r",
      expiresAt: "2020-01-01T00:00:00.000Z",
      ruName: "Ru",
    });
    expect((await ebayAccountLink.status()).linked).toBe(false);

    mockedRead.mockResolvedValue({
      refreshToken: "r",
      expiresAt: null,
      ruName: "Ru",
    });
    mockedRefused.mockReturnValue(true);
    expect((await ebayAccountLink.status()).linked).toBe(false);
  });

  it("sans RuName ni identifiants, n'offre pas de page de consentement", async () => {
    mockedRead.mockResolvedValue(null);
    expect((await ebayAccountLink.status()).consentUrl).toBeNull();

    process.env.EBAY_RUNAME = "Env-Ru";
    expect((await ebayAccountLink.status()).consentUrl).toContain(
      "redirect_uri=Env-Ru",
    );

    delete process.env.EBAY_CLIENT_ID;
    expect((await ebayAccountLink.status()).consentUrl).toBeNull();
  });

  it("échange le code de l'adresse d'arrivée avec le RuName connu", async () => {
    mockedRead.mockResolvedValue({
      refreshToken: "r",
      expiresAt: null,
      ruName: "Ru",
    });
    mockedExchange.mockResolvedValue({
      refreshTokenExpiresAt: new Date("2028-06-04T00:00:00.000Z"),
    });
    const result = await ebayAccountLink.complete(
      "https://auth2.ebay.com/oauth2/ThirdPartyAuthSucessFailure?isAuthSuccessful=true&code=v%5E1.1%23c&expires_in=299",
    );
    expect(result).toEqual({ ok: true, expiresAt: "2028-06-04T00:00:00.000Z" });
    expect(mockedExchange).toHaveBeenCalledWith(
      { clientId: "app-id", clientSecret: "secret" },
      "v^1.1#c",
      "Ru",
    );
  });

  it("refuse une adresse sans code", async () => {
    mockedRead.mockResolvedValue({
      refreshToken: "r",
      expiresAt: null,
      ruName: "Ru",
    });
    const result = await ebayAccountLink.complete(
      "https://auth2.ebay.com/oauth2/ThirdPartyAuthSucessFailure?error=access_denied",
    );
    expect(result.ok).toBe(false);
    expect(mockedExchange).not.toHaveBeenCalled();
  });
});

describe("authorizationCodeFrom", () => {
  it("lit le code décodé dans l'adresse d'arrivée", () => {
    expect(
      authorizationCodeFrom(
        "https://auth2.ebay.com/x?isAuthSuccessful=true&code=v%5E1.1%23i%5E1",
      ),
    ).toBe("v^1.1#i^1");
  });

  it("prend une valeur nue pour le code", () => {
    expect(authorizationCodeFrom(" v^1.1#i^1 ")).toBe("v^1.1#i^1");
  });

  it("rend null sans code", () => {
    expect(
      authorizationCodeFrom("https://auth2.ebay.com/x?error=1"),
    ).toBeNull();
    expect(authorizationCodeFrom("   ")).toBeNull();
  });
});
