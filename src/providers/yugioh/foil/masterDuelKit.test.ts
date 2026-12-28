import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { crc32 } from "node:zlib";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  type ClientTexture,
  kitMaterial,
  syncMasterDuelKit,
  unityRevisionOf,
} from "./masterDuelKit";

const texture: ClientTexture = {
  file: "masterduel/holo.webp",
  object: {
    textureSettings: { m_WrapU: 0, m_FilterMode: 0 },
    name: "Holo",
  },
};
const env = (key: string, pathID: number) => ({
  key,
  value: { texture: { pathID } },
});

describe("fiche d'un matériau du client", () => {
  const { material, textures } = kitMaterial(
    {
      name: "ShineStyle",
      savedProperties: {
        texEnvs: [
          env("_MainTex", 7),
          env("_Holo", 7),
          env("_Vide", 0),
          env("_Inutile", 7),
        ],
        floats: [
          { key: "_Force", value: 0.30000001192092896 },
          { key: "_Cull", value: 2 },
        ],
        colors: [{ key: "_Teinte", value: { r: 1, g: 0.5, b: 0, a: 1 } }],
      },
    },
    {
      graph: "Shader Graphs/ShineStyle3D",
      fragment: "ShineStyle3D.frag",
      source: [
        "#define _Inutile 1",
        "uniform sampler2D _MainTex, _Holo, _Vide, _CardExtensionMask;",
        "uniform float _Force; uniform vec4 _Teinte;",
      ].join("\n"),
    },
    (id) => (id === "7" ? texture : null),
  );

  it("garde ce que le fragment lit, et rien d'autre", () => {
    expect(material.floats).toEqual({ _Force: 0.3 });
    expect(material.colors).toEqual({ _Teinte: [1, 0.5, 0, 1] });
    expect(Object.keys(material.textures).sort()).toEqual([
      "_CardExtensionMask",
      "_Holo",
      "_MainTex",
    ]);
    expect(textures).toEqual([texture]);
  });

  it("donne à la carte sa face et son détourage", () => {
    expect(material.textures._MainTex).toMatchObject({ role: "art" });
    expect(material.textures._CardExtensionMask).toMatchObject({
      role: "foilMask",
    });
    expect(material.textures._Holo).toMatchObject({ file: texture.file });
  });
});

it("lit la version d'Unity dans l'en-tête", () => {
  const header = "UnityFS\0\0\0\0\x085.x.x\x006000.3.18f1\0suite";
  expect(unityRevisionOf(Buffer.from(header, "latin1"))).toBe("6000.3.18f1");
  expect(unityRevisionOf(Buffer.from("rien"))).toBeNull();
});

describe("kit déjà écrit et paquet du jeu", () => {
  let root: string;
  let opts: { apksDir: string; foilDir: string };
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "masterduel-"));
    opts = {
      apksDir: path.join(root, "apks"),
      foilDir: path.join(root, "foil"),
    };
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  /** Un APK dont les données du jeu valent `content`, daté de 1980. */
  const apk = (content: string) => {
    const dir = path.join(root, "src", "assets", "bin", "Data");
    mkdirSync(dir, { recursive: true });
    mkdirSync(opts.apksDir, { recursive: true });
    writeFileSync(path.join(dir, "datapack.unity3d"), content);
    const file = path.join(opts.apksDir, "split_UnityDataAssetPack.apk");
    rmSync(file, { force: true });
    execFileSync("zip", ["-q", "-r", file, "assets"], {
      cwd: path.join(root, "src"),
    });
    const old = new Date("1980-01-10");
    utimesSync(file, old, old);
  };
  const kit = (client: string) => {
    mkdirSync(opts.foilDir);
    for (const name of ["scene.json", "shaderProps.json"]) {
      writeFileSync(path.join(opts.foilDir, name), "{}");
    }
    writeFileSync(
      path.join(opts.foilDir, "manifest.json"),
      JSON.stringify({ version: 1, client, materials: {} }),
    );
  };
  const crcOf = (content: string) =>
    crc32(content).toString(16).padStart(8, "0");

  it("ne fait rien quand il n'y a ni paquet ni kit", async () => {
    expect((await syncMasterDuelKit(opts)).status).toBe("no-client");
    expect(existsSync(opts.foilDir)).toBe(false);
  });

  it("garde le kit quand le paquet a disparu", async () => {
    kit("01234567");
    expect((await syncMasterDuelKit(opts)).status).toBe("up-to-date");
  });

  it("garde le kit tiré du même paquet", async () => {
    apk("version 94");
    kit(crcOf("version 94"));
    expect((await syncMasterDuelKit(opts)).status).toBe("up-to-date");
  });

  it("relit un nouveau paquet, même daté de 1980", async () => {
    kit(crcOf("version 94"));
    apk("version 95");
    // Contenu factice : la lecture commence, puis s'arrête dessus.
    await expect(syncMasterDuelKit(opts)).rejects.toThrow("Unity illisible");
    expect(existsSync(path.join(opts.foilDir, "manifest.json"))).toBe(true);
  });
});
