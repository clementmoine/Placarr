/**
 * Un provider qui fabrique des masques (`shared/cardFoilMask`) doit prouver que
 * celui de l'éditeur passe avant : un de ses tests appelle
 * `officialMaskContract`. Le jeu suivant n'y échappe pas.
 */
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const PROVIDERS = path.join(process.cwd(), "src", "providers");

const files = globSync("**/*.ts", { cwd: PROVIDERS }).filter(
  (file) => !file.startsWith(`shared${path.sep}`),
);
const rootOf = (file: string) => file.split(path.sep)[0]!;
const rootsWith = (test: boolean, pattern: RegExp) =>
  new Set(
    files
      .filter((file) => file.endsWith(".test.ts") === test)
      .filter((file) =>
        pattern.test(readFileSync(path.join(PROVIDERS, file), "utf8")),
      )
      .map(rootOf),
  );

describe("masque officiel d'abord", () => {
  const makers = rootsWith(false, /shared\/cardFoilMask\//);

  it("trouve les providers qui fabriquent des masques", () => {
    expect(makers.size).toBeGreaterThan(0);
  });

  it("chacun passe le contrat commun", () => {
    const proven = rootsWith(true, /\bofficialMaskContract\(/);
    expect([...makers].filter((root) => !proven.has(root))).toEqual([]);
  });
});
