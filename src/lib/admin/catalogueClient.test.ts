import { describe, expect, it, vi } from "vitest";

const fetchStoreApksForPack = vi.hoisted(() =>
  vi.fn(async () => ({ status: "up-to-date" as const, versionCode: 42 })),
);
vi.mock("@/lib/admin/apkStoreFetch", () => ({ fetchStoreApksForPack }));
const ensureFusionWorldClientFromCdn = vi.hoisted(() =>
  vi.fn(async () => ({ skipped: false, stamp: { version: "98" } })),
);
vi.mock("@/providers/dragonball/dbsfw/cdn/ensureClient", () => ({
  ensureFusionWorldClientFromCdn,
}));

import { discoverCatalogProviderModules } from "@/core/catalog/catalog";
import { runWithSyncReport } from "@/lib/http/syncReport";

import { ensurePackClient } from "./catalogueClient";
import { cataloguePacks } from "./cataloguePacks";

function moduleForPack(packId: string) {
  return discoverCatalogProviderModules().find(
    (mdl) => mdl.catalog?.dataPack === packId && mdl.catalog.ensureClient,
  );
}

describe("ADR-026 — client du jeu déclaré par le pack", () => {
  it("tout pack à APK du store déclare ensureClient", () => {
    const apkPacks = cataloguePacks().filter((p) => p.androidPackageId);
    expect(apkPacks.length).toBeGreaterThan(0);
    for (const pack of apkPacks) {
      expect(moduleForPack(pack.id)?.catalog?.ensureClient, pack.id).toBeTypeOf(
        "function",
      );
    }
  });

  it("tout pack à APK du store épingle son signataire", () => {
    for (const pack of cataloguePacks().filter((p) => p.androidPackageId)) {
      expect(pack.androidSignerSha256, pack.id).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("APK : sonde le store du pack et rend la version", async () => {
    fetchStoreApksForPack.mockClear();
    await expect(ensurePackClient("lorcana")).resolves.toEqual({
      status: "up-to-date",
      version: "42",
    });
    expect(fetchStoreApksForPack).toHaveBeenCalledWith(
      "lorcana",
      expect.any(Object),
    );
  });

  it("une panne n'arrête rien et paraît dans le relevé de la Sync", async () => {
    const down = { status: "unavailable" as const, reason: "download failed" };
    for (const fail of [
      () => fetchStoreApksForPack.mockResolvedValueOnce(down as never),
      () =>
        fetchStoreApksForPack.mockRejectedValueOnce(
          new Error("download failed"),
        ),
    ]) {
      fail();
      const { result, sources } = await runWithSyncReport(() =>
        ensurePackClient("onepiece"),
      );
      expect(result).toEqual(down);
      expect(sources).toEqual([
        expect.objectContaining({
          source: "client du jeu (onepiece)",
          lastError: "download failed",
          status: "muet",
        }),
      ]);
    }
  });

  it("Fusion World : client CDN par la même étape", async () => {
    await expect(ensurePackClient("dragonball/fw")).resolves.toEqual({
      status: "updated",
      version: "98",
    });
    expect(ensureFusionWorldClientFromCdn).toHaveBeenCalled();
  });

  it("les autres packs ne sondent rien", async () => {
    fetchStoreApksForPack.mockClear();
    await expect(ensurePackClient("naruto/carddass")).resolves.toEqual({
      status: "skipped",
    });
    await expect(ensurePackClient(undefined)).resolves.toEqual({
      status: "skipped",
    });
    expect(fetchStoreApksForPack).not.toHaveBeenCalled();
  });
});
