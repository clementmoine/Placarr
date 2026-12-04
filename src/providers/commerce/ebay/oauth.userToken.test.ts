import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
import axios from "axios";

vi.mock("./userTokenStore", () => ({
  readEbayUserRefreshToken: vi.fn(),
  writeEbayUserLink: vi.fn(),
}));
import { readEbayUserRefreshToken, writeEbayUserLink } from "./userTokenStore";

import { resetHostLimiterForTests } from "@/lib/http/hostLimiter";

import {
  ebayUserConsentUrl,
  exchangeEbayAuthorizationCode,
  getEbayCatalogAccessToken,
  resetEbayTokenCache,
} from "./oauth";

const mockedPost = vi.mocked(axios.post);
const mockedRead = vi.mocked(readEbayUserRefreshToken);
const mockedWrite = vi.mocked(writeEbayUserLink);
const credentials = { clientId: "app-id", clientSecret: "secret" };

function postedBody(call: number): URLSearchParams {
  return new URLSearchParams(String(mockedPost.mock.calls[call]?.[1]));
}

describe("jeton utilisateur eBay", () => {
  beforeEach(() => {
    mockedPost.mockReset();
    mockedRead.mockReset();
    mockedWrite.mockReset();
    resetEbayTokenCache();
    resetHostLimiterForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renouvelle le jeton catalogue avec le jeton de renouvellement enregistré", async () => {
    mockedRead.mockResolvedValue("refresh-123");
    mockedPost.mockResolvedValue({
      status: 200,
      data: { access_token: "user-token", expires_in: 7200 },
    } as never);

    await expect(getEbayCatalogAccessToken(credentials)).resolves.toBe(
      "user-token",
    );

    const body = postedBody(0);
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("refresh-123");
    expect(body.get("scope")).toContain("commerce.catalog.readonly");
    expect(mockedPost).toHaveBeenCalledTimes(1);
  });

  it("garde le jeton utilisateur en mémoire jusqu'à son expiration", async () => {
    mockedRead.mockResolvedValue("refresh-123");
    mockedPost.mockResolvedValue({
      status: 200,
      data: { access_token: "user-token", expires_in: 7200 },
    } as never);

    await getEbayCatalogAccessToken(credentials);
    await getEbayCatalogAccessToken(credentials);

    expect(mockedPost).toHaveBeenCalledTimes(1);
    expect(mockedRead).toHaveBeenCalledTimes(1);
  });

  it("sans compte lié, demande un jeton d'application comme avant", async () => {
    mockedRead.mockResolvedValue(null);
    mockedPost.mockResolvedValue({
      status: 200,
      data: { access_token: "app-token", expires_in: 7200 },
    } as never);

    await expect(getEbayCatalogAccessToken(credentials)).resolves.toBe(
      "app-token",
    );
    expect(postedBody(0).get("grant_type")).toBe("client_credentials");
  });

  it("un jeton de renouvellement révoqué renvoie vers l'admin", async () => {
    mockedRead.mockResolvedValue("refresh-expired");
    mockedPost.mockResolvedValue({
      status: 400,
      data: { error: "invalid_grant" },
    } as never);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(getEbayCatalogAccessToken(credentials)).resolves.toBeNull();

    expect(
      warn.mock.calls.some((call) =>
        String(call[0]).includes("relier le compte"),
      ),
    ).toBe(true);
  });

  it("échange le code de consentement et enregistre le jeton de renouvellement", async () => {
    mockedPost.mockResolvedValue({
      status: 200,
      data: {
        access_token: "user-token",
        expires_in: 7200,
        refresh_token: "refresh-new",
        refresh_token_expires_in: 47_304_000,
      },
    } as never);

    const result = await exchangeEbayAuthorizationCode(
      credentials,
      "v^1.1#code",
      "My-RuName",
    );

    const body = postedBody(0);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("v^1.1#code");
    expect(body.get("redirect_uri")).toBe("My-RuName");
    expect(mockedWrite).toHaveBeenCalledWith({
      refreshToken: "refresh-new",
      expiresAt: expect.any(String),
      ruName: "My-RuName",
    });
    expect(result?.refreshTokenExpiresAt).toBeInstanceOf(Date);
    await expect(getEbayCatalogAccessToken(credentials)).resolves.toBe(
      "user-token",
    );
  });

  it("construit l'adresse de consentement avec les scopes Browse et Catalog", () => {
    const url = new URL(ebayUserConsentUrl("app-id", "My-RuName"));
    expect(url.origin).toBe("https://auth.ebay.com");
    expect(url.searchParams.get("client_id")).toBe("app-id");
    expect(url.searchParams.get("redirect_uri")).toBe("My-RuName");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toContain(
      "commerce.catalog.readonly",
    );
  });
});
