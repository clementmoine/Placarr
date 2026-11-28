import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { learnSetCrosswalk } from "./learnSetCrosswalk";
import {
  readSetCrosswalk,
  setCrosswalkFileName,
  writeSetCrosswalk,
} from "./store";

describe("setCrosswalk store", () => {
  let previous: string | undefined;
  let root: string;

  beforeEach(() => {
    previous = process.env.PLACARR_DATA_DIR;
    root = mkdtempSync(path.join(os.tmpdir(), "crosswalk-store-"));
    process.env.PLACARR_DATA_DIR = root;
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.PLACARR_DATA_DIR;
    else process.env.PLACARR_DATA_DIR = previous;
  });

  it("écrit sous data/<pack>/sources et relit le même crosswalk", () => {
    const crosswalk = learnSetCrosswalk({
      sourceId: "demo",
      lang: "fr",
      observedAt: "2026-11-28T00:00:00.000Z",
      sourceSets: [
        {
          code: "A",
          url: "https://source.test/A",
          cards: ["Un", "Deux", "Trois"].map((title, i) => ({
            number: String(i + 1),
            title,
            key: String(i + 1),
          })),
        },
      ],
      catalogueSets: [
        {
          setId: "a1",
          cards: ["Un", "Deux", "Trois"].map((title, i) => ({
            localId: String(i + 1),
            title,
          })),
        },
      ],
    });
    const file = writeSetCrosswalk("demopack", crosswalk);
    expect(file).toBe(
      path.join(root, "demopack", "sources", "demo-set-crosswalk.fr.json"),
    );
    expect(readSetCrosswalk("demopack", "demo", "fr")).toEqual(crosswalk);
  });

  it("rend null sans fichier ou sur un fichier illisible", () => {
    expect(readSetCrosswalk("demopack", "absent", "fr")).toBeNull();
    const dir = path.join(root, "demopack", "sources");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, setCrosswalkFileName("broken", "fr")), "{");
    expect(readSetCrosswalk("demopack", "broken", "fr")).toBeNull();
  });
});
