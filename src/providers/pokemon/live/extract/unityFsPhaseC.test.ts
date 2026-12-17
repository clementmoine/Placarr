/**
 * UnityFS Shader → `.frag` (Node, ADR-021 phase C).
 */
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { parseFoilScene, timeGlobals } from "@/core/render/foil/scene";
import { toWebgl2Fragment } from "@/core/render/unity/webglFragment";
import { extractShaderFragsFromBytes } from "@/lib/unity/shader";
import { loadBundleLedger } from "@/providers/pokemon/live/extract/bundleLedger";
import {
  clientVersionOf,
  keptVersionsBefore,
  multipliesTwoTimes,
  readShaderKit,
} from "@/providers/pokemon/live/foil/shaderVersions";
import { resolveLiveFoilName } from "@/providers/pokemon/live/foil/liveShaderName";
import { extractShadersBundle } from "@/providers/pokemon/live/foil/extractShadersBundle";
import { writeShaderBundleData } from "@/providers/pokemon/live/foil/shaderBundleData";
import { repoRoot } from "@/providers/shared/foilPaths";
import { readJsonFile } from "@/lib/fs/jsonFile";

describe("unity Shader (Node)", () => {
  it("toWebgl2Fragment_strips_fragment_guard_and_hlslcc_defines", () => {
    const src = [
      "#ifdef FRAGMENT",
      "#define HLSLCC_ENABLE_UNIFORM_BUFFERS 1",
      "#define UNITY_SUPPORTS_UNIFORM_LOCATION 1",
      "void main() {}",
      "#endif",
    ].join("\n");
    expect(toWebgl2Fragment(src)).toBe(
      [
        "#define HLSLCC_ENABLE_UNIFORM_BUFFERS 0",
        "#define UNITY_SUPPORTS_UNIFORM_LOCATION 0",
        "void main() {}",
        "",
      ].join("\n"),
    );
  });

  it("extracts_frags_byte_identical_to_disk", () => {
    const repo = repoRoot();
    const bundle = path.join(
      repo,
      "data/pokemon/staging/cdn-bundles/shadersbundle",
    );
    const diskDir = path.join(repo, "data/pokemon/foil/shaders");
    if (!existsSync(bundle) || !existsSync(diskDir)) return;

    const extracted = extractShaderFragsFromBytes(readFileSync(bundle), {
      resolveName: resolveLiveFoilName,
    });
    const times = timeGlobals(
      parseFoilScene(
        readJsonFile(path.join(repo, "data/pokemon/foil/scene.json")),
      ),
    ).map(({ name }) => name);
    const version = clientVersionOf(
      loadBundleLedger(path.join(repo, "data/pokemon")).contentBase,
    );
    const foilDir = path.dirname(diskDir);
    const earlier = version
      ? keptVersionsBefore(foilDir, version).map((v) =>
          readShaderKit(foilDir, v),
        )
      : [];
    // CDN 1.42+ ships me5-5 leaves (PikachuFoil, ClassicFoil, RGBFoil, …).
    expect(extracted.length).toBeGreaterThanOrEqual(24);

    for (const { foil, frag } of extracted) {
      const diskPath = path.join(diskDir, `${foil}.frag`);
      expect(existsSync(diskPath), `missing disk frag ${foil}`).toBe(true);
      const disk = readFileSync(diskPath, "utf8");
      // Un fragment qui multiplie deux temps cède la place à celui d'une version
      // antérieure, lui aussi servi tel quel (`shaderVersions.ts`).
      const allowed = multipliesTwoTimes(frag, times)
        ? [frag, ...earlier.flatMap((kit) => kit.get(foil) ?? [])]
        : [frag];
      expect(allowed.includes(disk), foil).toBe(true);
    }
  });

  it("extractShadersBundle_writes_frag_stems_like_python", async () => {
    const repo = repoRoot();
    const bundle = path.join(
      repo,
      "data/pokemon/staging/cdn-bundles/shadersbundle",
    );
    const diskStems = path.join(repo, "data/pokemon/foil/frag-stems.json");
    if (!existsSync(bundle) || !existsSync(diskStems)) return;

    const dir = mkdtempSync(path.join(tmpdir(), "placarr-unity-c-"));
    try {
      const result = await extractShadersBundle({
        shadersBundlePath: bundle,
        packDir: dir,
        skipSharedTextures: true,
      });
      expect(result.shadersWritten.length).toBeGreaterThanOrEqual(24);
      expect(readdirSync(path.join(dir, "shaders")).length).toBe(
        result.shadersWritten.length,
      );

      const stems = readJsonFile<{ stems: unknown }>(
        path.join(dir, "frag-stems.json"),
      ).stems as string[];
      const expected = readJsonFile<{ stems: unknown }>(diskStems)
        .stems as string[];
      expect(stems).toEqual(expected);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("extractShadersBundle_skips_AssetManager_when_shared_textures_exist", async () => {
    const repo = repoRoot();
    const bundle = path.join(
      repo,
      "data/pokemon/staging/cdn-bundles/shadersbundle",
    );
    const diskTex = path.join(repo, "data/pokemon/foil/textures");
    if (!existsSync(bundle) || !existsSync(diskTex)) return;

    const { cpSync } = await import("node:fs");
    const dir = mkdtempSync(path.join(tmpdir(), "placarr-unity-c-tex-"));
    try {
      cpSync(diskTex, path.join(dir, "textures"), { recursive: true });
      const t0 = Date.now();
      const result = await extractShadersBundle({
        shadersBundlePath: bundle,
        packDir: dir,
        skipFrags: true,
      });
      // Resume path: loadUnityFs (~1s) + existence checks — not a second AM typetree.
      expect(Date.now() - t0).toBeLessThan(15_000);
      expect(result.sharedTextures).toBeGreaterThan(50);
      // Texture2D count in shadersbundle (ETC/DXT/ASTC shared plates).
      expect(writeShaderBundleData(bundle, dir).textures).toBeGreaterThan(70);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
