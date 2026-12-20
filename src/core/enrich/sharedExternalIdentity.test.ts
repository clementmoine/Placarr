import { describe, expect, it } from "vitest";

import {
  foldExternalIds,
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

describe("foldExternalIds", () => {
  it("garde la première valeur connue de chaque clé, la base d'abord", () => {
    expect(
      foldExternalIds({ imdb: "tt1", gtin: null }, [
        { externalIds: { imdb: "tt2", gtin: "0123" } },
        null,
        { externalIds: null },
        { externalIds: { gtin: "9999", igdb: "42", empty: "" } },
      ]),
    ).toEqual({ imdb: "tt1", gtin: "0123", igdb: "42" });
  });

  it("ne modifie pas la base", () => {
    const base = { imdb: "tt1" };
    foldExternalIds(base, [{ externalIds: { igdb: "42" } }]);
    expect(base).toEqual({ imdb: "tt1" });
  });

  it("rend un objet vide sans base ni résultat", () => {
    expect(foldExternalIds(undefined, [])).toEqual({});
  });
});
