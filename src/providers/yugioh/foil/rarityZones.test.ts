import { describe, expect, it } from "vitest";

import { RARITY_FOILS, rarityFoil, rarityZones } from "./rarityZones";

const zones = (rarity: string, set = "xxxx", date: string | null = null) => {
  const zone = rarityZones(rarity, set, date);
  return zone && { lit: [...zone.lit].sort(), matte: zone.matte ?? [] };
};

describe("zones de foil par rareté", () => {
  it("cite la révision lue pour chaque rareté", () => {
    for (const foil of RARITY_FOILS) {
      expect(foil.source, foil.id).toMatch(
        /^https:\/\/yugipedia\.com\/index\.php\?title=[^&]+&oldid=\d+$/,
      );
    }
  });

  it("ne range un libellé que dans une rareté", () => {
    const labels = RARITY_FOILS.flatMap((foil) => foil.labels);
    expect(new Set(labels.map((label) => label.toLowerCase())).size).toBe(
      labels.length,
    );
  });

  it("ajoute l'attribut et les étoiles aux Super et Ultra depuis juillet 2017", () => {
    expect(zones("Super Rare", "drl3", "2016-07-14")!.lit).toEqual(["art"]);
    expect(zones("Super Rare", "bllr", "2017-07-06")!.lit).toEqual([
      "art",
      "attribute",
      "levels",
    ]);
    expect(zones("Ultra Rare", "bllr", "2017-07-06")!.lit).toContain("name");
  });

  it("s'en tient à la première époque quand la date manque", () => {
    expect(zones("Super Rare")!.lit).toEqual(["art"]);
    expect(zones("Ultimate Rare")!.lit).not.toContain("loreBorder");
  });

  it("suit les époques de l'Ultimate", () => {
    const borders = (set: string, date: string) =>
      zones("Ultimate Rare", set, date)!.lit.filter((zone) =>
        ["cardBorder", "loreBorder", "surface"].includes(zone),
      );
    expect(borders("rgbt", "2009-11-17")).toEqual([]);
    expect(borders("drev", "2010-08-17")).toEqual(["cardBorder", "loreBorder"]);
    expect(borders("op06", "2017-12-07")).toEqual(["cardBorder"]);
    // Exceptions que les sources nomment.
    // op30 par Yugipedia, up01 et up02 par Konami : boîte de texte gravée.
    for (const set of ["op30", "up01", "up02"]) {
      expect(borders(set, "2026-04-15"), set).toEqual([
        "cardBorder",
        "loreBorder",
      ]);
    }
    expect(borders("ra02", "2024-05-23")).toEqual(["surface"]);
  });

  it("change la Platinum Secrète selon son produit", () => {
    expect(zones("Platinum Secret Rare", "ct11")!.matte).toContain("attribute");
    expect(zones("Secrète Platinum", "ct12")!.matte).not.toContain("attribute");
    expect(zones("Platinum Secret Rare", "ra01")!.lit).not.toContain("surface");
  });

  it("reconnaît les libellés français", () => {
    expect(rarityFoil("Secrète Rare Quart de Siècle")?.id).toBe(
      "quarter-century-secret",
    );
    expect(rarityFoil("prismatique")?.id).toBe("prismatic-secret");
    expect(rarityFoil("Ultra Rare Violet")?.id).toBe("ultra");
  });

  it("n'invente pas de zone : commune, zone non dite, libellé inconnu", () => {
    for (const label of [
      "Common",
      "Commune",
      "Shatterfoil Rare",
      "Grand Master Rare",
      "Ultra Blasonnée",
      "New",
      "",
    ]) {
      expect(rarityZones(label, "bp03", "2014-08-01"), label).toBeNull();
    }
  });
});
