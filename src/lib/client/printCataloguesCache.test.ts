import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { printCatalogueQueryOptions } from "./printCataloguesCache";

const catalogues = [{ id: "pokemon", label: "Pokémon" }];

function catalogueResponse(rows = catalogues): Response {
  return Response.json({ catalogues: rows });
}

describe("printCatalogueQueryOptions", () => {
  const client = new QueryClient();

  afterEach(() => {
    client.clear();
    vi.unstubAllGlobals();
  });

  it("reuses the tree warmed by the shelf when the picker opens", async () => {
    const fetch = vi.fn(async () => catalogueResponse());
    vi.stubGlobal("fetch", fetch);

    await client.prefetchQuery(printCatalogueQueryOptions("tcg"));

    expect(
      await client.fetchQuery(printCatalogueQueryOptions("tcg", null)),
    ).toEqual(catalogues);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/api/prints?type=tcg",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("isolates each language and reuses an empty catalogue during its freshness window", async () => {
    const fetch = vi.fn(async (_url: string) => catalogueResponse([]));
    vi.stubGlobal("fetch", fetch);

    await client.fetchQuery(printCatalogueQueryOptions("tcg", " FR "));
    await client.fetchQuery(printCatalogueQueryOptions("tcg", "fr"));
    await client.fetchQuery(printCatalogueQueryOptions("tcg", "ja"));

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/prints?type=tcg&language=fr",
      "/api/prints?type=tcg&language=ja",
    ]);
  });

  it("keeps a shared request alive when the picker closes before the shelf", async () => {
    const response = Promise.withResolvers<Response>();
    const fetch = vi.fn((_url: string, init?: RequestInit) => {
      init?.signal?.addEventListener(
        "abort",
        () => response.reject(init.signal?.reason),
        { once: true },
      );
      return response.promise;
    });
    vi.stubGlobal("fetch", fetch);
    const options = printCatalogueQueryOptions("tcg");
    const shelf = new QueryObserver(client, {
      ...options,
      notifyOnChangeProps: [],
    });
    const picker = new QueryObserver(client, options);
    const releaseShelf = shelf.subscribe(() => {});
    const closePicker = picker.subscribe(() => {});

    try {
      expect(fetch).toHaveBeenCalledTimes(1);
      closePicker();
      expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(false);

      response.resolve(catalogueResponse());
      expect(await client.fetchQuery(options)).toEqual(catalogues);
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      closePicker();
      releaseShelf();
    }
  });

  it("cancels the transport once the last observer leaves", () => {
    const fetch = vi.fn(
      (_url: string, _init?: RequestInit) => new Promise<Response>(() => {}),
    );
    vi.stubGlobal("fetch", fetch);
    const observer = new QueryObserver(
      client,
      printCatalogueQueryOptions("tcg", "ja"),
    );
    const closePicker = observer.subscribe(() => {});

    expect(fetch).toHaveBeenCalledTimes(1);
    closePicker();
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
