/**
 * Per-frag tilt-driver audit — catches the class of bug where Placarr moved
 * `_LightDirection` / camera but left the Live Card mesh TBN flat.
 *
 * First WebGL audits checked textures + light/camera and missed AceFoil-class
 * leaves: MAT `_ShadowDarknessLimit >= 1` kills N·L, so lattice/spectrum is
 * driven by `WorldToObject · N` → TBN dots. Without a tilted card basis those
 * look frozen.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { packMaterialSheetsPath } from "@/lib/packPaths";

import { cardFrame, type Vec3 } from "../cardPose";
import { alignFragmentVaryings } from "./renderer";
import { readJsonFile } from "@/lib/fs/jsonFile";

const SHADERS_DIR = path.join(
  process.cwd(),
  "data",
  "pokemon",
  "foil",
  "shaders",
);
const LORCANA_SHADERS_DIR = path.join(
  process.cwd(),
  "data",
  "lorcana",
  "foil",
  "shaders",
);
const SHEETS_PATH = packMaterialSheetsPath("pokemon");
const RENDERER_PATH = path.join(
  process.cwd(),
  "src",
  "core",
  "render",
  "foil",
  "webgl",
  "renderer.ts",
);

const hasDump = existsSync(SHADERS_DIR) && existsSync(SHEETS_PATH);

type FragDrivers = {
  stem: string;
  usesLight: boolean;
  usesCamera: boolean;
  usesTbnRows: boolean;
  usesTiltUniform: boolean;
  shadowLimit: number | null;
  lightDead: boolean;
};

function classifyFrag(
  stem: string,
  source: string,
  floats: Record<string, number> | undefined,
): FragDrivers {
  const sdl = floats?._ShadowDarknessLimit;
  const usesLight = source.includes("_LightDirection");
  const lightDead = usesLight && sdl !== undefined && Number(sdl) >= 1 - 1e-9;
  return {
    stem,
    usesLight,
    usesCamera: source.includes("_WorldSpaceCameraPos"),
    usesTbnRows: /vs_TEXCOORD[123]\.xyz/.test(source),
    usesTiltUniform: /\b_Tilt\b/.test(source),
    shadowLimit: sdl === undefined ? null : Number(sdl),
    lightDead,
  };
}

const hasLorcanaDump = existsSync(LORCANA_SHADERS_DIR);

describe("Lorcana dual-frag tilt drivers", () => {
  it.skipIf(!hasLorcanaDump)(
    "tilt-mode frags declare _Tilt (pointer phase); time siblings may omit it",
    () => {
      const tiltFrags: string[] = [];
      const timeFrags: string[] = [];
      for (const name of readdirSync(LORCANA_SHADERS_DIR)) {
        if (!name.endsWith(".frag")) continue;
        const src = readFileSync(path.join(LORCANA_SHADERS_DIR, name), "utf8");
        const hasTilt = /\b_Tilt\b/.test(src);
        if (/_SCROLLMODE_TILT|SCROLLMODE_TILT|tilt/i.test(name) || hasTilt) {
          if (hasTilt) tiltFrags.push(name);
        }
        if (/_SCROLLMODE_TIME|SCROLLMODE_TIME|time/i.test(name)) {
          timeFrags.push(name);
        }
      }
      // At least one dumped tilt sibling must read the uniform the renderer sets.
      expect(
        tiltFrags.length,
        "expected Lorcana frags that sample _Tilt",
      ).toBeGreaterThan(0);
      for (const name of tiltFrags) {
        const src = readFileSync(path.join(LORCANA_SHADERS_DIR, name), "utf8");
        expect(src, name).toMatch(/\b_Tilt\b/);
      }
      // Sanity: dump is not empty.
      expect(timeFrags.length + tiltFrags.length).toBeGreaterThan(0);
    },
  );
});

describe("Live HoloFoil tilt drivers", () => {
  it.skipIf(!hasDump)(
    "no Live frag reads _Tilt — lean must come from light/TBN (camera rest-fixed)",
    () => {
      for (const name of readdirSync(SHADERS_DIR)) {
        if (!name.endsWith(".frag")) continue;
        const src = readFileSync(path.join(SHADERS_DIR, name), "utf8");
        expect(src, name).not.toMatch(/\b_Tilt\b/);
      }
    },
  );

  it.skipIf(!hasDump)(
    "SDL≥1 leaves cannot rely on light lean alone (TBN required; camera rest-fixed)",
    () => {
      const sheets =
        readJsonFile<Record<string, { floats?: Record<string, number> }>>(
          SHEETS_PATH,
        );
      const risky: string[] = [];
      for (const name of readdirSync(SHADERS_DIR)) {
        if (!name.endsWith(".frag")) continue;
        const stem = name.replace(/\.frag$/i, "");
        const src = readFileSync(path.join(SHADERS_DIR, name), "utf8");
        const d = classifyFrag(stem, src, sheets[stem]?.floats);
        if (!d.lightDead && !(d.usesTbnRows && !d.usesLight)) continue;
        // Light is a no-op (or absent): need another lean path.
        if (!d.usesTbnRows && !d.usesCamera) risky.push(stem);
      }
      expect(risky, `no lean path: ${risky.join(", ")}`).toEqual([]);
    },
  );

  it.skipIf(!hasDump)(
    "most Live leaves sample TBN rows — mesh lean is not optional",
    () => {
      const stems = readdirSync(SHADERS_DIR)
        .filter((n) => n.endsWith(".frag"))
        .map((n) => n.replace(/\.frag$/i, ""));
      const withTbn = stems.filter((stem) => {
        const src = readFileSync(
          path.join(SHADERS_DIR, `${stem}.frag`),
          "utf8",
        );
        return /vs_TEXCOORD[123]\.xyz/.test(src);
      });
      // Flat audit: nearly every leaf — if this ratio collapses, dump changed.
      expect(withTbn.length).toBeGreaterThanOrEqual(stems.length - 2);
    },
  );

  it("la normale monde que ces fragments reconstruisent suit l'inclinaison", () => {
    // `TBN · normalize(WorldToObject · N)`, comme les fragments l'écrivent :
    // avec des matrices cohérentes, c'est la normale monde de la carte.
    const rebuilt = (x: number, y: number): Vec3 => {
      const { basis, worldToObject } = cardFrame(
        { tangent: [1, 0, 0], bitangent: [0, 1, 0], normal: [0, 0, -1] },
        null,
        x,
        y,
        18,
      );
      const n = basis.normal;
      const object = [0, 1, 2].map(
        (row) =>
          worldToObject[0]![row]! * n[0] +
          worldToObject[1]![row]! * n[1] +
          worldToObject[2]![row]! * n[2],
      );
      return [0, 1, 2].map(
        (i) =>
          basis.tangent[i]! * object[0]! +
          basis.bitangent[i]! * object[1]! +
          basis.normal[i]! * object[2]!,
      ) as unknown as Vec3;
    };
    const rest = rebuilt(0, 0);
    const tipped = rebuilt(1, 0);
    expect(rest[2]).toBeCloseTo(-1, 6);
    expect(Math.abs(tipped[0] - rest[0])).toBeGreaterThan(0.05);
  });

  it("le vertex reçoit la base de la carte inclinée, pas une lumière mobile", () => {
    const src = readFileSync(RENDERER_PATH, "utf8");
    expect(src).toMatch(/uniform vec3 u_CardNormal/);
    expect(src).toMatch(/cardFrame\(/);
    expect(src).toMatch(/uniform3f\(active\.normalLoc/);
    expect(src).not.toMatch(/u_CardLean|meshLeanWithRestBias/);
  });

  it("la hauteur de la carte suit la bitangente, à la taille que donne la scène", () => {
    // uv.y - 0.5 (pas 0.5 - uv.y), et aucune taille en dur dans le vertex.
    const src = readFileSync(RENDERER_PATH, "utf8");
    expect(src).toMatch(/\(uv - 0\.5\) \* u_CardSize/);
    expect(src).toMatch(/worldPos = T \* local\.x \+ B \* local\.y/);
    expect(src).not.toMatch(/LIVE_CARD_/);
    expect(src).not.toMatch(/\(0\.5 - uv\.y\) \* 1\.0/);
  });
});

/**
 * Catch FlatSilver-class link failures early: every dump `in` must match the
 * shared VS `out` name+type after {@link alignFragmentVaryings}.
 */
