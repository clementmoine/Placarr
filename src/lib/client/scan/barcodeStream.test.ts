import { describe, expect, it, vi } from "vitest";

import { createNdjsonParser, fetchBarcodeProgressive } from "./barcodeStream";

describe("createNdjsonParser", () => {
  it("rassemble les lignes coupées entre deux morceaux", () => {
    const lines: unknown[] = [];
    const parser = createNdjsonParser((line) => lines.push(line));
    parser.push('{"phase":"partial","result":{"displayName":"Ma');
    parser.push('rio"}}\n{"phase":"final","res');
    parser.push('ult":{"displayName":"Mario Kart DS"}}');
    parser.end();
    expect(lines).toEqual([
      { phase: "partial", result: { displayName: "Mario" } },
      { phase: "final", result: { displayName: "Mario Kart DS" } },
    ]);
  });
});

describe("fetchBarcodeProgressive", () => {
  it("publie les provisoires et rend le final", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode('{"phase":"partial","result":{"n":1}}\n'),
        );
        controller.enqueue(
          encoder.encode('{"phase":"final","result":{"n":2}}\n'),
        );
        controller.close();
      },
    });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(body, { status: 200 }));
    const partials: unknown[] = [];
    const final = await fetchBarcodeProgressive(
      new URLSearchParams({ q: "0045496462321" }),
      (partial) => partials.push(partial),
    );
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/barcode?q=0045496462321&stream=1",
    );
    expect(partials).toEqual([{ n: 1 }]);
    expect(final).toEqual({ n: 2 });
    fetchMock.mockRestore();
  });

  it("échoue si le serveur signale une erreur", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response('{"phase":"error","error":"boom"}\n', { status: 200 }),
      );
    await expect(
      fetchBarcodeProgressive(new URLSearchParams({ q: "1" }), () => {}),
    ).rejects.toThrow("boom");
    fetchMock.mockRestore();
  });
});
