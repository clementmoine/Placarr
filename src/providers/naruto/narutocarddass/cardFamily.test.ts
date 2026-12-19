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

  it("nomme une numérotation sans libellé propre par la famille que le pack lui déclare", () => {
    // `N-US097`, `J-US…`, `M-US…`, `C-US…` : édition US des familles N, J, M, C.
    expect(narutoCardFamily("nus")).toBe("Ninja");
    expect(narutoCardFamily("jus")).toBe("Jutsu");
    expect(narutoCardFamily("MUS")).toBe("Mission");
    expect(narutoCardFamily("cus")).toBe("Client");
    expect(narutoCardFamily("nc")).toBe("Ninja");
    // Promos : `PR-US`, cartes PS, porte-cartes `CAN`, pièces `COIN`, `EX`.
    for (const code of ["prus", "ps", "can", "coin", "ex"]) {
      expect(narutoCardFamily(code)).toBe("Promo");
    }
  });

  it("rend le code tel quel quand la famille n'est pas connue, rien sans code", () => {
    expect(narutoCardFamily("zz")).toBe("zz");
    expect(narutoCardFamily("")).toBeNull();
    expect(narutoCardFamily(null)).toBeNull();
  });

  it("est la seule table de familles du pack : la recherche lit la même", () => {
    const search = readFileSync(path.join(__dirname, "search.ts"), "utf8");
    expect(search).not.toMatch(/const CARD_FAMILY\b/);
    expect(search).toMatch(/narutoCardFamily\(/);
  });
});
