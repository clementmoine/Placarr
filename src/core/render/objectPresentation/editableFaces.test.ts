import { describe, expect, it } from "vitest";

import {
  editableFaceTabs,
  editingSupport,
} from "@/core/render/objectPresentation/editableFaces";
import { SUPPORTS } from "@/core/render/objectPresentation/supports";

const none = { back: false, spine: false, end: false };

describe("onglets de l'édition générés depuis les faces du support (étape 6)", () => {
  it("un tirage de carte n'a pas d'onglet Dos : son dos est celui du jeu", () => {
    expect(
      editableFaceTabs({
        shelfType: "tcg",
        condition: "used",
        isCard: true,
        known: { back: true, spine: false, end: false },
      }),
    ).toEqual([]);
  });

  it("le support édité suit la règle de la description", () => {
    expect(
      editingSupport({
        shelfType: "games",
        condition: "loose",
        platformKey: "gb",
      }),
    ).toBe("cartridge");
    expect(
      editingSupport({
        shelfType: "games",
        condition: "loose",
        platformKey: "ps2",
      }),
    ).toBe("disc");
    expect(editingSupport({ shelfType: "books", condition: "used" })).toBe(
      "book",
    );
    expect(editingSupport({ shelfType: "games", condition: "used" })).toBe(
      "case",
    );
    expect(editingSupport({ shelfType: "tcg", condition: "used" })).toBe(
      "flat",
    );
  });

  it("un livre propose Dos, Tranche et Tranche haute, même sans image trouvée", () => {
    expect(
      editableFaceTabs({ shelfType: "books", condition: "used", known: none }),
    ).toEqual(["back", "spine", "top"]);
  });

  it("un jeu ou un film complet : Dos et Tranche ; un album : Dos", () => {
    for (const shelfType of ["games", "movies"])
      expect(
        editableFaceTabs({ shelfType, condition: "used", known: none }),
      ).toEqual(["back", "spine"]);
    expect(
      editableFaceTabs({ shelfType: "musics", condition: "used", known: none }),
    ).toEqual(["back"]);
  });

  it("ailleurs, Dos et Tranche n'apparaissent qu'avec une image connue", () => {
    expect(
      editableFaceTabs({
        shelfType: "boardgames",
        condition: "new",
        known: none,
      }),
    ).toEqual([]);
    expect(
      editableFaceTabs({
        shelfType: "boardgames",
        condition: "new",
        known: { ...none, back: true },
      }),
    ).toEqual(["back"]);
  });

  it("une cartouche loose : le dessus, quand son modèle a une étiquette de tranche", () => {
    expect(
      editableFaceTabs({
        shelfType: "games",
        condition: "loose",
        platformKey: "gb",
        known: none,
        cartridgeHasEndLabel: true,
      }),
    ).toEqual(["end"]);
    expect(
      editableFaceTabs({
        shelfType: "games",
        condition: "loose",
        platformKey: "gb",
        known: { back: true, spine: true, end: false },
        cartridgeHasEndLabel: false,
      }),
    ).toEqual([]);
  });

  it("garde : un onglet n'est jamais une face que le support n'a pas", () => {
    const cases = [
      { shelfType: "games", condition: "loose", platformKey: "gb" },
      { shelfType: "games", condition: "loose", platformKey: "ps2" },
      { shelfType: "books", condition: "used" },
      { shelfType: "games", condition: "used" },
      { shelfType: "tcg", condition: "used" },
    ];
    for (const base of cases) {
      const input = {
        ...base,
        known: { back: true, spine: true, end: true },
        cartridgeHasEndLabel: true,
      };
      const support = editingSupport(input);
      for (const tab of editableFaceTabs(input)) {
        expect(SUPPORTS[support].editable ?? []).toContain(tab);
        expect(SUPPORTS[support].faces[tab]).toBeDefined();
      }
    }
  });
});
