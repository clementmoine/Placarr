import { describe, expect, it } from "vitest";

import { foilPlan } from "./foilPlan";

const print = {
  rarity: "Ultra Rare",
  setCode: "bllr",
  date: "2017-07-06",
  art: "art.ygoprodeck.webp",
  card: { passcode: "89631139", kind: "normal", level: 8 },
};

describe("masque d'un tirage", () => {
  it("nomme un masque par carte quand le nom brille", () => {
    expect(foilPlan(print)).toMatchObject({
      frame: "standard",
      stars: { count: 8 },
      file: "standard-art_attribute_levels-l8.webp",
      named: "names/89631139-standard-art_attribute_levels-l8.webp",
    });
  });

  it("laisse le nom mat sur un scan", () => {
    const plan = foilPlan({ ...print, art: "art.scanflip.webp" });
    expect(plan).toMatchObject({ named: null });
  });

  it("compte les rangs Xyz depuis la gauche", () => {
    const card = { passcode: "1", kind: "xyz", level: 4 };
    expect(foilPlan({ ...print, card })).toMatchObject({
      stars: { count: 4, fromLeft: true },
      file: "standard-art_attribute_levels-r4.webp",
    });
  });

  it("ne prend pas la classification Lien ni une Magie pour des étoiles", () => {
    for (const kind of ["link", "spell"]) {
      const card = { passcode: "1", kind, level: 4 };
      expect(foilPlan({ ...print, card })).toMatchObject({ stars: null });
    }
  });

  it("laisse mate l'icône d'une Magie, que la source ne cite pas", () => {
    const card = { passcode: "1", kind: "spell", level: null };
    expect(foilPlan({ ...print, card })).toMatchObject({
      file: "standard-art.webp",
    });
  });

  it("allume l'icône d'une Magie quand la source la cite", () => {
    const card = { passcode: "1", kind: "trap", level: null };
    const rarity = "Platinum Secret Rare";
    expect(foilPlan({ ...print, card, rarity, setCode: "ra01" })).toMatchObject(
      { file: "standard-artBorder_loreBorder_spellIcon.webp" },
    );
  });

  it("n'embosse jamais le cadre du texte d'un Pendule en Ultimate", () => {
    const ultimate = {
      ...print,
      rarity: "Ultimate Rare",
      setCode: "nech",
      date: "2014-10-02",
    };
    const card = { passcode: "1", kind: "effect_pendulum", level: 4 };
    expect(foilPlan(ultimate)).toMatchObject({
      file: expect.stringContaining("loreBorder"),
    });
    const plan = foilPlan({ ...ultimate, card });
    expect(plan).toMatchObject({ file: expect.stringContaining("scales") });
    expect(plan).toMatchObject({
      file: expect.not.stringContaining("loreBorder"),
    });
  });

  it("n'a besoin ni du cadre ni de la date quand tout brille", () => {
    expect(
      foilPlan({ ...print, rarity: "Mosaic Rare", date: null, card: null }),
    ).toMatchObject({ file: "surface.webp", named: null });
  });

  it("dit pourquoi une carte reste mate", () => {
    const why = (over: Partial<Parameters<typeof foilPlan>[0]>) =>
      foilPlan({ ...print, ...over });
    expect(why({ rarity: "Common" })).toBe("plain");
    expect(why({ rarity: "Shatterfoil Rare" })).toBe("zone-unattested");
    expect(why({ rarity: "Reprint" })).toBe("rarity-unknown");
    expect(why({ rarity: null })).toBe("rarity-unknown");
    expect(why({ card: null })).toBe("card-unknown");
    expect(why({ art: "art.scanflip.webp", date: null })).toBe("frame-unknown");
    // Une Rare ne brille que par son nom, illisible sur un scan.
    expect(why({ rarity: "Rare", art: "art.ygocards.webp" })).toBe("name-only");
  });
});
