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

describe("référence du Naruto Card Game", () => {
  it("affiche le numéro imprimé, pas la sorte de ligne", async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "naruto-cardgame-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    createLocalPrintsIndex("naruto/cardgame").writePrints([
      {
        printKey: "narutocardgame:demo-c001",
        setCode: "demo",
        number: "c001",
        cardType: "card",
        titles: [{ lang: "fr", fullName: "Chakra" }],
      },
      {
        printKey: "narutocardgame:preview-g01",
        setCode: "preview",
        number: "g01",
        cardType: "card",
        titles: [{ lang: "en", fullName: "Naruto" }],
      },
    ]);

    vi.resetModules();
    const { narutocardgameModule } = await import("./index");
    const reference = async (printKey: string) =>
      (await narutocardgameModule.lookupPrint!({ printKey }))?.reference;
    expect(await reference("narutocardgame:demo-c001")).toBe("C-001");
    expect(await reference("narutocardgame:preview-g01")).toBe("GALLERY-01");
  });
});
