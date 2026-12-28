import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

import { httpGet } from "@/lib/http/httpClient";

import { cardArt } from "../../../../tests/helpers/cardArt";

import { fillBandaiTcgPlusHoles, type BandaiTcgPlusHole } from "./faces";
import type { BandaiTcgPlusCard } from "./list";

const mockedGet = vi.mocked(httpGet);
const PACK = "test-pack";
let tmp: string;
let cardDir: string;

beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "tcgplus-faces-"));
  cardDir = path.join(tmp, "card");
  vi.stubEnv("PLACARR_DATA_DIR", tmp);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

const entry = (id: number): BandaiTcgPlusCard => ({
  id,
  number: "BT1-001",
  name: "",
  image: `https://files.test/${id}.png`,
  back: `https://files.test/${id}-back.png`,
});

function serve(files: Record<string, Buffer>) {
  mockedGet.mockReset();
  mockedGet.mockImplementation((async (url: string) => {
    const data = files[path.basename(url)];
    if (data) return { status: 200, data };
    throw { response: { status: 404 } };
  }) as never);
}

async function hole(
  over: Partial<BandaiTcgPlusHole> = {},
): Promise<BandaiTcgPlusHole> {
  const reference = path.join(tmp, "art.official.png");
  writeFileSync(reference, await cardArt(1, { format: "png" }));
  return {
    print: "fr:game:bt1-001",
    role: "art",
    cardDir,
    reference,
    candidates: [entry(1), entry(2)],
    ...over,
  };
}
const fill = (holes: BandaiTcgPlusHole[]) =>
  fillBandaiTcgPlusHoles(PACK, holes, { delayMs: 0 });
const big = { width: 640, height: 893, format: "png" } as const;

describe("fillBandaiTcgPlusHoles", () => {
  it("prend, parmi les entrées du numéro, celle qui montre ce tirage", async () => {
    serve({
      "1.png": await cardArt(2, big),
      "2.png": await cardArt(1, { ...big, margin: 40 }),
    });
    const holes = [await hole()];
    expect(await fill(holes)).toMatchObject({ written: 1 });
    const file = path.join(cardDir, "art.tcgplus-sample.webp");
    // La marge transparente est ôtée.
    expect(await sharp(file).metadata()).toMatchObject({
      width: 640,
      height: 893,
    });
    mockedGet.mockClear();
    expect(await fill(holes)).toMatchObject({ known: 1, written: 0 });
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("n'écrit rien sans preuve", async () => {
    serve({ "1.png": await cardArt(2, big), "2.png": await cardArt(3, big) });
    expect(await fill([await hole()])).toMatchObject({
      written: 0,
      unproven: 1,
    });
    expect(readdirSync(tmp)).not.toContain("card");
  });

  it("comble une face éveillée avec le verso de la source", async () => {
    serve({ "1-back.png": await cardArt(1, big) });
    await fill([await hole({ role: "back", candidates: [entry(1)] })]);
    expect(readdirSync(cardDir)).toEqual(["back.tcgplus-sample.webp"]);
  });

  it("redemande plus tard une image qui n'a pas répondu", async () => {
    serve({ "1.png": await cardArt(2, big) });
    const holes = [await hole()];
    expect(await fill(holes)).toMatchObject({ failed: 1 });
    serve({ "1.png": await cardArt(2, big), "2.png": await cardArt(1, big) });
    expect(await fill(holes)).toMatchObject({ written: 1 });
  });

  it("s'arrête quand l'hôte ne répond plus", async () => {
    serve({});
    const holes = await Promise.all(
      [1, 2, 3, 4].map((n) => hole({ print: `fr:game:bt1-00${n}` })),
    );
    await expect(
      fill(
        holes.map((h, i) => ({
          ...h,
          candidates: [entry(i * 2), entry(i * 2 + 1)],
        })),
      ),
    ).rejects.toThrow("refusées de suite");
  });
});
