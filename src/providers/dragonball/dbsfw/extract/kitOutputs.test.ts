import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { fwKitOutputCount } from "./kitOutputs";

const roots: string[] = [];
function tree(files: string[]): { foilDir: string; cardsDir: string } {
  const root = mkdtempSync(join(tmpdir(), "fw-out-"));
  roots.push(root);
  for (const file of files) {
    const full = join(root, file);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, "x");
  }
  return { foilDir: join(root, "foil"), cardsDir: join(root, "cards") };
}

afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe("fwKitOutputCount", () => {
  it("compte les fichiers que chaque étape du kit écrit", () => {
    const dirs = tree([
      "foil/shaders/FrostCard.frag",
      "foil/shaders/UIHologram.frag",
      "foil/shaders/notes.txt",
      "foil/textures/client-a.webp",
      "foil/textures/client-a.dxt5",
      "foil/cardMaterials.json",
      "foil/shaderProps.json",
      "cards/bt1/en/bt1-001/mask.foil.webp",
      "cards/bt1/en/bt1-001/mask.holo.webp",
      "cards/bt1/en/bt1-001/art.client.webp",
      "cards/bt1/ja/bt1-001/art.client.webp",
      "cards/bt1/ja/bt1-001/art.bandai.webp",
    ]);
    expect(fwKitOutputCount("shadersOk", dirs)).toBe(2);
    expect(fwKitOutputCount("texturesOk", dirs)).toBe(2);
    expect(fwKitOutputCount("materialsOk", dirs)).toBe(2);
    expect(fwKitOutputCount("masksOk", dirs)).toBe(2);
    expect(fwKitOutputCount("facesOk", dirs)).toBe(2);
  });

  it("rend 0 sans dossier", () => {
    const dirs = tree([]);
    expect(fwKitOutputCount("masksOk", dirs)).toBe(0);
    expect(fwKitOutputCount("shadersOk", dirs)).toBe(0);
  });
});
