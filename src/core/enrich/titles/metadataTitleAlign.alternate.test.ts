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

  // 2026-12-20 : Volleyball (étagère « Atari 2600 ») prenait la description
  // et l'alias d'une boutique qui vendait la « Console Atari 2600+ ».
  it("refuse un titre qui ne partage avec le nom qualifié que les mots de l'étagère", () => {
    const console2600 = {
      title: "Console Atari 2600+",
      platformKey: "atari2600",
      regionalTitles: [{ region: "fr", text: "Console Atari 2600+" }],
    };
    expect(
      isMetadataTitleAligned(console2600, ["Volleyball"], undefined, {
        shelfType: "games",
        alternateNames: ["Atari 2600 Volleyball", "Volleyball Atari 2600"],
      }),
    ).toBe(false);
  });

  it("garde une série en tête d'étagère (« Unlock! ») qui contient le titre", () => {
    expect(
      isMetadataTitleAligned(
        { title: "Unlock! Short Adventures : Le réveil de la momie" },
        ["Short Adventures : Le réveil de la momie"],
        undefined,
        {
          shelfType: "boardgames",
          alternateNames: [
            "Unlock! Short Adventures : Le réveil de la momie",
            "Short Adventures : Le réveil de la momie Unlock!",
          ],
        },
      ),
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

describe("isMetadataTitleAligned — « & » d'un titre n'est pas un lot", () => {
  it("refuse le jeu d'été pour Mario & Sonic aux Jeux Olympiques d'Hiver", () => {
    const winter = ["Mario & Sonic aux Jeux Olympiques D’Hiver"];
    // Le titre anglais du jeu d'été passe encore par la tolérance FR↔EN
    // (bilateral_unexplained) : limite suivie au backlog.
    for (const title of ["Mario & Sonic Aux Jeux Olympiques"]) {
      expect(
        isMetadataTitleAligned({ title }, winter, undefined, {
          shelfType: "games",
        }),
      ).toBe(false);
    }
    expect(
      isMetadataTitleAligned(
        { title: "Mario & Sonic aux Jeux Olympiques d'Hiver" },
        winter,
        undefined,
        { shelfType: "games" },
      ),
    ).toBe(true);
  });
});

describe("isMetadataTitleAligned — mot d'identité manquant au titre trouvé", () => {
  it("refuse « Olympic Games » pour « Olympic Winter Games »", () => {
    expect(
      isMetadataTitleAligned(
        { title: "Mario and Sonic at the Olympic Games" },
        ["Mario & Sonic at the Olympic Winter Games"],
        undefined,
        { shelfType: "games" },
      ),
    ).toBe(false);
  });

  it("garde un numéro ou une franchise en tête absents du titre trouvé", () => {
    expect(
      isMetadataTitleAligned({ title: "007: Nightfire" }, [
        "James Bond 007 Nightfire",
      ]),
    ).toBe(true);
    expect(
      isMetadataTitleAligned({ title: "Borderlands [Game of the Year]" }, [
        "Borderlands 1 - Game of the Year edition",
      ]),
    ).toBe(true);
  });
});
