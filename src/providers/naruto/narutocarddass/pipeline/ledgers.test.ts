import { describe, expect, it } from "vitest";
import type { NarutoPrintRow, NarutoTitleRow } from "../indexStore";
import {
  isColekaPlaceholderName,
  fillNarutoTitlesFromSiblingLocales,
  mergeBrasilUsExclusivesIntoIndex,
  mergeChecklistFrNamesIntoIndex,
  mergeColekaFrNamesIntoIndex,
  mergeCardgameclubItRarities,
  mergeFoundCatalogueLedgers,
  mergeHinokunianJaNamesIntoIndex,
  copyNarutoTitlesOntoGroupedPrints,
  mergeTitleCorrections,
  mergeSlabZJaNamesIntoIndex,
  mergeUserPhysicalCcgIntoIndex,
} from "./ledgers";

// —— mergeAttestedLedgers ——
{
  const ni001: NarutoPrintRow = {
    printKey: "naruto:ni-0001",
    setCode: "s1",
    number: "ni0001",
    cardType: "ni",
    family: "ninja",
  };

  const n1650: NarutoPrintRow = {
    printKey: "naruto:n-1650",
    setCode: "s28",
    number: "n1650",
    cardType: "n",
    family: "ninja",
  };

  describe("isColekaPlaceholderName", () => {
    it("drops Coleka slugs and keeps real names", () => {
      expect(isColekaPlaceholderName("Carte CL-32")).toBe(true);
      expect(isColekaPlaceholderName("Carte NI-255")).toBe(true);
      expect(isColekaPlaceholderName("Uruchai Uchiha")).toBe(false);
      expect(isColekaPlaceholderName("Shikamaru Nara")).toBe(false);
    });
  });

  describe("mergeColekaFrNamesIntoIndex", () => {
    it("skips Coleka S6 phantoms and placeholders; keeps checklist fills", () => {
      const phantomS6: NarutoPrintRow = {
        printKey: "naruto:s6-cl0033",
        setCode: "s6",
        number: "cl0033",
        cardType: "cl",
        family: "client",
      };
      const phantomOnS1: NarutoPrintRow = {
        printKey: "naruto:s1-cl0033",
        setCode: "s1",
        number: "cl0033",
        cardType: "cl",
        family: "client",
      };
      const placeholder: NarutoPrintRow = {
        printKey: "naruto:s6-cl0032",
        setCode: "s6",
        number: "cl0032",
        cardType: "cl",
        family: "client",
      };
      const official: NarutoTitleRow = {
        printKey: "naruto:ni-0001",
        lang: "fr",
        fullName: "Naruto Uzumaki",
      };
      const merged = mergeColekaFrNamesIntoIndex({
        prints: [ni001, phantomS6, phantomOnS1, placeholder],
        titles: [official],
      });
      // CL-033 is Coleka Série 06 only — never printed FR cardboard.
      expect(
        merged.titles.find((t) => t.printKey === "naruto:s6-cl0033"),
      ).toBeUndefined();
      expect(
        merged.titles.find((t) => t.printKey === "naruto:s1-cl0033"),
      ).toBeUndefined();
      expect(
        merged.titles.find((t) => t.printKey === "naruto:s6-cl0032"),
      ).toBeUndefined();
      expect(
        merged.titles.find((t) => t.printKey === "naruto:ni-0001")?.fullName,
      ).toBe("Naruto Uzumaki");
    });

    it("still fills harvested s1–s5 Coleka names by collector number", () => {
      const s1: NarutoPrintRow = {
        printKey: "naruto:s1-ni0001",
        setCode: "s1",
        number: "ni0001",
        cardType: "ni",
        family: "ninja",
      };
      const merged = mergeColekaFrNamesIntoIndex({
        prints: [s1],
        titles: [],
      });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:s1-ni0001"),
      ).toMatchObject({ lang: "fr", fullName: "Naruto Uzumaki" });
    });
  });

  describe("mergeChecklistFrNamesIntoIndex", () => {
    it("fills an unnamed FR print from the printed checklist", () => {
      const merged = mergeChecklistFrNamesIntoIndex({
        prints: [ni001],
        titles: [],
      });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:ni-0001"),
      ).toMatchObject({ lang: "fr", fullName: "Naruto Uzumaki" });
    });
  });

  describe("mergeSlabZJaNamesIntoIndex", () => {
    it("adds attested JA rookies onto existing Carddass prints", () => {
      const merged = mergeSlabZJaNamesIntoIndex({
        prints: [ni001],
        titles: [
          {
            printKey: "naruto:ni-0001",
            lang: "fr",
            fullName: "Naruto Uzumaki",
          },
        ],
      });
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:ni-0001" && t.lang === "ja",
        )?.fullName,
      ).toBe("うずまきナルト");
      expect(merged.prints).toEqual([ni001]);
    });
  });

  describe("mergeUserPhysicalCcgIntoIndex", () => {
    it("mints UNS3 EU promos and does not invent a second Kisame key", () => {
      const merged = mergeUserPhysicalCcgIntoIndex({
        prints: [n1650],
        titles: [
          {
            printKey: "naruto:n-1650",
            lang: "fr",
            fullName: "Kisame Hoshigaki",
          },
        ],
      });
      expect(merged.addedPrints).toEqual([
        "naruto:promo-pr0093",
        "naruto:promo-pr0095",
        "naruto:promo-pr0096",
        "naruto:promo-pr0100",
      ]);
      expect(
        merged.prints.find((p) => p.printKey === "naruto:promo-pr0096"),
      ).toMatchObject({
        setCode: "promo",
        number: "pr0096",
        family: "promo",
      });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:promo-pr0095"),
      ).toMatchObject({ lang: "fr", fullName: "Naruto Uzumaki" });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:promo-pr0096"),
      ).toMatchObject({ lang: "fr", fullName: "4E Hokage" });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:promo-pr0100"),
      ).toMatchObject({ lang: "fr", fullName: "Naruto Uzumaki" });
      expect(
        merged.prints.filter((p) => p.printKey === "naruto:n-1650"),
      ).toHaveLength(1);
    });
  });

  describe("mergeBrasilUsExclusivesIntoIndex", () => {
    it("mints N-US122 beside n122", () => {
      const merged = mergeBrasilUsExclusivesIntoIndex({
        prints: [
          {
            printKey: "naruto:n-0122",
            setCode: "s3",
            number: "n0122",
            cardType: "n",
            family: "ninja",
          },
        ],
        titles: [
          { printKey: "naruto:n-0122", lang: "en", fullName: "Regular ninja" },
        ],
      });
      expect(merged.addedPrints).toContain("naruto:tin1-nus0122");
      expect(
        merged.titles.find((t) => t.printKey === "naruto:tin1-nus0122")
          ?.fullName,
      ).toBe("Naruto Uzumaki");
      expect(
        merged.titles.find((t) => t.printKey === "naruto:n-0122")?.fullName,
      ).toBe("Regular ninja");
    });
  });

  describe("mergeFoundCatalogueLedgers", () => {
    // Full ledger stack (Bandai + Coleka + physical + …) is intentionally heavy.
    it("keeps NI and N as two impressions", { timeout: 60_000 }, () => {
      const merged = mergeFoundCatalogueLedgers({
        prints: [ni001],
        titles: [
          {
            printKey: "naruto:ni-0001",
            lang: "fr",
            fullName: "Naruto Uzumaki",
          },
        ],
      });
      expect(merged.prints.some((p) => p.printKey === "naruto:s1-n0001")).toBe(
        true,
      );
      expect(merged.prints.some((p) => p.printKey === "naruto:ni-0001")).toBe(
        true,
      );
      expect(
        merged.titles.find((t) => t.printKey === "naruto:s1-n0001")?.lang,
      ).toBe("en");
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:ni-0001" && t.lang === "ja",
        )?.fullName,
      ).toBe("うずまきナルト");
      expect(merged.physicalAdded).toContain("naruto:promo-pr0096");
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:promo-pr0096" && t.lang === "fr",
        )?.fullName,
      ).toBe("4E Hokage");
      expect(merged.prints.some((p) => p.printKey === "naruto:n-1715")).toBe(
        false,
      );
    });
  });

  describe("mergeHinokunianJaNamesIntoIndex", () => {
    const prints = [
      {
        printKey: "naruto:ni-0025",
        setCode: "s1",
        number: "ni0025",
        cardType: "ni",
      },
      {
        printKey: "naruto:te-0001",
        setCode: "s1",
        number: "te0001",
        cardType: "te",
      },
    ] as never[];

    it("nomme les fiches japonaises qui n'ont pas de titre", () => {
      const merged = mergeHinokunianJaNamesIntoIndex({
        prints,
        titles: [],
        names: [
          { diskHint: "ni0025", name: "風花小雪" },
          { diskHint: "te0001", name: "影分身の術" },
        ],
      });
      expect(merged.titled).toHaveLength(2);
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:ni-0025" && t.lang === "ja",
        )?.fullName,
      ).toBe("風花小雪");
    });

    /*
      Le relevé est riche mais c'est un site de fan. Le catalogue tient déjà des
      noms venus de sources officielles : ceux-là gardent la main.
    */
    it("n'écrase jamais un titre déjà en place", () => {
      const merged = mergeHinokunianJaNamesIntoIndex({
        prints,
        titles: [
          {
            printKey: "naruto:ni-0025",
            lang: "ja",
            fullName: "うずまきナルト",
          },
        ] as never[],
        names: [{ diskHint: "ni0025", name: "風花小雪" }],
      });
      expect(merged.titled).toEqual([]);
      expect(
        merged.titles.filter((t) => t.printKey === "naruto:ni-0025"),
      ).toHaveLength(1);
    });

    it("ignore une référence qu'aucun tirage ne porte", () => {
      const merged = mergeHinokunianJaNamesIntoIndex({
        prints,
        titles: [],
        // Les cartes de borne n'ont pas encore de tirage : elles ne nomment rien.
        names: [{ diskHint: "dt0002-t", name: "うずまきナルト" }],
      });
      expect(merged.titled).toEqual([]);
      expect(merged.titles).toEqual([]);
    });

    it("ne bronche pas sans moisson sur le disque", () => {
      const merged = mergeHinokunianJaNamesIntoIndex({
        prints,
        titles: [],
        names: [],
      });
      expect(merged.prints).toHaveLength(2);
      expect(merged.titled).toEqual([]);
    });
  });

  describe("fillNarutoTitlesFromSiblingLocales", () => {
    it("does not copy JA onto an IT tile that only has art", () => {
      const merged = fillNarutoTitlesFromSiblingLocales({
        prints: [ni001],
        titles: [
          {
            printKey: "naruto:ni-0001",
            lang: "ja",
            fullName: "うずまきナルト",
          },
        ],
        assets: [
          {
            printKey: "naruto:ni-0001",
            lang: "it",
            art: "art.coleka.webp",
          },
        ],
      });
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:ni-0001" && t.lang === "it",
        ),
      ).toBeUndefined();
      expect(merged.titled).toEqual([]);
    });

    it("does not copy EN onto a FR tile that only has art", () => {
      const merged = fillNarutoTitlesFromSiblingLocales({
        prints: [n1650],
        titles: [
          {
            printKey: "naruto:n-1650",
            lang: "en",
            fullName: "Naruto Uzumaki",
          },
        ],
        assets: [
          {
            printKey: "naruto:n-1650",
            lang: "fr",
            art: "art.coleka.webp",
          },
        ],
      });
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:n-1650" && t.lang === "fr",
        ),
      ).toBeUndefined();
      expect(merged.titled).toEqual([]);
    });
  });

  describe("copyNarutoTitlesOntoGroupedPrints", () => {
    it("does not hang FR retail names on JA-only unattested tourney stubs", () => {
      const merged = copyNarutoTitlesOntoGroupedPrints({
        prints: [
          {
            printKey: "naruto:s3-te0107",
            setCode: "s3",
            number: "te0107",
            cardType: "te",
            family: "jutsu",
          },
          {
            printKey: "naruto:promo-te0107",
            setCode: "promo",
            number: "te0107-promo",
            cardType: "te",
            family: "jutsu",
            grouping: "promo",
          },
        ],
        titles: [
          {
            printKey: "naruto:s3-te0107",
            lang: "fr",
            fullName: "L'assassinat silencieux",
            rarity: "commune",
          },
          {
            printKey: "naruto:s3-te0107",
            lang: "ja",
            fullName: "無音殺人者",
          },
        ],
      });
      expect(
        merged.titles.filter((t) => t.printKey === "naruto:promo-te0107"),
      ).toEqual([]);
    });

    it("copies the retail EN name onto the tourney promo stamp", () => {
      const merged = copyNarutoTitlesOntoGroupedPrints({
        prints: [
          {
            printKey: "naruto:n-0086",
            setCode: "s1",
            number: "n0086",
            cardType: "n",
            family: "ninja",
          },
          {
            printKey: "naruto:n-0086-promo",
            setCode: "promo",
            number: "n0086-promo",
            cardType: "n",
            family: "ninja",
            grouping: "promo",
          },
        ],
        titles: [
          {
            printKey: "naruto:n-0086",
            lang: "en",
            fullName: "Sasuke Uchiha",
          },
        ],
      });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:n-0086-promo"),
      ).toMatchObject({ lang: "en", fullName: "Sasuke Uchiha" });
    });

    it("copies retail EN onto a promo printKey when disk number has no -promo suffix", () => {
      const merged = copyNarutoTitlesOntoGroupedPrints({
        prints: [
          {
            printKey: "naruto:nus-0005",
            setCode: "s6",
            number: "nus0005",
            cardType: "nus",
            family: "ninja",
          },
          {
            printKey: "naruto:nus-0005-promo",
            setCode: "promo",
            number: "nus0005",
            cardType: "nus",
            family: "ninja",
            // Disk ingest historically left grouping null — printKey alone holds promo.
          },
        ],
        titles: [
          {
            printKey: "naruto:nus-0005",
            lang: "en",
            fullName: "Sakura Haruno",
          },
        ],
      });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:nus-0005-promo"),
      ).toMatchObject({ lang: "en", fullName: "Sakura Haruno" });
    });

    it("copies only FR titles onto S1 manga prerelease (no JA hang)", () => {
      const merged = copyNarutoTitlesOntoGroupedPrints({
        prints: [
          {
            printKey: "naruto:te-0003",
            setCode: "s1",
            number: "te0003",
            cardType: "te",
            family: "jutsu",
          },
          {
            printKey: "naruto:s1-te0003-prerelease",
            setCode: "s1",
            number: "te0003-prerelease",
            cardType: "te",
            family: "jutsu",
            grouping: "prerelease",
          },
        ],
        titles: [
          {
            printKey: "naruto:te-0003",
            lang: "fr",
            fullName: "Jutsu de séduction",
          },
          {
            printKey: "naruto:te-0003",
            lang: "ja",
            fullName: "お色気の術",
          },
        ],
      });
      expect(
        merged.titles.filter(
          (t) => t.printKey === "naruto:s1-te0003-prerelease",
        ),
      ).toEqual([
        expect.objectContaining({
          lang: "fr",
          fullName: "Jutsu de séduction",
        }),
      ]);
    });

    it("does not copy the retail FR name onto a PS1 bonus with its own art", () => {
      const merged = copyNarutoTitlesOntoGroupedPrints({
        prints: [
          {
            printKey: "naruto:ni-0001",
            setCode: "s1",
            number: "ni0001",
            cardType: "ni",
            family: "ninja",
          },
          {
            printKey: "naruto:ni-0001-ps",
            setCode: "promo",
            number: "ni0001-ps",
            cardType: "ni",
            family: "ninja",
            grouping: "ps",
          },
        ],
        titles: [
          {
            printKey: "naruto:ni-0001",
            lang: "fr",
            fullName: "Naruto Uzumaki",
          },
        ],
      });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:ni-0001-ps"),
      ).toBeUndefined();
    });

    it("copies JA onto 雪姫 -a / double -b but never FR", () => {
      const merged = copyNarutoTitlesOntoGroupedPrints({
        prints: [
          {
            printKey: "naruto:ni-0001",
            setCode: "s1",
            number: "ni0001",
            cardType: "ni",
            family: "ninja",
          },
          {
            printKey: "naruto:ni-0001-a",
            setCode: "promo",
            number: "ni0001-a",
            cardType: "ni",
            family: "ninja",
            grouping: "a",
          },
          {
            printKey: "naruto:te-0259",
            setCode: "s5",
            number: "te0259",
            cardType: "te",
            family: "jutsu",
          },
          {
            printKey: "naruto:te-0259-b",
            setCode: "s5",
            number: "te0259-b",
            cardType: "te",
            family: "jutsu",
            grouping: "b",
          },
        ],
        titles: [
          {
            printKey: "naruto:ni-0001",
            lang: "fr",
            fullName: "Naruto Uzumaki",
          },
          {
            printKey: "naruto:ni-0001",
            lang: "ja",
            fullName: "うずまきナルト",
          },
          {
            printKey: "naruto:te-0259",
            lang: "fr",
            fullName: "Les mille oiseaux",
          },
          {
            printKey: "naruto:te-0259",
            lang: "ja",
            fullName: "千鳥",
          },
        ],
      });
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:ni-0001-a" && t.lang === "fr",
        ),
      ).toBeUndefined();
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:ni-0001-a" && t.lang === "ja",
        ),
      ).toMatchObject({ fullName: "うずまきナルト" });
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:te-0259-b" && t.lang === "fr",
        ),
      ).toBeUndefined();
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:te-0259-b" && t.lang === "ja",
        ),
      ).toMatchObject({ fullName: "千鳥" });
    });

    it("does not copy a Carddass NI name onto an EN CCG N print", () => {
      const merged = copyNarutoTitlesOntoGroupedPrints({
        prints: [
          {
            printKey: "naruto:ni-0086",
            setCode: "s1",
            number: "ni0086",
            cardType: "ni",
            family: "ninja",
          },
          {
            printKey: "naruto:n-0086",
            setCode: "s1",
            number: "n0086",
            cardType: "n",
            family: "ninja",
          },
        ],
        titles: [
          {
            printKey: "naruto:ni-0086",
            lang: "fr",
            fullName: "Sasuke Uchiwa",
          },
        ],
      });
      expect(
        merged.titles.find((t) => t.printKey === "naruto:n-0086"),
      ).toBeUndefined();
    });
  });

  describe("mergeTitleCorrections", () => {
    const prints = [
      {
        printKey: "naruto:n-0849",
        setCode: "s17",
        number: "n0849",
        cardType: "n",
      },
    ] as never[];

    it("réécrit le titre que le relevé a mal lu", () => {
      const merged = mergeTitleCorrections({
        prints,
        titles: [
          { printKey: "naruto:n-0849", lang: "en", fullName: "Ghost Samurai" },
        ] as never[],
      });
      expect(merged.corrected).toEqual(["naruto:n-0849"]);
      expect(merged.titles[0]?.fullName).toBe("Cursed Warrior");
    });

    /*
      Seule étape qui écrase : le garde évite qu'elle réécrive autre chose que ce
      qu'on a vérifié. Si la boutique se corrige, la ligne devient inerte.
    */
    it("ne touche pas un titre qui n'est plus celui déclaré faux", () => {
      const merged = mergeTitleCorrections({
        prints,
        titles: [
          { printKey: "naruto:n-0849", lang: "en", fullName: "Cursed Warrior" },
        ] as never[],
      });
      expect(merged.corrected).toEqual([]);
      expect(merged.titles[0]?.fullName).toBe("Cursed Warrior");
    });

    it("ne touche pas une autre langue que celle visée", () => {
      const merged = mergeTitleCorrections({
        prints,
        titles: [
          { printKey: "naruto:n-0849", lang: "fr", fullName: "Ghost Samurai" },
        ] as never[],
      });
      expect(merged.corrected).toEqual([]);
    });

    it("se signale quand le tirage visé n'existe pas", () => {
      const merged = mergeTitleCorrections({ prints: [], titles: [] });
      expect(merged.corrected).toEqual([]);
      expect(merged.skipped.join(" ")).toContain("n0849");
    });
  });

  describe("mergeCardgameclubItRarities", () => {
    const prints = [
      {
        printKey: "naruto:cl-0005",
        setCode: "s2",
        number: "cl0005",
        cardType: "cl",
      },
    ] as never[];

    it("pose la rareté italienne sur une fiche qui n'en a pas", () => {
      const merged = mergeCardgameclubItRarities({
        prints,
        titles: [
          { printKey: "naruto:cl-0005", lang: "it", fullName: "Zori" },
        ] as never[],
      });
      expect(merged.rarities).toEqual(["naruto:cl-0005"]);
      expect(merged.titles[0]?.rarity).toBe("comune");
    });

    /*
      L'archive n'apporte que la rareté : les noms sont déjà là, et une rareté
      déjà posée vient d'une source qu'on ne remplace pas par une boutique morte.
    */
    it("ne touche ni au nom ni à une rareté déjà posée", () => {
      const merged = mergeCardgameclubItRarities({
        prints,
        titles: [
          {
            printKey: "naruto:cl-0005",
            lang: "it",
            fullName: "Zori",
            rarity: "rara",
          },
        ] as never[],
      });
      expect(merged.rarities).toEqual([]);
      expect(merged.titles[0]).toMatchObject({
        fullName: "Zori",
        rarity: "rara",
      });
    });

    it("ne déborde pas sur les autres langues", () => {
      const merged = mergeCardgameclubItRarities({
        prints,
        titles: [
          { printKey: "naruto:cl-0005", lang: "fr", fullName: "Zori" },
        ] as never[],
      });
      expect(merged.rarities).toEqual([]);
      expect(merged.titles[0]?.rarity).toBeUndefined();
    });
  });
}
