import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
import axios from "axios";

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

  it("désigne les identifiants quand eBay les refuse", async () => {
    mockedPost.mockResolvedValue(refusal(401, "invalid_client"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(getEbayCatalogAccessToken(credentials)).resolves.toBeNull();

    expect(String(warn.mock.calls[0]?.[0])).toContain("EBAY_CLIENT_SECRET");
    warn.mockRestore();
  });
});
