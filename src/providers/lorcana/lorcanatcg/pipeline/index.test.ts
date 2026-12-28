import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

describe("lorcanatcg catalog Sync", () => {
  it("laisse cartes et produits à l'extract : ni second passage, ni force", () => {
    const src = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "index.ts"),
      "utf8",
    );
    expect(src).toMatch(/await runLorcanaFoilExtract\(argv\)/);
    expect(src).not.toMatch(
      /scrapeLorcanaCards|scrapeLorcardsProducts|runOfficialSiteProductsStep/,
    );
    expect(src).not.toMatch(/force:\s*true/);
    expect(src).not.toMatch(/argv\.includes\(["']--force["']\)/);
  });
});
