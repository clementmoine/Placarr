import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { cardViewpoint, meshFace, restPose } from "@/core/render/foil/scene";
import { slotFallback } from "@/core/render/foil/shaderDefaults";
import "@/lib/foilMetaLoad.server";

import { DBS_FW_CLIENT_RENDERS } from "./clientRenders";
import { dbsFwEffectPack } from "./index";
import { DBS_FW_S3TC_BY_WEBP } from "./s3tcSidecars.generated";

const FOIL_DIR = path.join(process.cwd(), "data/dragonball/fw/foil");
const hasDump = existsSync(path.join(FOIL_DIR, "cardMaterials.json"));
const ids = DBS_FW_CLIENT_RENDERS.map((row) => row.id);

describe("playroom Fusion World", () => {
  it("montre une carte réelle et distincte par rendu", () => {
    expect(dbsFwEffectPack.listMaterials()).toEqual(ids);
    const urls = ids.map(
      (id) => dbsFwEffectPack.playroomArtForMaterial?.(id)?.imageUrl,
    );
    for (const url of urls) expect(url).toMatch(/\/cards\/en\/.*art\.client/);
    expect(new Set(urls).size).toBe(ids.length);
    expect(dbsFwEffectPack.material("holo-map")).toBeNull();
  });

  it("garde le rendu CSS de l'étagère, pas pour une feuille du client", () => {
    expect(dbsFwEffectPack.resolveCss("foil", null).finishShaderId).toBe(
      "flare",
    );
    for (const id of ids) {
      expect(dbsFwEffectPack.resolveCss(id, null).finishShaderId).toBeNull();
    }
  });

  it("les textures couleur compressées se décodent en sRGB, pas les normales", () => {
    expect(DBS_FW_S3TC_BY_WEBP["client-holomap.webp"]?.format).toBe(
      "COMPRESSED_RGBA_S3TC_DXT5_EXT",
    );
    expect(DBS_FW_S3TC_BY_WEBP["client-holorainbow.webp"]?.format).toMatch(
      /SRGB/,
    );
    expect(DBS_FW_S3TC_BY_WEBP["client-holomap.webp"]?.levels).toBe(10);
  });

  it.skipIf(!hasDump).each(ids)(
    "%s : matériau du client, kit complet",
    (id) => {
      const material = dbsFwEffectPack.material(id)!;
      expect(
        existsSync(path.join(FOIL_DIR, "shaders", material.fragment)),
      ).toBe(true);
      const files = Object.values(material.textures).flatMap((binding) => [
        binding.file,
        ...(binding.arrayLayers ?? []).map((layer) => layer.file),
      ]);
      for (const file of files) {
        if (!file) continue;
        const disk = file.startsWith("/assets/")
          ? path.join(process.cwd(), "data", file.slice("/assets/".length))
          : path.join(FOIL_DIR, "textures", file);
        expect(existsSync(disk), file).toBe(true);
      }
    },
  );

  it.skipIf(!existsSync(path.join(FOIL_DIR, "scene.json")))(
    "la carte est posée et vue comme dans la visionneuse du client",
    () => {
      const { scene } = dbsFwEffectPack.material(ids[0]!)!;
      expect(restPose(scene)?.normal).toEqual([0, 0, -1]);
      expect(meshFace(scene)?.normal).toEqual([0, 0, -1]);
      expect(cardViewpoint(scene)).not.toBeNull();
      expect(scene?.camera.distance.source).toContain("CardViewer");
    },
  );

  it.skipIf(!hasDump)("ce que chaque rendu porte vient de sa carte", () => {
    const floats = (id: string) => dbsFwEffectPack.material(id)!.floats;
    expect(floats("foil-holo")).toMatchObject({
      _FoilType: 2,
      _HoloFoilEnabled: 1,
      _RainbowScale: 4,
    });
    expect(floats("foil-3")._FoilType).toBe(3);
    expect(floats("pakipaki")._FoilPakipaki).toBe(1);
    expect(floats("card-hologram")._ChampionshipHologram).toBe(1);
    const energy = dbsFwEffectPack.material("energy-holo")!;
    expect(energy.textures._RainbowTexture?.file).toBe(
      "client-energy-holo-texture.webp",
    );
    const rainbow = dbsFwEffectPack.material("effects-uv-rainbow")!;
    expect(rainbow.textures._EffectsLayersTex?.arrayLayers).toHaveLength(5);
    // Sans plaque liée, le foil estampé est éteint : défaut noir du shader.
    expect(slotFallback(rainbow, "_FoilMask").rgba).toEqual([0, 0, 0, 255]);
  });
});
