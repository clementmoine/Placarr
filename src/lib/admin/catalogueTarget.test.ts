import { describe, expect, it } from "vitest";

import {
  applyCatalogueTarget,
  catalogueKindFromView,
  catalogueTargetFromValue,
  catalogueTargetValue,
} from "./catalogueTarget";

const apply = (search: string, value: string) => {
  const params = new URLSearchParams(search);
  applyCatalogueTarget(params, catalogueTargetFromValue(value));
  return Object.fromEntries(params);
};

describe("cible du Catalogue", () => {
  it("lit la famille dans l'adresse ; une disposition de foil reste des cartes", () => {
    expect(catalogueKindFromView("games")).toBe("games");
    expect(catalogueKindFromView("logos")).toBe("logos");
    expect(catalogueKindFromView("compare")).toBe("tcg");
    expect(catalogueKindFromView(null)).toBe("tcg");
  });

  it("garde un identifiant qui contient deux-points", () => {
    const target = { kind: "games", id: "a:b" } as const;
    expect(catalogueTargetFromValue(catalogueTargetValue(target))).toEqual(
      target,
    );
  });

  it("passe des cartes aux jeux sans traîner les réglages des foils", () => {
    expect(
      apply(
        "tab=catalogue&pack=pokemon&view=compare&pair=simey&material=X&scope=foils",
        "games:launchbox",
      ),
    ).toEqual({ tab: "catalogue", view: "games", pack: "launchbox" });
  });

  it("ouvre les logos, puis revient aux cartes", () => {
    expect(apply("tab=catalogue&pack=pokemon", "logos:")).toEqual({
      tab: "catalogue",
      view: "logos",
    });
    expect(apply("tab=catalogue&view=logos", "tcg:pokemon")).toMatchObject({
      tab: "catalogue",
      pack: "pokemon",
    });
    expect(apply("tab=catalogue&view=logos", "tcg:pokemon").view).toBe(
      undefined,
    );
  });

  it("garde la disposition des foils d'un jeu de cartes à l'autre", () => {
    expect(apply("view=focus&pack=pokemon", "tcg:lorcana").view).toBe("focus");
  });
});
