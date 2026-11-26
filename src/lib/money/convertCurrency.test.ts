import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { AxiosHeaders } from "axios";

vi.mock("@/lib/http/httpClient", () => ({
  httpGet: vi.fn(),
}));

import { httpGet } from "@/lib/http/httpClient";

import {
  convertCents,
  DISPLAY_CURRENCY,
  fetchCurrencyRate,
  isDisplayCurrency,
  normalizeCurrencyCode,
  resetCurrencyRateCache,
} from "./convertCurrency";

describe("normalizeCurrencyCode", () => {
  it("defaults blank currency to the display currency", () => {
    expect(normalizeCurrencyCode(null)).toBe(DISPLAY_CURRENCY);
    expect(normalizeCurrencyCode("usd")).toBe("USD");
  });

  it("recognises display currency", () => {
    expect(isDisplayCurrency(undefined)).toBe(true);
    expect(isDisplayCurrency("USD")).toBe(false);
  });
});

describe("fetchCurrencyRate / convertCents", () => {
  const mockedHttpGet = vi.mocked(httpGet);

  beforeEach(() => {
    resetCurrencyRateCache();
    mockedHttpGet.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 1 when from and to match", async () => {
    expect(await fetchCurrencyRate("EUR", "EUR")).toBe(1);
    expect(mockedHttpGet).not.toHaveBeenCalled();
  });

  it("converts cents with a fetched rate", async () => {
    mockedHttpGet.mockResolvedValue({
      status: 200,
      statusText: "OK",
      data: { rates: { EUR: 0.5 } },
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
    });
    expect(await convertCents(1000, "USD", "EUR")).toBe(500);
    expect(mockedHttpGet).toHaveBeenCalledTimes(1);
    // Cached — second call does not hit the network.
    expect(await convertCents(2000, "USD", "EUR")).toBe(1000);
    expect(mockedHttpGet).toHaveBeenCalledTimes(1);
  });

  it("returns null when the feed fails", async () => {
    mockedHttpGet.mockRejectedValue(new Error("feed unavailable"));
    expect(await convertCents(1000, "USD")).toBeNull();
  });
});
