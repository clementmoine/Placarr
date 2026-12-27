/** La référence affichée porte le code du set, jamais le type de carte. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

let root = "";
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe("référence Yu-Gi-Oh!", () => {
  it("garde le set quand la source range la sorte de carte (magie, monstre…)", async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "yugioh-ref-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    createLocalPrintsIndex("yugioh").writePrints([
      {
        printKey: "yugioh:blmr-fr086",
        setCode: "blmr",
        number: "fr086",
        cardType: "spell",
        titles: [{ lang: "fr", fullName: "Trou Noir" }],
      },
    ]);

    vi.resetModules();
    const { yugiohModule } = await import("./index");
    const hit = await yugiohModule.lookupPrint!({
      printKey: "yugioh:blmr-fr086",
      language: "fr",
    });
    expect(hit?.reference).toBe("BLMR-FR086");
  });
});
