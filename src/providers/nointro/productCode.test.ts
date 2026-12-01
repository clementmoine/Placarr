import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  __resetNoIntroIndexForTests,
  __setNoIntroIndexFromXmlForTests,
} from "./indexStore";
import { resolveNoIntroMetadata } from "./resolver";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("No-Intro : code produit et clones Retool", () => {
  beforeEach(() => {
    __setNoIntroIndexFromXmlForTests(
      fixture("libretro-nds-excerpt.dat"),
      fixture("retool-nds-excerpt.json"),
    );
  });
  afterEach(() => __resetNoIntroIndexForTests());

  it("trouve la sortie exacte par son code produit, quel que soit le nom saisi", async () => {
    const result = await resolveNoIntroMetadata({
      name: "Alexandra Ledermann 2",
      platform: "Nintendo DS",
      externalIds: { productCode: "NTR-YHZP-EUR" },
    });
    expect(result?.title).toBe("Pippa Funnell 2 - Farm Adventures");
    expect(result?.externalIds?.productCode).toBe("YHZP");
    // Même jeu, autre région : le nom que d'autres catalogues connaissent.
    expect(result?.regionalTitles).toContainEqual({
      region: "USA",
      text: "Petz - Horsez 2",
    });
    expect(
      result?.facts?.find((fact) => fact.kind === "languages")?.value,
    ).toContain("French");
  });

  it("préfère la cartouche d'origine à une réédition au même code", async () => {
    const result = await resolveNoIntroMetadata({
      name: "Mario Kart DS",
      platform: "Nintendo DS",
      externalIds: { productCode: "AMCP" },
    });
    expect(
      result?.facts?.find((fact) => fact.label === "Dump No-Intro")?.value,
    ).toBe("Mario Kart DS (Europe) (En,Fr,De,Es,It)");
  });

  it("essaie aussi les titres appris par les autres sources", async () => {
    const result = await resolveNoIntroMetadata({
      name: "Alexandra Ledermann 2",
      platform: "Nintendo DS",
      lookupQueries: ["Petz: Horsez 2"],
    });
    expect(result?.title).toBe("Petz - Horsez 2");
    expect(result?.regionalTitles?.map((entry) => entry.text)).toContain(
      "Pippa Funnell 2 - Farm Adventures",
    );
  });

  it("ne renvoie rien pour un code produit d'une autre plateforme", async () => {
    const result = await resolveNoIntroMetadata({
      name: "Alexandra Ledermann 2",
      platform: "PlayStation 2",
      externalIds: { productCode: "YHZP" },
    });
    expect(result).toBeNull();
  });
});
