import { describe, expect, it } from "vitest";

import {
  clientSceneRecipe,
  foilMaterialFromScrollClient,
  scrollClientExampleFace,
  scrollClientUrl,
  type ClientSceneRecipe,
  type ScrollClientMaterial,
} from "./clientScenes";
import { astcBlockOf } from "./scrollShaderClient";

const texture = (name: string, packFile: string | null) => ({
  name,
  wrap: "repeat" as const,
  filter: "point" as const,
  mipmaps: false,
  packFile,
});

const recipe: ClientSceneRecipe = {
  ...clientSceneRecipe("pokemon")!,
  scrollShaders: {
    bundle: "client.bundle",
    tilt: "_TILT",
    time: "_TIME",
    decoderPackage: "decoder",
    roles: { _Art: "art", _Mask: "foilMask" },
    packTexture: (name) => `${name.toLowerCase()}.webp`,
  },
};

const material: ScrollClientMaterial = {
  name: "NewFinish",
  graph: "Graphs/NewFinish",
  keywords: ["_TIME", "_A"],
  fragment: "NewFinish___A.frag",
  fragmentTime: "NewFinish___A___TIME.frag",
  floats: { _Speed: 0.15 },
  colors: { _Tint: [1, 0.5, 0, 1] },
  textures: {
    _Art: texture("card_1", null),
    _Mask: texture("card_1_mask", null),
    _Pattern: texture("NewPattern", null),
    _Gradient: texture("Rainbow", "rainbow.webp"),
  },
};

describe("astcBlockOf", () => {
  it("lit le côté du bloc dans le nom du format", () => {
    expect(astcBlockOf("ASTC_RGB_6x6")).toBe(6);
    expect(astcBlockOf("ASTC_RGBA_12x12")).toBe(12);
  });

  it("refuse un format qui n'est pas ASTC carré", () => {
    expect(astcBlockOf("DXT5")).toBeNull();
    expect(astcBlockOf("ASTC_RGB_6x5")).toBeNull();
    expect(astcBlockOf(undefined)).toBeNull();
  });
});

describe("foilMaterialFromScrollClient", () => {
  it("garde fragments, mots-clés et valeurs du client", () => {
    const built = foilMaterialFromScrollClient("pack", recipe, material)!;
    expect(built.fragment).toBe("NewFinish___A.frag");
    expect(built.fragmentTime).toBe("NewFinish___A___TIME.frag");
    expect(built.keywords).toEqual(["_TIME", "_A"]);
    expect(built.floats).toEqual({ _Speed: 0.15 });
    expect(built.colors).toEqual({ _Tint: [1, 0.5, 0, 1] });
  });

  it("fait un rôle des propriétés que le client remplit par carte", () => {
    const built = foilMaterialFromScrollClient("pack", recipe, material)!;
    expect(built.textures._Art).toEqual({ role: "art" });
    expect(built.textures._Mask).toEqual({ role: "foilMask" });
  });

  it("prend une texture dans le pack quand il l'a, sinon dans le client", () => {
    const built = foilMaterialFromScrollClient("pack", recipe, material)!;
    expect(built.textures._Gradient).toMatchObject({ file: "rainbow.webp" });
    expect(built.textures._Pattern).toMatchObject({
      file: scrollClientUrl("pack", "texture", "NewPattern"),
      wrap: "repeat",
      filter: "point",
      mipmaps: false,
    });
  });

  it("ne rend rien sans fragment ou sans source déclarée", () => {
    expect(
      foilMaterialFromScrollClient("pack", recipe, {
        ...material,
        fragment: null,
      }),
    ).toBeNull();
    expect(
      foilMaterialFromScrollClient(
        "pack",
        { ...recipe, scrollShaders: undefined },
        material,
      ),
    ).toBeNull();
  });
});

describe("scrollClientExampleFace", () => {
  it("sert la carte que le client range dans le matériau", () => {
    const face = scrollClientExampleFace("pack", recipe, material)!;
    expect(face.imageUrl).toBe(scrollClientUrl("pack", "texture", "card_1"));
    expect(face.maskUrl).toBe(
      scrollClientUrl("pack", "texture", "card_1_mask"),
    );
    expect(face.varnishMaskUrl).toBeNull();
  });

  it("ne rend rien quand le matériau n'a pas d'illustration", () => {
    const { _Art: _unused, ...textures } = material.textures;
    expect(
      scrollClientExampleFace("pack", recipe, { ...material, textures }),
    ).toBeNull();
  });
});
