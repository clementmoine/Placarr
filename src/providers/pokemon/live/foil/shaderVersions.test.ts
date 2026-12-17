import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  acceleratesOverTime,
  clientVersionOf,
  equivalentSeconds,
  keepShaderKit,
  keptVersionsBefore,
  multipliesTwoTimes,
  replacedSpeedFactor,
  serveConstantSpeedShaders,
  type ShaderKit,
} from "./shaderVersions";

const SQUARED =
  "uniform float _FoilTime;\nx = _Time.y * _FoilTime;\ny = x * 0.001;\n";
const CONSTANT =
  "uniform float _Motion;\nx = _Time.y * _Motion;\ny = x * 0.02;\n";
const LINEAR = "uniform float _FoilTime;\nx = _FoilTime * 0.1;\n";
const TIMES = [
  {
    name: "_FoilTime",
    law: { speed: 0.75, wrap: 800 },
    source: "Client.dll, Anim::Update",
  },
];

function pack(versions: Record<string, Record<string, string>>) {
  const packDir = mkdtempSync(path.join(tmpdir(), "shader-versions-"));
  for (const [version, kit] of Object.entries(versions)) {
    keepShaderKit(packDir, version, new Map(Object.entries(kit)));
  }
  return {
    packDir,
    served: (name: string) =>
      readFileSync(path.join(packDir, "shaders", `${name}.frag`), "utf8"),
  };
}

const offline = async (): Promise<ShaderKit | null> => null;

describe("lecture des versions et des fragments", () => {
  it("lit la version dans la racine de contenu du client", () => {
    expect(clientVersionOf("https://x/Content/Android/1.45.1/")).toBe("1.45.1");
    expect(clientVersionOf("https://x/Content/")).toBeNull();
    expect(clientVersionOf(null)).toBeNull();
  });

  it("classe les versions par nombre, pas par texte", () => {
    const { packDir } = pack({
      "1.9.0": { A: LINEAR },
      "1.44.0": { A: LINEAR },
      "1.45.1": { A: LINEAR },
      "1.46.0": { A: LINEAR },
    });
    expect(keptVersionsBefore(packDir, "1.45.1")).toEqual(["1.44.0", "1.9.0"]);
  });

  it("distingue un temps multiplié par un temps d'un temps × facteur", () => {
    expect(multipliesTwoTimes(SQUARED, ["_FoilTime"])).toBe(true);
    expect(multipliesTwoTimes("x = _FoilTime * _Time.y;", ["_FoilTime"])).toBe(
      true,
    );
    expect(multipliesTwoTimes(CONSTANT, ["_FoilTime"])).toBe(false);
    expect(multipliesTwoTimes(LINEAR, ["_FoilTime"])).toBe(false);
  });

  it("retrouve le facteur qu'un temps a remplacé, ou rien s'il hésite", () => {
    expect(replacedSpeedFactor(CONSTANT, SQUARED, "_FoilTime")).toBe("_Motion");
    expect(replacedSpeedFactor(LINEAR, SQUARED, "_FoilTime")).toBeNull();
    expect(
      replacedSpeedFactor(
        `${CONSTANT}uniform float _Other;\nz = _Time.y * _Other;\n`,
        SQUARED,
        "_FoilTime",
      ),
    ).toBeNull();
  });
});

