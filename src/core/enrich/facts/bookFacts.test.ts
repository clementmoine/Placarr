import { describe, expect, it } from "vitest";

import { bookFacts } from "./bookFacts";

describe("bookFacts", () => {
  it("omits missing fields and retains the source’s ordering and evidence", () => {
    const url = "https://example.test/series";
    expect(
      bookFacts("catalog", [
        ["publisher", undefined, { confidence: 0.6, priority: 24 }],
        ["volume", "0", { confidence: 0.64, priority: 28 }],
        ["series", "Série de test", { url, confidence: 0.62, priority: 30 }],
      ]),
    ).toEqual([
      {
        kind: "tag",
        label: "Tome",
        value: "0",
        source: "catalog",
        confidence: 0.64,
        priority: 28,
      },
      {
        kind: "series",
        label: "Série",
        value: "Série de test",
        source: "catalog",
        url,
        confidence: 0.62,
        priority: 30,
      },
    ]);
  });

  it.each([
    ["9782017321675", "ISBN-13"],
    ["2070360024", "ISBN-10"],
    ["3760000000000", "EAN-13"],
  ])("labels %s as %s", (barcode, label) => {
    expect(
      bookFacts("catalog", [
        ["barcode", barcode, { confidence: 0.7, priority: 40 }],
      ]),
    ).toMatchObject([{ kind: "identifier", label, value: barcode }]);
  });
});
