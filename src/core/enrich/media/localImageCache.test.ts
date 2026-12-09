import { mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  filterOutFlatImageAttachments,
  perceptualHashForAsset,
  readAttachmentImageMetrics,
} from "./imageAssets";
import { readFileImageMetrics } from "./imageMetrics";

vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs/promises")>();
  return { ...fs, readFile: vi.fn(fs.readFile) };
});

const url = "/uploads/cover.png";
let root: string;
let file: string;
const attachment = { type: "cover" as const, url };

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "placarr-local-image-"));
  await mkdir(join(root, "uploads"));
  file = join(root, "uploads", "cover.png");
  vi.stubEnv("PLACARR_DATA_DIR", root);
  vi.mocked(readFile).mockClear();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { force: true, recursive: true });
});

async function writeGradient(output: string, width: number, height: number) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 3;
      pixels[offset] = Math.floor((255 * x) / width);
      pixels[offset + 1] = Math.floor((255 * y) / height);
      pixels[offset + 2] = 100;
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(output);
}

it("reads a newly downloaded file and shares its bytes across concurrent analyses", async () => {
  expect(await perceptualHashForAsset(url)).toBeNull();
  expect(await readAttachmentImageMetrics(url)).toBeNull();
  await writeGradient(file, 160, 240);

  const [hash, metrics, kept, standalone] = await Promise.all([
    perceptualHashForAsset(url),
    readAttachmentImageMetrics(url + "?v=1"),
    filterOutFlatImageAttachments([attachment]),
    readFileImageMetrics(file),
  ]);

  expect(hash).toMatch(/^[01]{64}$/);
  expect(metrics).toMatchObject({ width: 160, height: 240 });
  expect(standalone).toEqual({ width: 160, height: 240 });
  expect(kept).toEqual([attachment]);
  expect(await perceptualHashForAsset(url + "?v=2")).toBe(hash);
  expect(
    vi.mocked(readFile).mock.calls.filter(([path]) => path === file),
  ).toHaveLength(1);
});

it("remeasures an atomically replaced file under the same media URL", async () => {
  await writeGradient(file, 160, 240);
  const oldHash = await perceptualHashForAsset(url);
  expect(await readAttachmentImageMetrics(url)).toMatchObject({
    width: 160,
    height: 240,
  });
  expect(await filterOutFlatImageAttachments([attachment])).toEqual([
    attachment,
  ]);

  const replacement = join(root, "replacement.png");
  await sharp({
    create: { width: 190, height: 230, channels: 3, background: "#ffffff" },
  })
    .png()
    .toFile(replacement);
  await rename(replacement, file);

  expect(await perceptualHashForAsset(url)).not.toBe(oldHash);
  expect(await readAttachmentImageMetrics(url)).toMatchObject({
    width: 190,
    height: 230,
  });
  expect(await filterOutFlatImageAttachments([attachment])).toEqual([]);
});

it("allows retry after a transient local read failure", async () => {
  await writeGradient(file, 160, 240);
  vi.mocked(readFile).mockRejectedValueOnce(
    new Error("Transient read failure"),
  );
  expect(await readFileImageMetrics(file)).toBeNull();
  expect(await readFileImageMetrics(file)).toEqual({ width: 160, height: 240 });
});
