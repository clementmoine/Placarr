import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { installDbsJccDeckcardmaniaRarity } from "./deckcardmania";

it("pose la rareté sur la carte à lettre, sans titre français emprunté", () => {
  const root = mkdtempSync(path.join(tmpdir(), "jcc-dcm-rarity-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  const index = createLocalPrintsIndex("dragonball/jcc");
  try {
    index.writePrints([
      {
        printKey: "dbsjcc:part1-d0012a",
        setCode: "part1",
        number: "d0012a",
        cardType: "d",
        titles: [{ lang: "fr", fullName: "Général rouge" }],
      },
      {
        printKey: "dbsjcc:part1-d0046",
        setCode: "part1",
        number: "d0046",
        cardType: "part1",
        titles: [{ lang: "ja", fullName: "孫悟飯" }],
      },
    ]);
    const ledgerPath = path.join(root, "dcm.json");
    writeFileSync(
      ledgerPath,
      JSON.stringify({
        albums: [
          {
            setHint: "part1",
            rares: ["D-12"],
            holos: ["D-46"],
            gallery: [],
          },
        ],
      }),
    );

    expect(
      installDbsJccDeckcardmaniaRarity(index, { ledgerPath }),
    ).toMatchObject({ listed: 2, stamped: 2 });
    expect(
      index.lookupRow("dbsjcc:part1-d0012a", { language: "fr" }),
    ).toMatchObject({ fullName: "Général rouge", rarity: "Rare" });
    // Aucun titre français attesté : la rareté va sur le titre japonais.
    expect(
      index.lookupRow("dbsjcc:part1-d0046", { language: "fr" }),
    ).toMatchObject({ lang: "ja", fullName: "孫悟飯", rarity: "Holo" });
  } finally {
    index.resetCache();
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});
