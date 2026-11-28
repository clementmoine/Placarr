import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { learnSetCrosswalk } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";

import { fillPkmcardsFaces } from "../faces";
import { pkmcardsCrosswalkSourceSets } from "./crosswalk";

function tile(slug: string, name: string): DbscardsIndexEntry {
  return {
    itemId: slug,
    slug,
    ref: null,
    sku: null,
    name,
    lang: "fr",
    priceText: null,
    price: null,
    currency: null,
    priceDeltaText: null,
    priceDelta: null,
    imageFront: `https://example.test/${slug}.webp`,
    imageBack: null,
  };
}

describe("fillPkmcardsFaces avec crosswalk", () => {
  it("range chaque tuile `sv` dans son vrai set, laisse le reste hors map", async () => {
    const entries = [
      tile("sv-fr-001-ecarlate-et-violet-promos-poussacha", "Poussacha"),
      tile("sv-fr-002-ecarlate-et-violet-promos-chochodile", "Chochodile"),
      tile("sv-fr-003-ecarlate-et-violet-promos-coiffeton", "Coiffeton"),
      tile("sv-fr-001-platine-vainqueurs-supremes-absol", "Absol"),
      tile("sv-fr-002-platine-vainqueurs-supremes-blindalys", "Blindalys"),
      tile("sv-fr-003-platine-vainqueurs-supremes-charmina", "Charmina"),
      // Titre qui ne concorde avec rien : honnêtement hors map.
      tile("sv-fr-004-platine-vainqueurs-supremes-inconnu", "Inconnu"),
    ];
    const crosswalk = learnSetCrosswalk({
      sourceId: "pkmcards",
      lang: "fr",
      observedAt: "2026-11-28T00:00:00.000Z",
      sourceSets: pkmcardsCrosswalkSourceSets(entries, "fr"),
      catalogueSets: [
        {
          setId: "svp",
          cards: [
            { localId: "001", title: "Poussacha" },
            { localId: "002", title: "Chochodile" },
            { localId: "003", title: "Coiffeton" },
          ],
        },
        {
          setId: "pl3",
          cards: [
            { localId: "1", title: "Absol" },
            { localId: "2", title: "Blindalys" },
            { localId: "3", title: "Charmina" },
            { localId: "4", title: "Démolosse" },
          ],
        },
      ],
    });

    // Faces déjà posées là où chaque tuile doit aller : aucun téléchargement.
    const root = mkdtempSync(path.join(os.tmpdir(), "pkm-crosswalk-"));
    for (const dir of [
      ["svp", "001"],
      ["svp", "002"],
      ["svp", "003"],
      ["pl3", "001"],
      ["pl3", "002"],
      ["pl3", "003"],
    ]) {
      const cardDir = path.join(root, "fr", ...dir);
      mkdirSync(cardDir, { recursive: true });
      writeFileSync(path.join(cardDir, "art.pkmcards.webp"), "have");
    }

    const report = await fillPkmcardsFaces({
      cardsRoot: root,
      entries,
      downloadDelayMs: 0,
      resolveCrosswalk: () => crosswalk,
    });
    expect(report.skipped).toBe(6);
    expect(report.unmapped).toBe(1);
    expect(report.tried).toBe(0);
  });
});
