import { describe, expect, it } from "vitest";
import { parsePrintKey } from "@/core/identify/printKey";
import {
  NARUTO_CARDDASS_FINISHES,
  narutoCarddassEffectPack,
} from "@/effects/narutocarddass";
import {
  narutoSetsUnreleasedInFrench,
  isNarutoLangPrinted,
  preferNarutoAppearanceSet,
} from "./identity";
import {
  formatNarutoReference,
  listNarutoPrintSets,
  listNarutoSetPrints,
  lookupNarutoPrint,
  NARUTO_CATALOGUE_LANGUAGES,
  narutoCandidateCardBackUrl,
  searchNarutoPrints,
} from "./search";
import { belongsOnNarutoPromoChecklist } from "./sources/promos";
import { japaneseVolumeForNumber } from "./sources/sealed";

// —— searchPrints ——
{
  describe("formatNarutoReference", () => {
    it("prints the number the way a collector reads it off the card", () => {
      expect(formatNarutoReference("s5", "ni232")).toBe("NI-232");
      expect(formatNarutoReference("promo", "te030")).toBe("TE-030");
      expect(formatNarutoReference("s28", "n1621")).toBe("N-1621");
      expect(formatNarutoReference("tin1", "nus0097")).toBe("N-US097");
      expect(formatNarutoReference("s3", "n0097-us")).toBe("N-US097");
      expect(formatNarutoReference("s1", "ni0063")).toBe("NI-063");
      expect(formatNarutoReference("promo", "ni063")).toBe("NI-063");
    });

    it("marks a tourney reprint without inventing a second collector number", () => {
      expect(formatNarutoReference("promo", "ni0063-promo")).toBe(
        "NI-063 · promo",
      );
      expect(formatNarutoReference("s1", "ni0019-prerelease")).toBe(
        "NI-019 · prerelease",
      );
    });

    it("prints JA tourney stamps as PR忍 / PR術 (shop / Google form)", () => {
      expect(formatNarutoReference("promo", "ni0065-promo", "ja")).toBe(
        "PR忍-65",
      );
      expect(formatNarutoReference("promo", "ni0284-promo", "ja")).toBe(
        "PR忍-284",
      );
      expect(formatNarutoReference("promo", "te0253-promo", "ja")).toBe(
        "PR術-253",
      );
      expect(formatNarutoReference("promo", "ta0022-promo", "ja")).toBe(
        "PR作-22",
      );
      // Latin FR stays `NI-063 · promo` — European Carddass convention.
      expect(formatNarutoReference("promo", "ni0063-promo", "fr")).toBe(
        "NI-063 · promo",
      );
    });

    it("keeps a variant suffix rather than dropping it", () => {
      // `te030-cdf` is a distinct print, not a stray suffix to normalise away.
      expect(formatNarutoReference("promo", "te030-cdf")).toBe("TE-030-cdf");
      expect(formatNarutoReference("promo", "te0030-cdf")).toBe("TE-030-cdf");
    });

    it("passes through a number it cannot parse instead of mangling it", () => {
      expect(formatNarutoReference("s1", "weird")).toBe("weird");
    });

    it("prints the JA card face for ja (Google / Suruga / Mercari)", () => {
      // `NI-349` is a latin transliteration — shops and Google index `忍-349`.
      expect(formatNarutoReference("maki14", "ni0349", "ja")).toBe("忍-349");
      expect(formatNarutoReference("maki1", "ni0003", "ja")).toBe("忍-3");
      expect(formatNarutoReference("maki1", "te0001", "ja")).toBe("術-1");
      expect(formatNarutoReference("promo", "prta0029", "ja")).toBe("PR作-29");
      expect(formatNarutoReference("promo", "prni0013", "ja")).toBe("PR忍-13");
      expect(formatNarutoReference("promo", "prte0001", "ja")).toBe("PR術-1");
      expect(formatNarutoReference("promo", "opni0003", "ja")).toBe("OP忍-3");
      expect(formatNarutoReference("promo", "ni0001-ps", "ja")).toBe(
        "忍-1（PS）",
      );
      // EN CCG has no 忍 face — stay latin even if lang is ja.
      expect(formatNarutoReference("s28", "n1621", "ja")).toBe("N-1621");
      expect(formatNarutoReference("s5", "ni0349", "fr")).toBe("NI-349");
      expect(formatNarutoReference("promo", "can0005", "ja")).toBe("CAN-5");
      expect(formatNarutoReference("promo", "can0006")).toBe("CAN-6");
    });
  });

  /**
   * S1 = Bandai détailée; S2–S6 / S11 / S24 / S28 = physical FR ledgers.
   */
  describe("finishes", () => {
    const finishes = (printKey: string) =>
      lookupNarutoPrint(printKey)?.finishes;

    it("attests S1 FR finishes from Bandai détailée (not dual everywhere)", () => {
      expect(finishes("naruto:s1-cl0001")).toEqual(["normal"]);
      expect(finishes("naruto:s1-ni0001")).toEqual(["holo"]);
      // Retail holo + manga non-holo alt → foil-only retail (opened = prerelease).
      expect(finishes("naruto:s1-ni0019")).toEqual(["holo"]);
      expect(finishes("naruto:s1-ta0005")).toEqual(["holo"]);
      expect(finishes("naruto:s1-te0007")).toEqual(["holo"]);
      expect(finishes("naruto:s1-te0036")).toEqual(["holo"]);
    });

    it("attests S2 FR finishes from the physical shelf ledger", () => {
      expect(finishes("naruto:s2-ni0084")).toEqual(["holo"]);
      expect(finishes("naruto:s2-ni0061")).toEqual(["holo"]);
      // Site-listed holo that is physically Normale.
      expect(finishes("naruto:s2-ni0062")).toEqual(["normal"]);
      expect(finishes("naruto:s2-cl0006")).toEqual(["normal"]);
      // Unlisted rarity on site → Normale (no invented dual).
      expect(finishes("naruto:s2-cl0005")).toEqual(["normal"]);
    });

    it("attests S3 FR finishes from the physical shelf ledger", () => {
      expect(finishes("naruto:s3-ni0063")).toEqual(["holo"]);
      expect(finishes("naruto:s3-ni0127")).toEqual(["normal", "holo"]);
      expect(finishes("naruto:s3-ni0079")).toEqual(["normal"]);
      // Starter reprint on S3 — Normale only (no invented foil row).
      expect(finishes("naruto:s3-ni0009")).toEqual(["normal"]);
    });

    it("attests S4 / S5 / S11 / S6 / S28 physical ledgers", () => {
      expect(finishes("naruto:s4-ta0158")).toEqual(["holo"]);
      expect(finishes("naruto:s4-ni0127")).toEqual(["normal", "holo"]);
      expect(finishes("naruto:s5-ni0223")).toEqual(["holo"]);
      expect(finishes("naruto:s5-te0226")).toEqual(["normal"]);
      expect(finishes("naruto:s11-n0406")).toEqual(["holo"]);
      expect(finishes("naruto:s28-n1646")).toEqual(["holo"]);
      expect(finishes("naruto:s28-j1031")).toEqual(["holo"]);
      expect(finishes("naruto:s28-n1621")).toEqual(["normal"]);
      const s28 = listNarutoSetPrints({ setId: "s28", language: "fr" });
      expect(s28.filter((r) => r.finishes?.join() === "holo")).toHaveLength(49);
    });

    it("attests S24 FR finishes as EN Super Rare + Rare foil-only", () => {
      expect(finishes("naruto:s24-n1367")).toEqual(["holo"]);
      expect(finishes("naruto:s24-j0898")).toEqual(["holo"]);
      expect(finishes("naruto:s24-m0855")).toEqual(["holo"]);
      // Common / Uncommon — Normale only (no EN foil parallel).
      expect(finishes("naruto:s24-n1358")).toEqual(["normal"]);
      expect(finishes("naruto:s24-j0913")).toEqual(["normal"]);
      const s24 = listNarutoSetPrints({ setId: "s24", language: "fr" });
      expect(s24).toHaveLength(120);
      expect(s24.filter((r) => r.finishes?.join() === "holo")).toHaveLength(49);
      expect(
        s24.every(
          (r) =>
            r.finishes?.join() === "holo" || r.finishes?.join() === "normal",
        ),
      ).toBe(true);
    });

    it("puts opened non-holo alts on the prerelease key (TA-005 Kyubi)", () => {
      const ta005 = lookupNarutoPrint("naruto:s1-ta0005");
      expect(ta005?.finishes).toEqual(["holo"]);
      expect(ta005?.title).toMatch(/Démon Renard/i);
      const kyubi = lookupNarutoPrint("naruto:s1-ta0005-prerelease");
      expect(kyubi?.title).toMatch(/Kyubi/i);
      expect(kyubi?.finishes).toEqual(["normal", "sealed"]);
      expect(kyubi?.plainFinishes).toEqual(["normal", "sealed"]);
      // Bag chrome follows the `sealed` finish, not every variant.
      expect(kyubi?.sealedBag).toBeFalsy();
      expect(finishes("naruto:s1-ni0019-prerelease")).toEqual([
        "normal",
        "sealed",
      ]);
      // Commune prerelease: bag only — opened = retail Normale.
      expect(finishes("naruto:s1-ni0027-prerelease")).toEqual(["sealed"]);
      expect(finishes("naruto:s1-ni0027")).toEqual(["normal"]);
      expect(lookupNarutoPrint("naruto:s1-ni0027-prerelease")?.sealedBag).toBe(
        true,
      );
    });

    it("offers foil only on promo prints (no invented Normale)", () => {
      const promo = lookupNarutoPrint("naruto:promo-ni0023");
      expect(promo?.rarity).toBe("promo");
      expect(promo?.finishes).toEqual(["holo"]);
      expect(promo?.plainFinishes).toEqual([]);
      expect(finishes("naruto:promo-pr0011")).toEqual(["holo"]);
      expect(finishes("naruto:promo-te0034")).toEqual(["holo"]);
    });

    it("falls back to the retail face when the promo stub has no art", () => {
      const promo = lookupNarutoPrint("naruto:promo-te0034", {
        language: "fr",
      });
      const retail = lookupNarutoPrint("naruto:s1-te0034", { language: "fr" });
      expect(promo?.title).toMatch(/Cataracte/i);
      expect(promo?.imageUrl).toBeTruthy();
      expect(promo?.imageUrl).toContain("/prints/");
      expect(promo?.imageUrl).toMatch(/\/face$/);
      expect(promo?.printKey).toMatch(/promo/i);
      // Print-scoped: promo and retail keep distinct URLs; bytes resolve at HTTP.
      expect(promo?.imageUrl).not.toBe(retail?.imageUrl);
    });

    it("resolves mirrored promo art URLs onto the retail disk folder", () => {
      // print_assets may list art on promo-ta0081 while bytes live under fr/s2/ta0081.
      const promo = lookupNarutoPrint("naruto:promo-ta0081", {
        language: "fr",
      });
      expect(promo?.imageUrl).toContain("/prints/promo-ta0081-fr/face");
    });

    it("serves tin / UNS3 promo faces from disk when print_assets is empty", () => {
      // Titles live in sqlite; FR tin PR art is on disk only (no print_assets row).
      for (const [key] of [
        ["naruto:promo-pr0011"],
        ["naruto:promo-pr0016"],
        ["naruto:promo-pr0095"],
      ] as const) {
        const candidate = lookupNarutoPrint(key, { language: "fr" });
        expect(candidate?.imageUrl, key).toBeTruthy();
        expect(candidate?.imageUrl, key).toMatch(/\/prints\/[^/]+-fr\/face$/);
      }
    });

    it("marks the plain finish so the renderer lays no foil over it", () => {
      // S1 commune — plain only. Holo-only S1 (ni0001) has empty plainFinishes.
      const candidate = lookupNarutoPrint("naruto:s1-cl0001");
      expect(candidate?.plainFinishes).toEqual(["normal"]);
      // Always a subset: a finish the picker offers but the renderer cannot
      // classify would silently render as plain.
      for (const plain of candidate?.plainFinishes ?? []) {
        expect(candidate?.finishes).toContain(plain);
      }
    });

    it("does not invent a ghost S1 key when FR checklist is S2-only (CL-5)", () => {
      expect(
        lookupNarutoPrint("naruto:s1-cl0005", { language: "fr" }),
      ).toBeNull();
      expect(
        lookupNarutoPrint("naruto:s2-cl0005", { language: "fr" })?.imageUrl,
      ).toBe("/assets/naruto/carddass/prints/s2-cl0005-fr/face");
    });

    /*
      術-192/348/358 : la cardlist officielle publie deux illustrations d'un
      même numéro (GIF double). Une seule identité — l'illustration B est une
      variante de la copie, avec son propre visuel, pas un second tirage.
    */
    it("offers every finish in illustration B for a double-illustration print", () => {
      // TE-192 is the double-illustration card still present in the index.
      const ja = lookupNarutoPrint("naruto:maki10-te0192", { language: "ja" });
      expect(ja?.finishes).toEqual([
        "normal",
        "holo",
        "normal (illustration B)",
        "holo (illustration B)",
      ]);
      expect(ja?.plainFinishes).toEqual(["normal", "normal (illustration B)"]);
      expect(ja?.variantImageUrls).toEqual({
        "normal (illustration B)":
          "/assets/naruto/carddass/prints/maki10-te0192-ja/face-b",
        "holo (illustration B)":
          "/assets/naruto/carddass/prints/maki10-te0192-ja/face-b",
      });
    });

    it("leaves the neighbouring prints on the single finish axis", () => {
      // TE-358 n'existe qu'en JA (巻ノ十七) — c'est le voisin qui témoin.
      const plain = lookupNarutoPrint("naruto:maki17-te0359", {
        language: "ja",
      });
      expect(plain?.finishes).toEqual(["normal", "holo"]);
      expect(plain?.variantImageUrls).toBeUndefined();
    });

    it("stamps the USA sleeve on CCG prints and leaves Carddass to the pack back", () => {
      expect(narutoCandidateCardBackUrl("n1621", "s28")).toBe(
        "/assets/naruto/carddass/backs/en",
      );
      expect(narutoCandidateCardBackUrl("n1650", "s28")).toBe(
        "/assets/naruto/carddass/backs/en",
      );
      expect(narutoCandidateCardBackUrl("ni001", "s1")).toBe(
        "/assets/naruto/carddass/backs/fr",
      );
      expect(narutoCandidateCardBackUrl("te0139-promo", "promo", "fr")).toBe(
        "/assets/naruto/carddass/backs/fr",
      );
      expect(narutoCandidateCardBackUrl("ni0206", "s6", "fr")).toBe(
        "/assets/naruto/carddass/backs/fr/sets/s6",
      );
      expect(
        lookupNarutoPrint("naruto:s6-ni0206", { language: "fr" })?.cardBackUrl,
      ).toBe("/assets/naruto/carddass/backs/fr/sets/s6");
      expect(lookupNarutoPrint("naruto:s1-ni0001")?.effectPack).toBe(
        "naruto-carddass",
      );
    });

    /*
      PR-060 « Clash » est une carte paysage dont la face affichée (scan Drive)
      est couchée : un quart de tour vient du relevé éditorial, pas des pixels.
    */
    it("rotates the landscape Clash promo whose displayed scan lies on its side", () => {
      const clash = lookupNarutoPrint("naruto:promo-pr0060", {
        language: "en",
      });
      expect(clash?.landscapePrint).toBe(true);
      expect(clash?.faceQuarterTurns).toBe(1);
    });

    it("leaves ordinary portrait promos upright", () => {
      const plain = lookupNarutoPrint("naruto:promo-pr0061", {
        language: "en",
      });
      expect(plain?.faceQuarterTurns).toBeUndefined();
      expect(plain?.landscapeFace).toBeUndefined();
      expect(plain?.landscapePrint).toBeUndefined();
    });

    it("carries the foil mask, without which every surface renders it flat", () => {
      // The picker, the tile and the detail page all gate on the candidate
      // having one — the pack fallback is never reached.
      expect(lookupNarutoPrint("naruto:s1-ni0001")?.foilMaskUrl).toBe(
        "/assets/naruto/carddass/full_foil_mask.webp",
      );
    });

    it("routes every shiny finish to a shader, so none renders flat", () => {
      for (const finish of NARUTO_CARDDASS_FINISHES) {
        expect(
          narutoCarddassEffectPack.resolveCss(finish, null).finishShaderId,
        ).toBeTruthy();
      }
    });
  });

  /*
    Une clé de tirage est l'identifiant **exact** d'une carte. Coller
    `naruto:s1-ni0014` dans la recherche ne rendait pourtant rien : la clause SQL
    comparait la clé à la forme **compacte** de la requête — tirets retirés —
    alors que les clés sont stockées avec leurs tirets.
  */
  describe("chercher par clé de tirage", () => {
    it("trouve la carte quand on colle sa clé entière", () => {
      const rows = searchNarutoPrints("naruto:s1-ni0014", { limit: 10 });
      expect(rows.map((row) => row.printKey)).toContain("naruto:s1-ni0014");
    });

    /*
      Checklist papier : NI-049 = S1 **et** S5 — deux clés set-scoped distinctes.
    */
    it("liste NI-049 dans S1 et S5 via clés set-scoped", () => {
      expect(
        listNarutoSetPrints({ setId: "s1", language: "fr" }).some(
          (row) => row.printKey === "naruto:s1-ni0049",
        ),
      ).toBe(true);
      expect(
        listNarutoSetPrints({ setId: "s5", language: "fr" }).some(
          (row) => row.printKey === "naruto:s5-ni0049",
        ),
      ).toBe(true);
    });

    /*
      Starters S2 annoncent des reprints S1 (ex. NI-008). « Série 2 complète »
      doit les exiger aussi — mintés `s2-ni0008` (garantie deck).
    */
    it("includes S1 reprints that S2 starters guarantee in the S2 checklist", () => {
      const s2 = listNarutoSetPrints({ setId: "s2", language: "fr" });
      const keys = new Set(s2.map((row) => row.printKey));
      // Sceller le Maléfice reprints from S1
      expect(keys.has("naruto:s2-ni0008")).toBe(true);
      expect(keys.has("naruto:s2-ni0027")).toBe(true);
      // Détruire Konoha reprints from S1
      expect(keys.has("naruto:s2-ni0014")).toBe(true);
      expect(keys.has("naruto:s2-ni0054")).toBe(true);
    });

    it("lists TA-074 on S2 (deck) and S3 (booster pool reprint, paper poster)", () => {
      expect(
        listNarutoSetPrints({ setId: "s2", language: "fr" }).some(
          (row) => row.printKey === "naruto:s2-ta0074",
        ),
      ).toBe(true);
      expect(
        listNarutoSetPrints({ setId: "s3", language: "fr" }).some(
          (row) => row.printKey === "naruto:s3-ta0074",
        ),
      ).toBe(true);
    });

    it("returns distinct set-scoped keys for TA-074 without set filter", () => {
      const retail = searchNarutoPrints("TA-074", {
        language: "fr",
        limit: 20,
      }).filter((row) => /^naruto:s[23]-ta0074$/.test(row.printKey));
      expect(retail.map((row) => row.printKey).sort()).toEqual([
        "naruto:s2-ta0074",
        "naruto:s3-ta0074",
      ]);
      expect(retail.find((row) => row.setCode === "s2")?.setLabel).toBe(
        "Série 2 — Sceller le maléfice / Détruire Konoha",
      );
      expect(retail.find((row) => row.setCode === "s3")?.setLabel).toBe(
        "Série 3 — Apprentissage / Puissances Cachées",
      );
      expect(retail.every((row) => row.reference === "TA-074")).toBe(true);
      expect(retail.every((row) => row.rarity !== "promo")).toBe(true);
    });

    it("keeps tourney promo off S2/S3 sibling expansion", () => {
      const rows = searchNarutoPrints("TA-074", {
        language: "fr",
        limit: 20,
      }).filter((row) => /ta0074/i.test(row.printKey));
      const promo = rows.find((row) => row.printKey === "naruto:promo-ta0074");
      expect(promo?.reference).toBe("TA-074 · promo");
      expect(promo?.setLabel).toBe("Promo (hors série)");
      expect(
        rows.filter((row) => /^naruto:s[23]-ta0074$/.test(row.printKey)),
      ).toHaveLength(2);
      expect(
        rows.some(
          (row) =>
            /^naruto:s[23]-/.test(row.printKey) &&
            (row.reference?.includes("promo") || row.rarity === "promo"),
        ),
      ).toBe(false);
    });

    it("does not offer JA-only TE-107 tourney stub as FR « · promo »", () => {
      // S3 commune 無音殺人者 ≠ hung FR title on `te0107-promo` (JA gokui fill).
      const rows = searchNarutoPrints("TE-107", {
        language: "fr",
        limit: 20,
      }).filter((row) => /te0107/i.test(row.printKey));
      expect(rows.map((row) => row.printKey)).toEqual(["naruto:s3-te0107"]);
      expect(rows[0]?.reference).toBe("TE-107");
      expect(rows[0]?.setLabel).toBe(
        "Série 3 — Apprentissage / Puissances Cachées",
      );
      expect(rows[0]?.rarity).toBe("commune");
      expect(
        listNarutoSetPrints({ setId: "promo", language: "fr" }).some(
          (row) => row.printKey === "naruto:promo-te0107",
        ),
      ).toBe(false);
    });

    it("lookup FR remaps unattested promo stubs onto the retail sibling", () => {
      const looked = lookupNarutoPrint("naruto:promo-te0107", {
        language: "fr",
      });
      expect(looked?.printKey).toBe("naruto:s3-te0107");
      expect(looked?.reference).toBe("TE-107");
      expect(looked?.setLabel).toMatch(/^Série 3/);
      expect(looked?.setLabel).not.toMatch(/Promo/i);
    });

    it("keeps FR HTML-only unpublished TA-090 off the S2 checklist", () => {
      expect(
        listNarutoSetPrints({ setId: "s2", language: "fr" }).some(
          (row) => row.printKey === "naruto:s2-ta0090",
        ),
      ).toBe(false);
      expect(
        searchNarutoPrints("TA-090", { language: "fr", limit: 10 }).some(
          (row) => row.printKey === "naruto:s2-ta0090",
        ),
      ).toBe(false);
    });

    it("keeps HTML-unpublished TA-090 for admin via includeUnprinted", () => {
      const s2Admin = listNarutoSetPrints({
        setId: "s2",
        language: "fr",
        includeUnprinted: true,
      });
      const ta090 = s2Admin.find((row) => row.printKey === "naruto:s2-ta0090");
      expect(ta090?.printed).toBe(false);

      const s6Checklist = listNarutoSetPrints({
        setId: "s6",
        language: "fr",
        includeUnprinted: false,
      });
      const s6Admin = listNarutoSetPrints({
        setId: "s6",
        language: "fr",
        includeUnprinted: true,
      });
      expect(s6Checklist.length).toBeGreaterThan(0);
      expect(s6Checklist.every((row) => row.printed !== false)).toBe(true);
      // Cancelled S6 FR (asset without FR title) stay out of checklist but in admin.
      expect(s6Admin.length).toBeGreaterThan(s6Checklist.length);
      expect(s6Admin.some((row) => row.printed === false)).toBe(true);
      expect(s6Admin.some((row) => row.printKey === "naruto:s6-ni0264")).toBe(
        true,
      );
    });

    it("FR checklists have no retail·promo bleed or EN series titles", () => {
      for (const setId of ["s1", "s2", "s3", "s4", "s5", "s6"] as const) {
        for (const row of listNarutoSetPrints({ setId, language: "fr" })) {
          expect(row.setCode).toBe(setId);
          expect(row.reference ?? "").not.toMatch(/·\s*promo/i);
          expect(row.setLabel ?? "").not.toMatch(/Promo/i);
          expect(row.setLabel ?? "").not.toMatch(/^Series\s+\d+/i);
        }
      }
      for (const row of listNarutoSetPrints({
        setId: "promo",
        language: "fr",
      })) {
        const parsed = parsePrintKey(row.printKey);
        expect(parsed?.set).toBe("promo");
        const disk = parsed?.grouping
          ? `${parsed.number}-${parsed.grouping}`
          : parsed?.number?.endsWith("-promo") ||
              /^(pr|op|can|coin)/i.test(parsed?.number ?? "")
            ? (parsed?.number ?? "")
            : `${parsed?.number}-promo`;
        expect(belongsOnNarutoPromoChecklist(disk)).toBe(true);
      }
    });

    it("stamps setCode/setLabel to the filtered series for multi-set reprints", () => {
      const row = searchNarutoPrints("TA-074", {
        setId: "s3",
        language: "fr",
        limit: 20,
      }).find((r) => r.printKey === "naruto:s3-ta0074");
      expect(row?.setCode).toBe("s3");
      expect(row?.setLabel).toBe(
        "Série 3 — Apprentissage / Puissances Cachées",
      );
      expect(row?.reference).toBe("TA-074");
    });

    it("finds deck-only S4 reprints in set-filtered search (picker)", () => {
      // NI-050 = garantie starter S4, souvent hors `print_sets` → SQL seul rate.
      expect(
        searchNarutoPrints("NI-050", {
          setId: "s4",
          language: "fr",
          limit: 20,
        }).map((row) => row.printKey),
      ).toContain("naruto:s4-ni0050");
      expect(
        searchNarutoPrints("", {
          setId: "s4",
          language: "fr",
          limit: 5000,
        }).some((row) => row.printKey === "naruto:s4-ni0050"),
      ).toBe(true);
    });

    it("exposes Italian as a catalogue language when IT titles exist", () => {
      expect(NARUTO_CATALOGUE_LANGUAGES).toContain("it");
      const rows = listNarutoSetPrints({ setId: "s1", language: "it" });
      expect(rows.length).toBeGreaterThan(0);
      expect(
        listNarutoSetPrints({ setId: "s6", language: "it" }).length,
      ).toBeGreaterThan(0);
    });

    /*
      Promo FR mélange shuriken Carddass (`NI-023 · promo`) et PR EU CCG à texte
      français (Day One PR-095, duopack PR-096, PR-100). Un filtre ligne
      carddass-fr les excluait toutes — le préfixe `pr` est classé en-ccg.
    */
    it("lists FR-titled EU CCG PRs alongside Carddass shuriken in Promo", () => {
      const rows = listNarutoSetPrints({ setId: "promo", language: "fr" });
      const keys = new Set(rows.map((row) => row.printKey));
      expect(keys.has("naruto:promo-ni0023")).toBe(true);
      expect(keys.has("naruto:promo-pr0095")).toBe(true);
      expect(keys.has("naruto:promo-pr0096")).toBe(true);
      expect(keys.has("naruto:promo-pr0100")).toBe(true);
      // S6 inserts are Série 6 — not Promo twins.
      expect(keys.has("naruto:promo-ni0232")).toBe(false);
      expect(keys.has("naruto:promo-ta0221")).toBe(false);
      expect(rows.every((row) => row.language === "fr")).toBe(true);
    });

    it("lists Kana S6 FR inserts in a separate s6 chapter, not folded into S5", () => {
      const s6 = listNarutoSetPrints({ setId: "s6", language: "fr" });
      const s6Keys = new Set(s6.map((row) => row.printKey));
      expect(
        listNarutoPrintSets().find((set) => set.id === "s6")?.languages ?? [],
      ).toContain("fr");

      // 6 inédites + 22 reprints MIJ (reconstruction footer, s6-fr-printed.json):
      // 9 reprints blister Kana + 13 reconstructed faces.
      const chapter = [
        "naruto:s6-ni0103",
        "naruto:s6-ni0104",
        "naruto:s6-ni0105",
        "naruto:s6-ni0114",
        "naruto:s6-ni0242",
        "naruto:s6-ni0243",
        "naruto:s6-ni0244",
        "naruto:s6-ni0245",
        "naruto:s6-ni0246",
        "naruto:s6-ni0250",
        "naruto:s6-ni0251",
        "naruto:s6-ta0232",
        "naruto:s6-ta0234",
        "naruto:s6-ni0206",
        "naruto:s6-ni0232",
        "naruto:s6-ni0236",
        "naruto:s6-ni0239",
        "naruto:s6-ni0240",
        "naruto:s6-ni0252",
        "naruto:s6-ni0253",
        "naruto:s6-ta0214",
        "naruto:s6-ta0219",
        "naruto:s6-ta0221",
        "naruto:s6-ta0226",
        "naruto:s6-ta0227",
        "naruto:s6-te0192",
        "naruto:s6-te0205",
        "naruto:s6-te0207",
      ] as const;
      expect(s6).toHaveLength(chapter.length);
      for (const key of chapter) {
        expect(s6Keys.has(key)).toBe(true);
        const row = s6.find((r) => r.printKey === key);
        expect(row?.setCode).toBe("s6");
        expect(row?.setLabel).toMatch(/Series 6|Série 6/i);
        expect(row?.language).toBe("fr");
      }

      const s5 = listNarutoSetPrints({ setId: "s5", language: "fr" });
      const s5Keys = new Set(s5.map((row) => row.printKey));
      for (const key of chapter) {
        expect(s5Keys.has(key)).toBe(false);
      }
      // Dual MIJ+MIB — S5 siblings stay for blister reprints
      for (const key of [
        "naruto:s5-ni0206",
        "naruto:s5-ni0239",
        "naruto:s5-ni0240",
        "naruto:s5-ta0214",
        "naruto:s5-ta0219",
        "naruto:s5-ta0227",
        "naruto:s5-te0192",
        "naruto:s5-te0205",
        "naruto:s5-te0207",
      ]) {
        expect(s5Keys.has(key)).toBe(true);
      }
      expect(s6Keys.has("naruto:s6-ni0234")).toBe(false);
      expect(s6Keys.has("naruto:s6-te0191")).toBe(false);
      expect(s6Keys.has("naruto:s6-ni0268")).toBe(false);
      expect(s6Keys.has("naruto:s6-te0191")).toBe(false);
    });

    it("does not mix CCG M-092 into Carddass Série 3 FR", () => {
      const s3 = listNarutoSetPrints({ setId: "s3", language: "fr" });
      expect(s3.map((row) => row.printKey)).not.toContain("naruto:s3-m0092");
      expect(s3.map((row) => row.printKey)).not.toContain("naruto:s3-n0100");
      const s3en = listNarutoSetPrints({ setId: "s3", language: "en" });
      expect(s3en.map((row) => row.printKey)).toContain("naruto:s3-m0092");
      const tp4 = listNarutoSetPrints({ setId: "tp4", language: "en" });
      /*
        Tournament Pack 4 réimprime M-092 (comme M-080) : clé de membre
        `tp4-m0092`, distincte de `s3-m0092`. Attesté par la feuille
        communautaire « Tournament Pack 4 » (Tide of the Deadly Combat, M-092,
        Rare, 1st, regular + foil —
        https://docs.google.com/spreadsheets/d/1dvwy66urXUUFMMht3JyIlUf1AU39xS-pGK3eWQUqx4E/htmlview)
        et par le dossier « Set 23.5 - Tournament Pack 4 » du Drive CCG.
        L'ancienne attente (« pas de jumeau tp4 ») datait d'avant ces sources.
      */
      expect(tp4.map((row) => row.printKey)).toContain("naruto:tp4-m0092");
      expect(tp4.map((row) => row.printKey)).toContain("naruto:tp4-m0080");
    });

    it("lists Tempête approche reprints as s11 FR, not s24/s28", () => {
      const rows = listNarutoSetPrints({ setId: "s11", language: "fr" });
      // Coleka `_r16963` = 33 reprints; FR titles expand onto `s11-*` keys.
      expect(rows).toHaveLength(33);
      expect(rows.every((row) => row.printKey.startsWith("naruto:s11-"))).toBe(
        true,
      );
      expect(rows.some((row) => row.printKey.includes("-n135"))).toBe(false);
      expect(listNarutoPrintSets().find((s) => s.id === "s11")).toMatchObject({
        label: "S11 — Série 11 — La Tempête Approche",
        languages: ["en", "fr"],
      });
      expect(
        listNarutoPrintSets("en").find((s) => s.id === "s1"),
      ).toMatchObject({
        label: "S1 — Series 1 — The Path to Hokage",
      });
      expect(
        listNarutoPrintSets("en").find((s) => s.id === "s6"),
      ).toMatchObject({
        label: "S6 — Series 6 — Eternal Rivalry",
      });
      expect(
        listNarutoPrintSets("en").find((s) => s.id === "s24"),
      ).toMatchObject({
        label: "S24 — Series 24 — Sage's Legacy",
      });
      expect(
        listNarutoPrintSets("en").find((s) => s.id === "promo"),
      ).toMatchObject({
        label: "PROMO — Promo (off-series)",
      });
      expect(
        listNarutoPrintSets("fr").find((s) => s.id === "prerelease"),
      ).toBeUndefined();
      expect(
        listNarutoPrintSets("it").find((s) => s.id === "s1"),
      ).toBeDefined();
    });

    it("lists manga prerelease cards under Série 1, not a separate series", () => {
      const s1 = listNarutoSetPrints({ setId: "s1", language: "fr" });
      const prerelease = s1.filter((row) =>
        row.printKey.endsWith("-prerelease"),
      );
      expect(prerelease.length).toBe(10);
      expect(
        prerelease.every((row) => row.printKey.startsWith("naruto:s1-")),
      ).toBe(true);
      expect(
        listNarutoSetPrints({ setId: "prerelease", language: "fr" }),
      ).toEqual([]);
    });

    /*
      PrintPicker capped at 48: display refs used to sort unparsed (`NI-019 ·
      prerelease` after the whole set), so the slice hid every sachet print.
    */
    it("keeps S1 manga prereleases inside the picker page (beside retail)", () => {
      const page = searchNarutoPrints("", {
        setId: "s1",
        language: "fr",
        limit: 48,
        catalogueBrowse: true,
      });
      const keys = page.map((row) => row.printKey);
      expect(keys).toContain("naruto:s1-ni0019-prerelease");
      const retail = keys.indexOf("naruto:s1-ni0019");
      const bag = keys.indexOf("naruto:s1-ni0019-prerelease");
      expect(retail).toBeGreaterThanOrEqual(0);
      expect(bag).toBe(retail + 1);
      expect(page[bag]?.finishes).toEqual(["normal", "sealed"]);
    });

    /*
      La clé se colle telle qu'elle s'écrit — une appartenance, pas les voisines.
    */
    it("rend la carte seule, pas ses voisines de numéro", () => {
      const rows = searchNarutoPrints("naruto:s1-ni0014", { limit: 10 });
      expect(rows.length).toBeGreaterThanOrEqual(1);
      expect(new Set(rows.map((row) => row.printKey))).toEqual(
        new Set(["naruto:s1-ni0014"]),
      );
    });

    /*
      La référence telle qu'elle est imprimée reste servie en premier : ce que le
      collectionneur tape le plus souvent ne doit pas régresser.
    */
    it("garde la référence imprimée en tête", () => {
      const first = searchNarutoPrints("ni14", { limit: 5 })[0]?.printKey;
      expect(first).toMatch(/^naruto:(s\d+|maki\d+)-ni0014$/);
      expect(searchNarutoPrints("NI-014", { limit: 5 })[0]?.printKey).toMatch(
        /^naruto:(s\d+|maki\d+)-ni0014$/,
      );
      // Coleka FR s24 prints NI-1400 on disk n1400 — substring `%n14%` used to
      // surface it first once that print had a French title.
      expect(
        searchNarutoPrints("ni14", { limit: 5 }).map((row) => row.printKey),
      ).not.toContain("naruto:s24-n1400");
    });
  });

  /*
    Parcourir un 巻ノ, c'est demander une découpe que le catalogue ne range pas :
    il compte en séries européennes. Le volume se traduit en bornes de numéros, la
    seule chose qui le définisse, et le SQL filtre là-dessus.
  */
  describe("parcourir la découpe japonaise", () => {
    /*
      Les deux découpes sont offertes **ensemble**, quelle que soit la langue.
      Elles ne décrivent pas le même objet — le 巻ノ十 recoupe les séries 4 et 5 —
      donc n'en montrer qu'une revenait à cacher l'autre, et à deviner ce que le
      collectionneur cherchait à ranger.
    */
    it("offers both cuts at once, each under its own name", () => {
      const sets = listNarutoPrintSets();
      expect(sets.map((s) => s.id)).toContain("s1");
      expect(sets.map((s) => s.id)).toContain("maki1");
      const cuts = new Set(sets.map((s) => s.group));
      expect(cuts.size).toBe(2);
      expect(sets.find((s) => s.id === "maki1")?.group).not.toBe(
        sets.find((s) => s.id === "s1")?.group,
      );
    });

    it("does not change what it offers when the language changes", () => {
      expect(listNarutoPrintSets("ja").map((s) => s.id)).toEqual(
        listNarutoPrintSets("fr").map((s) => s.id),
      );
    });

    /*
      Chaque découpe dit dans quelles langues elle a **paru**, ce qui laisse le
      filtre de langue retirer celles qui n'existent pas : aucune Série n'est
      jamais sortie en japonais, aucun 巻ノ en français. C'est un fait sur les
      sorties, pas sur nos données — les cartes du 巻ノ一 ont bien un nom
      français, mais le volume, lui, n'a jamais été vendu en France.
    */
    it("says which languages each set shipped in, one by one", () => {
      const sets = listNarutoPrintSets();
      const langs = (id: string) => sets.find((s) => s.id === id)?.languages;
      /*
        Le français retail s'arrête à la Série 5 ; la S6 retail est annulée —
        inserts Kana (MIJ 2008) = chapitre checklist `s6` FR (pas le retail).
        Les séries 7 à 23 et 25–27 sont anglaises seules. Sage's Legacy (s24) et
        Storm 3 (s28) ont reçu une impression française tardive.
      */
      expect(langs("s1")).toEqual(["en", "fr", "it"]);
      expect(langs("s6")).toEqual(["en", "fr", "it"]);
      expect(langs("s7")).toEqual(["en"]);
      expect(langs("s24")).toEqual(["en", "fr"]);
      expect(langs("s28")).toEqual(["en", "fr"]);
      expect(langs("s11")).toEqual(["en", "fr"]);
      expect(langs("tp4")).toEqual(["en"]);
    });

    /*
      L'asymétrie qui compte. Les cartes d'un 巻ノ portent souvent un titre
      français — les mêmes numéros ont été réimprimés dans les séries
      européennes — mais aucun volume n'a été vendu en France. La découpe
      japonaise déclare donc `ja` en dur, quand l'européenne se mesure.
    */
    it("never lets a shared printing make a 巻ノ look French", () => {
      const sets = listNarutoPrintSets();
      for (const set of sets.filter((s) => s.group === "巻ノ (Japon)")) {
        expect(set.languages, set.id).toEqual(["ja"]);
      }
      // …et jamais l'inverse : le japonais est retiré des séries européennes.
      for (const set of sets.filter(
        (s) => s.group === "Séries (Europe / US)",
      )) {
        expect(set.languages ?? [], set.id).not.toContain("ja");
      }
    });

    /*
      Dix codes `maki*` sont écrits dans `set_code` — des cartes qu'une passe
      antérieure avait déjà rangées en volumes. Ils sont à la découpe japonaise,
      que ce module calcule de toute façon : les laisser aussi du côté européen
      donnait le même identifiant dans les deux listes.
    */
    it("never offers the same set under two cuts", () => {
      const ids = listNarutoPrintSets().map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      const eu = listNarutoPrintSets().filter(
        (s) => s.group === "Séries (Europe / US)",
      );
      expect(eu.some((s) => s.id.startsWith("maki"))).toBe(false);
    });

    it("orders the European series by their number, not by their English name", () => {
      const eu = listNarutoPrintSets()
        .filter((s) => s.group === "Séries (Europe / US)")
        .map((s) => s.id);
      expect(eu.slice(0, 5)).toEqual(["s1", "s2", "s3", "s4", "s5"]);
    });

    it("orders the volumes by their number, not by their kanji", () => {
      const ids = listNarutoPrintSets()
        .map((s) => s.id)
        .filter((id) => id.startsWith("maki"));
      expect(ids.slice(0, 4)).toEqual(["maki1", "maki2", "maki3", "maki4"]);
    });

    /*
      C'est l'identifiant demandé qui dit la découpe, pas la langue : `maki10` est
      un volume japonais qu'on le cherche en japonais ou non.
    */
    it("reads the cut from the set asked for, not from the language", () => {
      const sansLangue = searchNarutoPrints("", {
        setId: "maki10",
        limit: 300,
      });
      const enFrancais = searchNarutoPrints("", {
        setId: "maki10",
        language: "fr",
        limit: 300,
      });
      // Set-scoped mint attaches every family in the volume bands (NI/TE/TA…).
      expect(sansLangue.length).toBeGreaterThanOrEqual(81);
      expect(enFrancais.length).toBe(sansLangue.length);
    });

    /*
      Volumes mint one set-scoped key per collector in the numeric bands.
      Complete volumes meet the source count; known gaps (maki17) stay below.
    */
    it("matches the source's announced counts where the catalogue is complete", () => {
      expect(
        searchNarutoPrints("", { setId: "maki1", limit: 300 }).length,
      ).toBe(70);
      expect(
        searchNarutoPrints("", { setId: "maki10", limit: 300 }).length,
      ).toBeGreaterThanOrEqual(81);
      // Encore sous le décompte source (quelques trous ni-365/366… comblés).
      expect(
        searchNarutoPrints("", { setId: "maki17", limit: 300 }).length,
      ).toBeLessThan(70);
    });

    /*
      Les quatre bonus PS1 et les promos réutilisent les numéros de base sans être
      ces cartes. La source les compte à part — « 70種類＋P » — et les inclure
      faisait sortir le 巻ノ一 à 78.
    */
    it("keeps reused numbers out of the volume they borrow from", () => {
      const keys = searchNarutoPrints("", {
        setId: "maki1",
        limit: 300,
      }).map((row) => row.printKey);
      expect(keys).toContain("naruto:maki1-ni0001");
      expect(keys).not.toContain("naruto:maki1-ni0001-ps");
      expect(keys).not.toContain("naruto:promo-ni0023");
    });
  });

  /*
    Les six numéros que 巻ノ十 et 巻ノ十一 se disputent. Le déducteur rend `null`
    — on ignore à qui ils sont — mais le parcours les montre **des deux côtés**.
    Ce n'est pas une contradiction : « à quel volume appartient cette carte ? »
    n'a pas de réponse attestée, « quelles cartes ce volume peut-il contenir ? »
    en a une. Les cacher les rendrait introuvables à qui les tient en main.
  */
  describe("les numéros que deux volumes se disputent", () => {
    const contested = [234, 235, 236, 237, 238, 239];

    it("shows them under both candidate volumes, never under neither", () => {
      for (const setId of ["maki10", "maki11"]) {
        const keys = new Set(
          searchNarutoPrints("", { setId, limit: 300 }).map(
            (row) => row.printKey,
          ),
        );
        for (const n of contested) {
          expect(keys.has(`naruto:${setId}-ni0${n}`), `${setId} ni-0${n}`).toBe(
            true,
          );
        }
      }
    });

    it("still refuses to name one volume when asked directly", () => {
      for (const n of contested) {
        expect(japaneseVolumeForNumber("ni", n)).toBeNull();
      }
    });
  });
}

