import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";

import { isHttpStatus, pageQueryFailure } from "./queryFailure";

const httpError = (status: number) =>
  new AxiosError("fail", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: null,
  });

describe("pageQueryFailure", () => {
  it("garde la page affichée quand un rafraîchissement échoue après coup", () => {
    expect(
      pageQueryFailure({ settled: true, hasData: true, error: httpError(500) }),
    ).toBeNull();
  });

  it("dit introuvable seulement quand le serveur répond 404 ou 403", () => {
    for (const status of [404, 403]) {
      expect(
        pageQueryFailure({
          settled: true,
          hasData: false,
          error: httpError(status),
        }),
      ).toBe("notFound");
    }
  });

  it("propose de réessayer après un échec serveur ou réseau", () => {
    expect(
      pageQueryFailure({
        settled: true,
        hasData: false,
        error: httpError(500),
      }),
    ).toBe("failed");
    expect(
      pageQueryFailure({
        settled: true,
        hasData: false,
        error: new Error("Network Error"),
      }),
    ).toBe("failed");
  });

  it("dit introuvable quand la réponse arrive vide, et rien pendant le chargement", () => {
    expect(
      pageQueryFailure({ settled: true, hasData: false, error: null }),
    ).toBe("notFound");
    expect(
      pageQueryFailure({ settled: false, hasData: false, error: null }),
    ).toBeNull();
  });
});

describe("isHttpStatus", () => {
  it("lit le statut d'une réponse axios", () => {
    expect(isHttpStatus(httpError(404), 404)).toBe(true);
    expect(isHttpStatus(httpError(500), 404)).toBe(false);
    expect(isHttpStatus(new Error("x"), 404)).toBe(false);
  });
});