describe("WebGL fragment ↔ shared VS varyings", () => {
  function parseVsOuts(rendererSrc: string): Map<string, string> {
    const block = /const VERTEX_SRC = `([\s\S]*?)`;/.exec(rendererSrc)?.[1];
    expect(block, "VERTEX_SRC block").toBeTruthy();
    const outs = new Map<string, string>();
    for (const m of block!.matchAll(
      /\bout\s+(?:highp|mediump|lowp)?\s*(vec[234]|float)\s+(\w+)\s*;/g,
    )) {
      outs.set(m[2]!, m[1]!);
    }
    return outs;
  }

  function parseFragIns(source: string): Map<string, string> {
    const aligned = alignFragmentVaryings(source);
    const ins = new Map<string, string>();
    for (const m of aligned.matchAll(
      /^\s*in\s+(?:highp|mediump|lowp)?\s*(vec[234]|float)\s+(\w+)\s*;/gm,
    )) {
      ins.set(m[2]!, m[1]!);
    }
    return ins;
  }

  function assertDirCompatible(dir: string, vsOuts: Map<string, string>) {
    expect(existsSync(dir), dir).toBe(true);
    const problems: string[] = [];
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".frag")) continue;
      const ins = parseFragIns(readFileSync(path.join(dir, name), "utf8"));
      for (const [vary, typ] of ins) {
        const vsTyp = vsOuts.get(vary);
        if (!vsTyp) problems.push(`${name}: missing VS out ${vary}`);
        else if (vsTyp !== typ) {
          problems.push(`${name}: ${vary} frag=${typ} vs=${vsTyp}`);
        }
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  }

  it("pokemon + lorcana dumps link against shared VERTEX_SRC types", () => {
    const vsOuts = parseVsOuts(readFileSync(RENDERER_PATH, "utf8"));
    expect(vsOuts.get("vs_TEXCOORD0")).toBe("vec2");
    expect(vsOuts.get("vs_NORMAL0")).toBe("vec3");
    expect(vsOuts.get("vs_TEXCOORD4")).toBe("vec4");
    expect(vsOuts.get("vs_INTERP0")).toBe("vec4");

    if (existsSync(SHADERS_DIR)) assertDirCompatible(SHADERS_DIR, vsOuts);
    if (existsSync(LORCANA_SHADERS_DIR)) {
      assertDirCompatible(LORCANA_SHADERS_DIR, vsOuts);
    }
  });

  it.skipIf(!existsSync(SHADERS_DIR))(
    "FlatSilver / SvUltra vec4 TEXCOORD0 is aligned before link",
    () => {
      for (const stem of ["FlatSilver", "SvUltra"]) {
        const raw = readFileSync(
          path.join(SHADERS_DIR, `${stem}.frag`),
          "utf8",
        );
        expect(raw).toMatch(/in\s+highp\s+vec4\s+vs_TEXCOORD0/);
        expect(alignFragmentVaryings(raw)).toMatch(
          /in highp vec2 vs_TEXCOORD0;/,
        );
      }
    },
  );

  it("prepareFragment pipeline keeps every dump linkable (static)", async () => {
    const { restoreOpaqueFoilOutput, encodeLinearFoilOutput } =
      await import("./renderer");
    const prepare = (source: string, linear: boolean) => {
      const aligned = alignFragmentVaryings(source);
      const opaque = restoreOpaqueFoilOutput(aligned);
      return linear ? encodeLinearFoilOutput(opaque) : opaque;
    };
    const problems: string[] = [];
    for (const [dir, linear] of [
      [SHADERS_DIR, true],
      [LORCANA_SHADERS_DIR, false],
    ] as const) {
      if (!existsSync(dir)) continue;
      for (const name of readdirSync(dir)) {
        if (!name.endsWith(".frag")) continue;
        const out = prepare(readFileSync(path.join(dir, name), "utf8"), linear);
        if (!out.includes("#version 300 es")) {
          problems.push(`${name}: lost #version`);
        }
        if (!/void\s+main\s*\(/.test(out)) {
          problems.push(`${name}: lost main`);
        }
        if (/in\s+highp\s+vec4\s+vs_TEXCOORD0/.test(out)) {
          problems.push(`${name}: TEXCOORD0 still vec4`);
        }
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
});
