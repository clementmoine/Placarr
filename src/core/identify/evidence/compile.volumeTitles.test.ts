import { describe, expect, it } from "vitest";

import { PROVIDER_MODULES } from "@/core/catalog/registry";
import { compileResultForType } from "@/core/identify/evidence";

import { buildProductEvidence } from "./parse";
import { nameSameVolume, resolveIncompleteVolumeTitles } from "./volumeTitles";

const ISBN = "9782505000310";

/** Libellés pris au registre : la règle ne dépend d'aucune source précise. */
const labels = (
  predicate: (
    e: NonNullable<(typeof PROVIDER_MODULES)[number]["evidence"]>,
  ) => boolean,
) =>
  PROVIDER_MODULES.filter(
    (m) =>
      m.info.types.length === 1 &&
      m.info.types[0] === "books" &&
      m.evidence &&
      predicate(m.evidence),
  ).map((m) => m.evidence!.label);
const [REFERENCE_A, REFERENCE_B] = labels((e) => !!e.canonical);
const [SHOP] = labels((e) => !!e.trustedRetailer);

const compile = (type: string, ...titles: Array<[string, string]>) =>
  compileResultForType(
    type,
    titles.map(([providerName, name]) => ({
      providerName,
      products: [{ name }],
    })),
    ISBN,
  );

describe("titre de tome incomplet", () => {
  it("la série seule ne fait pas perdre le numéro, et confirme le tome", async () => {
    const alone = await compile("books", [SHOP, "Soul Eater tome 1"]);
    const both = await compile(
      "books",
      [REFERENCE_A, "Soul eater"],
      [SHOP, "Soul Eater tome 1"],
    );
    expect(both?.cleanName).toBe("Soul Eater tome 1");
    expect(both?.matches.map((m) => m.name)).toEqual(["Soul Eater tome 1"]);
    expect(both!.matches[0].confidence).toBeGreaterThan(
      alone!.matches[0].confidence,
    );
  });

  it("le sous-titre seul se rattache au titre qui le contient", async () => {
    const result = await compile(
      "books",
      [REFERENCE_A, "La légende de Jiva"],
      [SHOP, "Wakfu tome 2 - La Légende de Jiva"],
    );
    expect(result?.matches.map((m) => m.name)).toEqual([
      "Wakfu tome 2 - La Légende de Jiva",
    ]);
  });

  it("un titre sans rapport est écarté sans monter la confiance", async () => {
    const alone = await compile("books", [SHOP, "Naruto tome 30"]);
    const both = await compile(
      "books",
      [REFERENCE_A, "Chiyo et Sakura"],
      [SHOP, "Naruto tome 30"],
    );
    expect(both?.cleanName).toBe("Naruto tome 30");
    expect(both?.matches.map((m) => m.name)).toEqual(["Naruto tome 30"]);
    expect(both!.matches[0].confidence).toBe(alone!.matches[0].confidence);
    // La réponse reste consignée, à son nom.
    expect(
      both?.observations?.some(
        (o) => "value" in o && o.value === "Chiyo et Sakura",
      ),
    ).toBe(true);
  });

  it("une annonce isolée suffit à compléter le même titre, pas à écarter une référence", async () => {
    expect(
      (
        await compile(
          "books",
          [REFERENCE_A, "Otaku Otaku"],
          ["eBay", "Otaku Otaku - Tome 1"],
        )
      )?.cleanName,
    ).toBe("Otaku Otaku - Tome 1");
    expect(
      (
        await compile(
          "books",
          [REFERENCE_A, "Les Misérables"],
          [REFERENCE_B, "Les Misérables"],
          ["eBay", "Lot manga Bleach tome 4"],
        )
      )?.matches[0].evidence.canonicalProviders,
    ).toEqual([REFERENCE_A, REFERENCE_B]);
  });

  it("des numéros contradictoires ne complètent rien", () => {
    const evidence = [
      [REFERENCE_A, "Soul eater"],
      ["eBay", "Soul Eater tome 1"],
      ["AchatMoinsCher", "Soul Eater tome 2"],
    ].map(([label, name]) => buildProductEvidence(label, { name })!);
    expect(resolveIncompleteVolumeTitles(evidence)).toEqual([]);
    expect(evidence[0].completedBy).toBeUndefined();
  });

  it("le sous-titre ou l'auteur n'en font pas un autre tome", async () => {
    const result = await compile(
      "books",
      [REFERENCE_A, "Le retour au pays!!"],
      [SHOP, "Naruto tome 28"],
      ["eBay", "Naruto - Tome 28 : Le retour au pays !!"],
    );
    expect(result?.matches).toHaveLength(1);
    expect(result?.cleanName).toContain("28");
  });

  it.each([
    ["Naruto tome 28", "Naruto - Tome 28 : Le retour au pays !!", true],
    ["Naruto 25", "Naruto Català nº 25/72", true],
    ["Naruto tome 28", "Naruto tome 29", false],
    ["Naruto tome 8", "Boruto tome 8", false],
    ["Naruto 25", "Naruto 25 ans", false],
    ["Collection Vol. 2 (PS4)", "Collection Vol. 2 (Switch)", false],
  ])("« %s » et « %s » : même tome = %s", (a, b, same) => {
    const [first, second] = [a, b].map((name) =>
      buildProductEvidence("eBay", { name })!,
    );
    expect(nameSameVolume(first, second)).toBe(same);
    expect(nameSameVolume(second, first)).toBe(same);
  });

  it("une référence proche mais plus longue reste, sans voter", async () => {
    const evidence = [
      [REFERENCE_A, "Super Picsou Géant; Fantomiald le retour"],
      [SHOP, "Super Picsou Géant tome 199"],
    ].map(([label, name]) => buildProductEvidence(label, { name })!);
    expect(resolveIncompleteVolumeTitles(evidence)).toEqual([]);
    expect(evidence[0].lacksVolume).toBe(true);
    expect(evidence[0].completedBy).toBeUndefined();
  });

  it("un chiffre romain est déjà un numéro", () => {
    const evidence = [
      ["ScreenScraper", "The Last of Us Part II"],
      ["eBay", "The Last of Us Part 2"],
    ].map(([label, name]) => buildProductEvidence(label, { name })!);
    resolveIncompleteVolumeTitles(evidence);
    expect(evidence[0].lacksVolume).toBeUndefined();
  });

  it("un numéro nu est déjà un numéro", async () => {
    const result = await compile(
      "books",
      [REFERENCE_A, "Naruto 27"],
      [SHOP, "Naruto tome 27"],
    );
    expect(result?.cleanName).toBe("Naruto 27");
  });

  it("vaut aussi pour les films", async () => {
    const result = await compile(
      "movies",
      ["TMDB", "Kill Bill"],
      ["DVDFr", "Kill Bill volume 1"],
    );
    expect(result?.cleanName).toBe("Kill Bill volume 1");
  });
});
