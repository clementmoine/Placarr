import { describe, expect, it } from "vitest";

import { isMetadataTitleAligned } from "./metadataTitleAlign";

describe("isMetadataTitleAligned — noms de repli jugés seuls", () => {
  it("accepte un titre qui ne s'aligne que sur le nom qualifié par l'étagère", () => {
    const blu = { title: "Là-haut [Blu-ray]" };
    expect(isMetadataTitleAligned(blu, ["Là-haut"])).toBe(false);
    expect(
      isMetadataTitleAligned(blu, ["Là-haut"], undefined, {
        alternateNames: ["Blu-ray Là-haut", "Là-haut Blu-ray"],
      }),
    ).toBe(true);
  });

  it("un nom de repli ne fait jamais rejeter ce que les noms principaux acceptent", () => {
    const game = {
      title: "Assassin's Creed Valhalla DLC Aube du Ragnarok sur PS4",
      platformKey: "ps4",
    };
    const names = ["Assassin's Creed Valhalla l'Aube du Ragnarok"];
    const alone = isMetadataTitleAligned(game, names, undefined, {
      shelfType: "games",
    });
    const withAlternate = isMetadataTitleAligned(game, names, undefined, {
      shelfType: "games",
      alternateNames: [
        "PlayStation 4 Assassin's Creed Valhalla l'Aube du Ragnarok",
      ],
    });
    if (alone) expect(withAlternate).toBe(true);
  });
});
