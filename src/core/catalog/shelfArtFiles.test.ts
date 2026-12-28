import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { httpGet } from "@/lib/http/httpClient";
import {
  shelfArtFileKey,
  shelfArtFilePath,
  syncShelfArtFiles,
} from "./shelfArtFiles";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));
vi.mock("@/core/enrich/media/remoteImageDiskCache", () => ({
  findCachedRemoteImageUpload: vi.fn(() => null),
}));
// Le Referer vient du registre (la source qui sert ce CDN), jamais d'une
// adresse écrite ici.
vi.mock("@/core/enrich/media/remoteProxy", () => ({
  remoteImageRequestHeaders: (url: string) => ({
    Referer: `referer-for:${new URL(url).host}`,
  }),
}));
// Les adresses permises viennent du registre, elles aussi.
vi.mock("./shelfArtOrigins", () => ({
  shelfArtOriginFor: (url: string) =>
    url.startsWith("https://assets.iisu.network/")
      ? { url: new URL(url), origin: { prefix: "", minIntervalMs: 250 } }
      : null,
}));

describe("syncShelfArtFiles", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "placarr-shelf-art-"));
    vi.stubEnv("PLACARR_DATA_DIR", directory);
  });

  afterEach(async () => {
    vi.resetAllMocks();
    vi.unstubAllEnvs();
    await rm(directory, { recursive: true, force: true });
  });

  it("downloads an original once and creates each associated WebP preview", async () => {
    const url = "https://assets.iisu.network/raw/logo.png";
    const variants = ["1", "2"].map((id) => ({
      url,
      previewUrl: `https://assets.iisu.network/thumbnail/${id}.webp`,
    }));
    const png = await sharp({
      create: { width: 20, height: 15, channels: 4, background: "red" },
    })
      .png()
      .toBuffer();
    vi.mocked(httpGet).mockResolvedValueOnce({ data: png } as never);

    await expect(syncShelfArtFiles(variants)).resolves.toBe(0);
    expect(
      await readFile(shelfArtFilePath(shelfArtFileKey(url), "originals")!),
    ).toEqual(png);
    for (const { previewUrl } of variants) {
      const image = await readFile(
        shelfArtFilePath(shelfArtFileKey(previewUrl), "previews")!,
      );
      expect((await sharp(image).metadata()).format).toBe("webp");
    }
    await expect(syncShelfArtFiles(variants)).resolves.toBe(0);
    expect(httpGet).toHaveBeenCalledOnce();
    expect(httpGet).toHaveBeenCalledWith(
      url,
      expect.objectContaining({
        headers: { Referer: "referer-for:assets.iisu.network" },
        minIntervalMs: 250,
      }),
    );
  });

  it("accepte un logo de très grandes dimensions", async () => {
    // Logo « Mario » de Commons : 7 ko de SVG, 10 883 × 5 096 déclarés.
    const url = "https://assets.iisu.network/raw/mario.svg";
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10883 5096"><rect width="5000" height="5096"/></svg>',
    );
    vi.mocked(httpGet).mockResolvedValueOnce({ data: svg } as never);

    await expect(syncShelfArtFiles([{ url }])).resolves.toBe(0);
    const preview = shelfArtFilePath(shelfArtFileKey(url), "previews")!;
    expect(await sharp(preview).metadata()).toMatchObject({
      width: 384,
      height: 180,
    });
  });

  it("ne télécharge rien hors des adresses déclarées par les sources", async () => {
    await expect(
      syncShelfArtFiles([{ url: "http://169.254.169.254/latest/meta-data" }]),
    ).resolves.toBe(1);
    expect(httpGet).not.toHaveBeenCalled();
  });

  it("rejects unsafe file identifiers", () => {
    expect(
      shelfArtFilePath("../licences-loot.snapshot", "originals"),
    ).toBeNull();
  });

  it("stops making remote requests after an access denial", async () => {
    const assets = Array.from({ length: 10 }, (_, n) => ({
      url: `https://assets.iisu.network/logo/${n}.png`,
    }));
    vi.mocked(httpGet).mockRejectedValue({
      response: { status: 403 },
      message: "HTTP 403",
    });

    await expect(syncShelfArtFiles(assets)).resolves.toBe(10);
    expect(httpGet).toHaveBeenCalledTimes(4);
  });
});
