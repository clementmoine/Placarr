import { describe, expect, it } from "vitest";

import {
  newSharedExternalIds,
  sharesExternalIdentity,
} from "./sharedExternalIdentity";

describe("sharesExternalIdentity", () => {
  it("reconnaît le même objet par un identifiant commun", () => {
    expect(
      sharesExternalIdentity({ externalIds: { productCode: "YHZP" } }, [
        { externalIds: { productCode: "yhzp", other: "1" } },
      ]),
    ).toBe(true);
  });

  it("ne relie pas deux valeurs différentes ni des clés différentes", () => {
    expect(
      sharesExternalIdentity({ externalIds: { productCode: "YHZP" } }, [
        { externalIds: { productCode: "AHZP" } },
        { externalIds: { otherKey: "YHZP" } },
      ]),
    ).toBe(false);
    expect(sharesExternalIdentity({}, [{ externalIds: { a: "1" } }])).toBe(
      false,
    );
  });
});

describe("newSharedExternalIds", () => {
  it("ignore l'identifiant propre à la source et ce qui est déjà connu", () => {
    expect(
      newSharedExternalIds(
        "source-a",
        {
          externalIds: {
            "source-a": "42",
            productCode: "YHZP",
            imdb: "tt1",
          },
        },
        { imdb: "tt1" },
      ),
    ).toEqual(["productCode"]);
  });
});
