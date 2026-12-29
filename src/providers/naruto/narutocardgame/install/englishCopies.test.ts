import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";

import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import { dropEnglishFaceCopies } from "./englishCopies";

const PRINT = "narutocardgame:n01-n010";
let root = "";

function face(lang: string, art: string, bytes: string): string {
  const dir = packCardDir(NARUTO_CARDGAME_PACK_ID, {
    set: "n01",
    lang,
    card: "n010",
  });
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, art);
  writeFileSync(file, bytes);
  return file;
}

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "naruto-cardgame-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("visuels anglais rangés sous une autre langue", () => {
  it("retire la copie, garde l'anglais et une vraie face de la langue", () => {
    const english = face("en", "art.nindodb.webp", "anglais");
    const copyFr = face("fr", "art.nindodb.webp", "anglais");
    const copyJa = face("ja", "art.nindodb.webp", "anglais");
    face("en", "art.bandai.webp", "anglais");
    const japanese = face("ja", "art.bandai.webp", "japonais");
    const cleared: unknown[] = [];

    const dropped = dropEnglishFaceCopies({
      listRowsForLanguage: () => [{ printKey: PRINT }] as never,
      clearArts: ((rows: unknown[]) => cleared.push(...rows)) as never,
    });

    expect(dropped).toBe(2);
    expect(
      [english, copyFr, copyJa, japanese].map((f) => existsSync(f)),
    ).toEqual([true, false, false, true]);
    expect(cleared).toEqual([
      { printKey: PRINT, lang: "fr", art: "art.nindodb.webp" },
      { printKey: PRINT, lang: "ja", art: "art.nindodb.webp" },
    ]);
  });
});
