import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mapTcgdexCard } from "./fetch";
import {
  correctStoredTitles,
  resetTcgdexIndexCache,
  tcgdexDbPath,
  writeTcgdexSet,
} from "./indexStore";
import { correctedTitle } from "./titleCorrections";

const KEY = "pokemon:2021swsh-12";
let dataRoot = "";
beforeEach(() => {
  dataRoot = mkdtempSync(path.join(os.tmpdir(), "placarr-titles-"));
  vi.stubEnv("PLACARR_DATA_DIR", dataRoot);
});
afterEach(() => {
  resetTcgdexIndexCache();
  rmSync(dataRoot, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

function write(name: string) {
  writeTcgdexSet({
    cardsRoot: path.join(dataRoot, "cards"),
    set: {
      setId: "2021swsh",
      lang: "fr",
      name: "Collection McDonald's 2021",
      serieName: null,
      releasedAt: null,
      totalCount: 25,
      officialCount: 25,
    },
    prints: [
      {
        printKey: KEY,
        setId: "2021swsh",
        localId: "12",
        providerId: "2021swsh-12",
        imageBaseUrl: null,
      },
    ],
    titles: [
      { printKey: KEY, lang: "fr", name, setName: null, serieName: null },
    ],
  });
}

function storedName(update?: string): string {
  const db = new DatabaseSync(tcgdexDbPath());
  try {
    if (update) db.prepare("UPDATE print_titles SET name = ?").run(update);
    return String(db.prepare("SELECT name FROM print_titles").get()?.name);
  } finally {
    db.close();
  }
}

describe("titres faux de TCGdex", () => {
  it("rend le titre imprimé, dans la seule langue relevée", () => {
    expect(correctedTitle(KEY, "fr", "Chimpenfeu")).toBe("Ouisticram");
    expect(correctedTitle(KEY, "en", "Chimchar")).toBe("Chimchar");
    // Le vrai Chimpenfeu (Monferno) garde son nom.
    expect(correctedTitle("pokemon:sv06-32", "fr", "Chimpenfeu")).toBe(
      "Chimpenfeu",
    );
  });

  it("laisse la source faire foi dès qu'elle ne porte plus l'erreur", () => {
    expect(correctedTitle(KEY, "fr", "Ouisticram")).toBe("Ouisticram");
    expect(correctedTitle(KEY, "fr", "Autre")).toBe("Autre");
  });

  it("corrige la fiche lue en direct", () => {
    const raw = {
      id: "2021swsh-12",
      localId: "12",
      name: "Chimpenfeu",
      set: { id: "2021swsh" },
    };
    expect(mapTcgdexCard(raw, "fr")?.name).toBe("Ouisticram");
  });

  it("corrige l'index à l'écriture, et une ligne écrite avant", () => {
    write("Chimpenfeu");
    expect(storedName()).toBe("Ouisticram");
    storedName("Chimpenfeu");
    expect(correctStoredTitles()).toBe(1);
    expect(correctStoredTitles()).toBe(0);
    expect(storedName()).toBe("Ouisticram");
  });
});