// —— printed ——
{
  describe("isNarutoLangPrinted", () => {
    it("marks retail S6 French unprinted (inserts pass via ledger exception)", () => {
      expect(isNarutoLangPrinted("s6", "fr")).toBe(false);
      expect(isNarutoLangPrinted("s6", "it")).toBe(true);
      expect(isNarutoLangPrinted("s1", "fr")).toBe(true);
      expect(isNarutoLangPrinted("s28", "fr")).toBe(true);
      expect(isNarutoLangPrinted("s28", "en")).toBe(true);
    });
  });

  describe("preferNarutoAppearanceSet", () => {
    it("does not let an Italian S6 face replace a French retail series", () => {
      expect(preferNarutoAppearanceSet("s2", "s6")).toBe("s2");
      expect(preferNarutoAppearanceSet("s6", "s2")).toBe("s2");
      expect(preferNarutoAppearanceSet("unknown", "s6")).toBe("s6");
      expect(preferNarutoAppearanceSet("s6", "s6")).toBe("s6");
    });
  });

  /*
    Le fait « annulée en France » vit dans le registre (`released: false` + la
    note `cancelled`), et **une seule fois**. Il était aussi codé en dur ici, et
    le filtre de langue s'apprêtait à en faire une troisième copie : deux d'entre
    elles se seraient tues le jour où un autre set subirait le même sort.
  */
  describe("le registre est la seule source", () => {
    it("reads the cancellation from the ledger, not from a hardcoded set id", () => {
      expect([...narutoSetsUnreleasedInFrench()]).toEqual(["s6"]);
      expect(isNarutoLangPrinted("s6", "fr")).toBe(false);
    });

    /*
      Les cartes existent, imprimées en Italie — « Serie 6 — Rivalità Eterna ».
      L'annulation vaut pour le français seul, jamais pour les autres langues.
    */
    it("cancels the French slot only", () => {
      for (const lang of ["it", "en", "ja"]) {
        expect(isNarutoLangPrinted("s6", lang), lang).toBe(true);
      }
    });
  });
}
