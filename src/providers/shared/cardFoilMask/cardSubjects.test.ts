import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { cardSubjects, writeFoilMask } from "./cardSubjects";
import { MASK_FRAME } from "./foilMask";
import { SUBJECT_MODEL } from "./subjectModel";

const WINDOW = [100, 100, 200, 200] as const;
let root: string;
let face: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "foil-subjects-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  face = path.join(root, "face.png");
  fs.writeFileSync(face, "scan");
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

/** Un détourage déjà calculé : les `lit` premières lignes sont le sujet. */
async function keep(cardId: string, lit: number) {
  const dir = path.join(
    root,
    "pack",
    "staging",
    "foil-subjects",
    SUBJECT_MODEL.version,
  );
  fs.mkdirSync(dir, { recursive: true });
  await sharp(
    Buffer.from(
      Uint8Array.from({ length: 100 * 100 }, (_, i) =>
        i < lit * 100 ? 255 : 0,
      ),
    ),
    { raw: { width: 100, height: 100, channels: 1 } },
  )
    .png()
    .toFile(path.join(dir, `${cardId}.png`));
}

it("reprend un détourage gardé sans rouvrir le modèle", async () => {
  await keep("a", 40);
  const subjects = cardSubjects({ packId: "pack", budgetMs: -1 });
  const mask = await subjects.maskOf("a", face, { window: WINDOW });
  const at = (y: number) =>
    (mask as Uint8Array)[y * MASK_FRAME.width + WINDOW[0]];
  expect([at(100), at(150), at(300)]).toEqual([0, 255, 0]);
  await subjects.close();
});

it("remet à plus tard sans temps, ou quand le cadrage a changé", async () => {
  await keep("a", 40);
  const subjects = cardSubjects({ packId: "pack", budgetMs: -1 });
  expect(await subjects.subjectOf("b", face, WINDOW)).toBe("later");
  expect(await subjects.subjectOf("a", face, [0, 0, 50, 50])).toBe("later");
});

it("ne reprend pas pour un objet le détourage d'un personnage", async () => {
  await keep("a", 40);
  const subjects = cardSubjects({ packId: "pack", budgetMs: -1 });
  const layout = { window: WINDOW, depicts: "object" } as const;
  expect(await subjects.maskOf("a", face, layout)).toBe("later");
  await keep("a.object", 40);
  expect(await subjects.maskOf("a", face, layout)).toBeInstanceOf(Uint8Array);
});

it("refuse un sujet qui remplit la fenêtre, sauf s'il est relu", async () => {
  await keep("a", 95);
  const of = (reviewed?: ReadonlySet<string>) =>
    cardSubjects({ packId: "pack", budgetMs: -1, reviewed }).subjectOf(
      "a",
      face,
      WINDOW,
    );
  expect(await of()).toBe("unclear");
  expect(await of(new Set(["a"]))).toHaveLength(100 * 100);
});

it("n'ouvre rien quand seule la mise en page compte", async () => {
  const subjects = cardSubjects({ packId: "pack", budgetMs: -1 });
  const mask = await subjects.maskOf("z", face, {
    window: WINDOW,
    zone: "body",
  });
  const file = path.join(root, "masks", "z", "mask.webp");
  await writeFoilMask(file, mask as Uint8Array);
  const { width, height } = await sharp(file).metadata();
  expect({ width, height }).toEqual({ ...MASK_FRAME });
});
