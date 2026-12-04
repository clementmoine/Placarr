import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./userTokenStore", () => ({
  readEbayUserRefreshToken: vi.fn(async () => null),
  writeEbayUserRefreshToken: vi.fn(),
}));

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
import axios from "axios";

import { resetHostLimiterForTests } from "@/lib/http/hostLimiter";

import { getEbayCatalogAccessToken, resetEbayTokenCache } from "./oauth";

const mockedPost = vi.mocked(axios.post);
const credentials = { clientId: "id", clientSecret: "secret" };

function refusal(status: number, error: string) {
  return { status, data: { error } } as never;
}

describe("eBay OAuth refusé", () => {
  beforeEach(() => {
    mockedPost.mockReset();
    resetEbayTokenCache();
    resetHostLimiterForTests();
  });

  it("désigne l'autorisation manquante quand eBay répond invalid_scope", async () => {
    mockedPost.mockResolvedValue(refusal(400, "invalid_scope"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(getEbayCatalogAccessToken(credentials)).resolves.toBeNull();

    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("invalid_scope");
    expect(message).toContain("commerce.catalog.readonly");
    expect(message).not.toContain("EBAY_CLIENT_SECRET");
    warn.mockRestore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ne redemande pas une autorisation non accordée au bout de 10 min", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    mockedPost.mockResolvedValue(refusal(400, "invalid_scope"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await getEbayCatalogAccessToken(credentials);
    const calls = mockedPost.mock.calls.length;
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    await getEbayCatalogAccessToken(credentials);

    expect(mockedPost.mock.calls.length).toBe(calls);
    warn.mockRestore();
  });

  it("redemande des identifiants refusés au bout de 10 min", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    mockedPost.mockResolvedValue(refusal(401, "invalid_client"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await getEbayCatalogAccessToken(credentials);
    const calls = mockedPost.mock.calls.length;
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    await getEbayCatalogAccessToken(credentials);

    expect(mockedPost.mock.calls.length).toBeGreaterThan(calls);
    warn.mockRestore();
  });

  it("désigne les identifiants quand eBay les refuse", async () => {
    mockedPost.mockResolvedValue(refusal(401, "invalid_client"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(getEbayCatalogAccessToken(credentials)).resolves.toBeNull();

    expect(String(warn.mock.calls[0]?.[0])).toContain("EBAY_CLIENT_SECRET");
    warn.mockRestore();
  });
});
