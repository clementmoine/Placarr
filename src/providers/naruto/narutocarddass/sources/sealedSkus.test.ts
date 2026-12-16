import { describe, expect, it } from "vitest";

import sealedSkusJson from "../curated/sources/sealed-skus.json";
import { loadNarutoCuratedSkus, parseNarutoCuratedSkus } from "./sealedSkus";

type Row = Record<string, unknown>;

/** Copie du vrai fichier avec sa première entrée retouchée. */
function withFirstRow(patch: Row): unknown {
  const [first, ...rest] = sealedSkusJson.skus;
  return { ...sealedSkusJson, skus: [{ ...first, ...patch }, ...rest] };
}

describe("curated/sources/sealed-skus.json", () => {
  it("rend toutes les entrées du fichier, dans l'ordre", () => {
    const { beforeDerived, afterDerived } = loadNarutoCuratedSkus();
    expect(
      [...beforeDerived, ...afterDerived].map((spec) => spec.slug),
    ).toEqual(sealedSkusJson.skus.map((row) => row.slug));
    expect(beforeDerived.at(-1)?.slug).toBe(
      sealedSkusJson.derivedDisplaysAfter,
    );
  });

  it("garde les notes dans le fichier, hors des specs", () => {
    const { beforeDerived, afterDerived } = loadNarutoCuratedSkus();
    expect(sealedSkusJson.skus.some((row) => "notes" in row)).toBe(true);
    expect(
      [...beforeDerived, ...afterDerived].some((spec) => "notes" in spec),
    ).toBe(false);
  });

  it.each<[string, Row]>([
    ["un nom absent", { name: undefined }],
    ["une famille inconnue", { kind: "sachet" }],
    ["un dossier de staging inconnu", { stagingKind: "ailleurs" }],
    ["un compte de cartes en texte", { declaredCardCount: "8" }],
    ["un champ mal orthographié", { declaredCardcount: 8 }],
    ["un slug en double", { slug: sealedSkusJson.skus[1]!.slug }],
  ])("refuse %s", (_label, patch) => {
    expect(() => parseNarutoCuratedSkus(withFirstRow(patch))).toThrow();
  });

  it("refuse un point d'insertion qui n'existe pas", () => {
    expect(() =>
      parseNarutoCuratedSkus({
        ...sealedSkusJson,
        derivedDisplaysAfter: "inconnu",
      }),
    ).toThrow(/slug inconnu/);
  });
});
