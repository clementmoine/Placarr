import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { narutoCardFamily } from "./identity";

describe("narutoCardFamily", () => {
  it("nomme la famille d'après le préfixe du numéro, quelle que soit la casse", () => {
    expect(narutoCardFamily("ni")).toBe("Ninja");
    expect(narutoCardFamily("TA")).toBe("Tactique");
    expect(narutoCardFamily("j")).toBe("Jutsu");
    expect(narutoCardFamily("shi")).toBe("忍伝");
    expect(narutoCardFamily("mju")).toBe("術伝");
  });

  it("rend le code tel quel quand la famille n'est pas connue, rien sans code", () => {
    expect(narutoCardFamily("mus")).toBe("mus");
    expect(narutoCardFamily("")).toBeNull();
    expect(narutoCardFamily(null)).toBeNull();
  });

  it("est la seule table de familles du pack : la recherche lit la même", () => {
    const search = readFileSync(path.join(__dirname, "search.ts"), "utf8");
    expect(search).not.toMatch(/const CARD_FAMILY\b/);
    expect(search).toMatch(/narutoCardFamily\(/);
  });
});
