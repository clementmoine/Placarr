import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  foilKitStepFresh,
  readFwClientStamp,
  updateFwClientKit,
  type FwClientStamp,
} from "./ensureClient";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";

function writeStamp(root: string, stamp: FwClientStamp): void {
  mkdirSync(root, { recursive: true });
  writeJsonFile(join(root, "version.json"), stamp);
}

describe("foilKitStepFresh", () => {
  const stamp: FwClientStamp = {
    version: "97",
    buildId: "b",
    stem: "s",
    volumeCount: 1,
    fetchedAt: "2026-01-01T00:00:00.000Z",
    kit: { facesOk: true, shadersOk: true },
  };

  it("skips when kit step is ok and no force/filter", () => {
    expect(foilKitStepFresh(stamp, "facesOk")).toBe(true);
    expect(foilKitStepFresh(stamp, "shadersOk")).toBe(true);
    expect(foilKitStepFresh(stamp, "masksOk")).toBe(false);
  });

  it("does not skip under force, limit, or match", () => {
    expect(foilKitStepFresh(stamp, "facesOk", { force: true })).toBe(false);
    expect(foilKitStepFresh(stamp, "facesOk", { limit: 10 })).toBe(false);
    expect(foilKitStepFresh(stamp, "facesOk", { match: "ST01" })).toBe(false);
  });

  it("refait les faces quand la recette de rendu a changé pour la même version du client", () => {
    const withRecipe = {
      ...stamp,
      kit: { ...stamp.kit, facesRecipe: "cpu-lanczos-v1" },
    };
    expect(
      foilKitStepFresh(withRecipe, "facesOk", {
        facesRecipe: "cpu-lanczos-v1",
      }),
    ).toBe(true);
    expect(
      foilKitStepFresh(withRecipe, "facesOk", {
        facesRecipe: "cpu-lanczos-v2",
      }),
    ).toBe(false);
    // Tampon d'avant la recette (bake WebGL) : à refaire.
    expect(
      foilKitStepFresh(stamp, "facesOk", { facesRecipe: "cpu-lanczos-v1" }),
    ).toBe(false);
  });

  it("does not skip without stamp/kit", () => {
    expect(foilKitStepFresh(null, "facesOk")).toBe(false);
    expect(foilKitStepFresh({ ...stamp, kit: undefined }, "facesOk")).toBe(
      false,
    );
  });

  it("rejoue une étape dont des fichiers ont disparu du disque", () => {
    const withOutputs: FwClientStamp = {
      ...stamp,
      kit: { ...stamp.kit, outputs: { shadersOk: 9 } },
    };
    expect(
      foilKitStepFresh(withOutputs, "shadersOk", { outputsOnDisk: 9 }),
    ).toBe(true);
    expect(
      foilKitStepFresh(withOutputs, "shadersOk", { outputsOnDisk: 12 }),
    ).toBe(true);
    expect(
      foilKitStepFresh(withOutputs, "shadersOk", { outputsOnDisk: 8 }),
    ).toBe(false);
  });

  it("sans compte enregistré, rejoue seulement si le disque est vide", () => {
    expect(foilKitStepFresh(stamp, "facesOk", { outputsOnDisk: 1 })).toBe(true);
    expect(foilKitStepFresh(stamp, "facesOk", { outputsOnDisk: 0 })).toBe(
      false,
    );
  });
});

describe("updateFwClientKit", () => {
  it("fusionne les comptes de fichiers d'étape en étape", () => {
    const root = mkdtempSync(join(tmpdir(), "fw-kit-"));
    writeStamp(root, {
      version: "97",
      buildId: "build",
      stem: "stem",
      volumeCount: 3,
      fetchedAt: "2026-01-01T00:00:00.000Z",
    });
    updateFwClientKit({ shadersOk: true, outputs: { shadersOk: 9 } }, root);
    const next = updateFwClientKit(
      { masksOk: true, outputs: { masksOk: 7153 } },
      root,
    );
    expect(next?.kit?.outputs).toEqual({ shadersOk: 9, masksOk: 7153 });
  });

  it("merges kit flags onto the CDN version stamp", () => {
    const root = mkdtempSync(join(tmpdir(), "fw-kit-"));
    writeStamp(root, {
      version: "97",
      buildId: "build",
      stem: "stem",
      volumeCount: 3,
      fetchedAt: "2026-01-01T00:00:00.000Z",
    });

    const next = updateFwClientKit({ facesOk: true, shadersOk: true }, root);
    expect(next?.kit?.facesOk).toBe(true);
    expect(next?.kit?.shadersOk).toBe(true);
    expect(next?.version).toBe("97");

    updateFwClientKit({ masksOk: true }, root);
    const disk = readFwClientStamp(root);
    expect(disk?.kit?.facesOk).toBe(true);
    expect(disk?.kit?.masksOk).toBe(true);
    expect(disk?.kit?.updatedAt).toBeTruthy();

    const raw = readJsonFile<FwClientStamp>(join(root, "version.json"));
    expect(raw.kit?.texturesOk).toBeUndefined();
  });
});