describe("serveConstantSpeedShaders", () => {
  it("sert la version la plus récente sans le défaut, et elle seule", async () => {
    const { packDir, served } = pack({
      "1.43.0": { Fast: "vieux" },
      "1.44.0": { Fast: CONSTANT, Fine: "ancien" },
      "1.45.0": { Fast: SQUARED },
      "1.45.1": { Fast: SQUARED, Fine: LINEAR },
    });
    const result = await serveConstantSpeedShaders({
      packDir,
      version: "1.45.1",
      times: TIMES,
      download: offline,
    });
    expect(result?.earlier).toEqual({ Fast: "1.44.0" });
    expect(served("Fast")).toBe(CONSTANT);
    expect(served("Fine")).toBe(LINEAR);
  });

  it("donne au facteur la vitesse du temps qui l'a remplacé, avec sa preuve", async () => {
    const { packDir } = pack({
      "1.44.0": { Fast: CONSTANT },
      "1.45.1": { Fast: SQUARED },
    });
    const served = await serveConstantSpeedShaders({
      packDir,
      version: "1.45.1",
      times: TIMES,
      download: offline,
    });
    expect(served?.speedFactors._Motion?.value).toBe(0.75);
    expect(served?.speedFactors._Motion?.source).toContain(
      "Client.dll, Anim::Update",
    );
  });

  it("revient au client courant dès qu'il a corrigé le défaut", async () => {
    const { packDir, served } = pack({
      "1.44.0": { Fast: CONSTANT },
      "1.45.1": { Fast: SQUARED },
      "1.46.0": { Fast: LINEAR },
    });
    await serveConstantSpeedShaders({
      packDir,
      version: "1.45.1",
      times: TIMES,
      download: offline,
    });
    const download = vi.fn(offline);
    const result = await serveConstantSpeedShaders({
      packDir,
      version: "1.46.0",
      times: TIMES,
      download,
    });
    expect(result?.earlier).toEqual({});
    expect(served("Fast")).toBe(LINEAR);
    expect(download).not.toHaveBeenCalled();
  });

  it("remonte les versions du CDN jusqu'à la première utile, puis la garde", async () => {
    const { packDir, served } = pack({ "1.45.1": { Fast: SQUARED } });
    const asked: string[] = [];
    await serveConstantSpeedShaders({
      packDir,
      version: "1.45.1",
      times: TIMES,
      download: async (version) => {
        asked.push(version);
        return version === "1.44.0" ? new Map([["Fast", CONSTANT]]) : null;
      },
    });
    expect(asked[0]).toBe("1.45.0");
    expect(asked.at(-1)).toBe("1.44.0");
    expect(served("Fast")).toBe(CONSTANT);
    expect(keptVersionsBefore(packDir, "1.45.1")).toEqual(["1.44.0"]);
  });

  it("garde le fragment courant quand aucune version n'est meilleure", async () => {
    const { packDir, served } = pack({ "1.45.1": { New: SQUARED } });
    const result = await serveConstantSpeedShaders({
      packDir,
      version: "1.45.1",
      times: TIMES,
      download: offline,
    });
    expect(result).toEqual({
      earlier: {},
      steadied: [],
      seconds: null,
      unresolved: ["New"],
      speedFactors: {},
    });
    expect(served("New")).toBe(SQUARED);
  });

  it("garde la dernière version lue quand le client n'a pas réédité ses shaders", async () => {
    const { packDir, served } = pack({
      "1.44.0": { Fast: CONSTANT },
      "1.45.1": { Fast: SQUARED },
    });
    const result = await serveConstantSpeedShaders({
      packDir,
      version: "1.46.0",
      times: TIMES,
      download: offline,
    });
    expect(served("Fast")).toBe(CONSTANT);
    expect(result?.speedFactors._Motion?.value).toBe(0.75);
  });

  it("ne change rien quand aucun fragment n'est gardé", async () => {
    const { packDir } = pack({});
    expect(
      await serveConstantSpeedShaders({
        packDir,
        version: "1.45.1",
        times: TIMES,
        download: offline,
      }),
    ).toBeNull();
  });
});

describe("vitesse fixe sans version saine", () => {
  const INDIRECT =
    "uniform float _Motion;\na.x = _Time.y * _Motion;\nb = a.x * _Time.y;\nc = b * 0.01;\n";

  it("voit un temps multiplié par un temps à travers une variable", () => {
    expect(multipliesTwoTimes(INDIRECT, ["_FoilTime"])).toBe(false);
    expect(acceleratesOverTime(INDIRECT, ["_FoilTime"])).toBe(true);
    expect(acceleratesOverTime(CONSTANT, ["_FoilTime"])).toBe(false);
    expect(acceleratesOverTime(LINEAR, ["_FoilTime"])).toBe(false);
    // La variable ne porte plus de temps : rien n'accélère.
    expect(
      acceleratesOverTime("a = _Time.y * 2.0;\na = u;\nb = a * _Time.y;\n", [
        "_FoilTime",
      ]),
    ).toBe(false);
  });

  it("déduit la durée du rapport des coefficients", () => {
    expect(equivalentSeconds(CONSTANT, SQUARED, "_FoilTime")).toBeCloseTo(20);
    expect(equivalentSeconds(LINEAR, SQUARED, "_FoilTime")).toBeNull();
  });

  it("l'applique au fragment sans autre version, et au reste indirect", async () => {
    const { packDir, served } = pack({
      "1.44.0": { Fast: CONSTANT, Ice: INDIRECT },
      "1.45.1": { Fast: SQUARED, Ice: SQUARED, New: SQUARED },
    });
    const result = await serveConstantSpeedShaders({
      packDir,
      version: "1.45.1",
      times: TIMES,
      download: offline,
    });
    expect(result?.seconds).toBeCloseTo(20);
    expect(result?.steadied).toEqual(["Ice", "New"]);
    expect(result?.unresolved).toEqual([]);
    expect(served("Fast")).toBe(CONSTANT);
    expect(served("New")).toContain("x = _Time.y * 20.000;");
    expect(served("Ice")).toContain("b = a.x * 20.000;");
  });
});
