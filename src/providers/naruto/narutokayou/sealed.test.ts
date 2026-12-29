import { describe, expect, it } from "vitest";
import {
  kayouOfficialModelSlug,
  kayouOfficialSealedDisplayName,
  kayouOfficialSealedKind,
  kayouOfficialSeriesSetCode,
  parseKayouPackagingCounts,
} from "./sealed";

// —— kayouOfficialSealedProducts ——
{
  describe("parseKayouPackagingCounts", () => {
    it("reads cards per pack and packs per box from official specs", () => {
      expect(
        parseKayouPackagingCounts(
          "5 cards per pack; 16 packs per box, including 1 promo card",
        ),
      ).toEqual({ cardsPerPack: 5, packsContained: 16 });
      expect(
        parseKayouPackagingCounts("8 cards/pack; 24 packs/box; 8 boxes/carton"),
      ).toEqual({ cardsPerPack: 8, packsContained: 24 });
    });
  });

  describe("kayouOfficialSeriesSetCode", () => {
    it("suit le numéro imprimé de la majorité des cartes", () => {
      const ids = (...codes: string[]) => ({
        cards: codes.map((idCode) => ({ idCode })),
      });
      // Earth Scroll 3 glisse quatre CR de la série 1 parmi les siennes.
      expect(
        kayouOfficialSeriesSetCode(
          ids("NRI01-CR-001L5", "NREA03-R-001L1", "NREA03-R-002L1"),
        ),
      ).toBe("nrea03");
      expect(kayouOfficialSeriesSetCode(ids("NRV01-SE-001L5"))).toBe("nrv01");
      expect(kayouOfficialSeriesSetCode(ids())).toBeNull();
    });
  });

  describe("kayouOfficialSealedDisplayName", () => {
    it("nomme la section puis la série", () => {
      const series = {
        seriesTypeName: "",
        sectionTitle: "Chapter Jin",
        seriesTitle: "Series 1",
        model: "NR-RDIV-Z001",
      };
      expect(kayouOfficialSealedDisplayName(series)).toBe(
        "Chapter Jin Series 1 (NR-RDIV-Z001)",
      );
    });
  });

  describe("kayouOfficialModelSlug", () => {
    it("normalizes model codes to product slugs", () => {
      expect(kayouOfficialModelSlug("NR-KP-RZSD-LH-001-NA")).toBe(
        "nr-kp-rzsd-lh-001-na",
      );
    });
  });

  describe("kayouOfficialSealedKind", () => {
    it("maps collector boxes and displays", () => {
      expect(
        kayouOfficialSealedKind({
          productName:
            "NARUTO-Smriti Collectible Cards-NINJA AGE-Premium Collector Box-001-NA",
          productSpecs: {},
        }),
      ).toBe("coffret");
      expect(
        kayouOfficialSealedKind({
          productName: "Heaven Scroll",
          productSpecs: { "Packaging Specs": "8 cards/pack; 24 packs/box" },
        }),
      ).toBe("display");
    });
  });
}
