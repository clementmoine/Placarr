/**
 * Table des produits scellés Carddass telle que ses lecteurs la voient :
 * toutes les entrées, dans l'ordre, clés comprises. L'instantané vient de la
 * table écrite en TypeScript, avant son passage dans
 * `curated/sources/sealed-skus.json`. Un écart veut dire qu'un SKU a changé : si
 * c'est une nouvelle attestation, `vitest -u` sur ce fichier, puis relire le
 * diff ligne à ligne.
 */
import { describe, expect, it } from "vitest";

import { NARUTO_SEALED_SKUS, narutoSealedSpecs } from "./sealed";

function oneRowPerLine(rows: readonly unknown[]): string {
  return `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;
}

describe("table des scellés Carddass", () => {
  it("garde chaque entrée, dans l'ordre", async () => {
    await expect(oneRowPerLine(NARUTO_SEALED_SKUS)).toMatchFileSnapshot(
      "./fixtures/sealed-skus.jsonl",
    );
  });

  it("passe telle quelle en tête des specs du catalogue", () => {
    expect(
      narutoSealedSpecs().slice(0, NARUTO_SEALED_SKUS.length),
    ).toStrictEqual([...NARUTO_SEALED_SKUS]);
  });
});
