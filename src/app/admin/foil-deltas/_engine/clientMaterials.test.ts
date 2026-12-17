import { describe, expect, it } from "vitest";

import type {
  ClientMaterial,
  ClientTextureRef,
} from "@/lib/unity/clientMaterials";
import {
  clientSceneRecipe,
  foilMaterialFromClient,
  rankedClientMaterials,
} from "./clientScenes";

const PACK = "dbs-fw";
const recipe = clientSceneRecipe(PACK)!;
const FACE = "/assets/dragonball/fw/cards/en/st01/004-p1/art.client.webp";

function texture(
  name: string,
  extra: Partial<ClientTextureRef> = {},
): ClientTextureRef {
  return {
    name,
    bundle: "carte.bundle",
    kind: "2d",
    srgb: true,
    width: 512,
    height: 1024,
    mips: 11,
    wrap: "repeat",
    format: 10,
    ...extra,
  };
}

function material(
  name: string,
  textures: ClientMaterial["textures"],
  keywords = ["ARTWORK_ON", "EFFECTS_LAYER_COUNT_ZERO"],
): ClientMaterial {
  return {
    name,
    keywords,
    floats: { _HoloFoilEnabled: 1, _RainbowScale: 4 },
    colors: { _Color: [1, 1, 1, 1] },
    textures,
  };
}

describe("recette des matériaux par carte", () => {
  const source = recipe.cardMaterials!;

  it("retrouve la carte d'une face servie par le pack", () => {
    expect(source.cardOfFace(FACE)).toEqual({
      lang: "en",
      set: "st01",
      folder: "004-p1",
    });
    expect(source.cardOfFace("/uploads/photo.png")).toBeNull();
  });

  it("relie un bundle à la même carte", () => {
    const card = source.cardOfBundle(
      "packdata_assets_card_series_st01_st01-004_para.bundle",
    );
    expect(card).toMatchObject({ set: "st01", folder: "004-p1" });
  });
});

describe("rankedClientMaterials", () => {
  const english = material("Card", {
    _Frame2Tex: texture("ST01-004_PARA_Text_En"),
  });
  const japanese = material("Card", {
    _Frame2Tex: texture("ST01-004_PARA_Text_Ja"),
  });
  const field = material("CardField", { _FrontTex: texture("Thumbnail") });
  const sprite = material("Sprites-Default", {});

  it("propose d'abord la carte dans la langue de la face", () => {
    const ranked = rankedClientMaterials(
      recipe,
      [field, japanese, sprite, english],
      FACE,
    );
    expect(ranked).toEqual([english, japanese, field]);
  });

  it("ne propose rien pour une face hors du pack", () => {
    expect(rankedClientMaterials(recipe, [english], "/uploads/x.png")).toEqual(
      [],
    );
  });
});

describe("foilMaterialFromClient", () => {
  const client = material(
    "Card",
    {
      _FrontTex: texture("ST01-004_PARA_Back"),
      _HoloMap: texture("HoloMap", {
        bundle: "partage.bundle",
        srgb: false,
        wrap: "clamp",
        format: 12,
      }),
      _Frame2Tex: texture("ST01-004_PARA_Text_En"),
      _FrameTex: texture("Cadre", { kind: "array" }),
      _Cube: texture("Reflet", { kind: "cube" }),
      _Hologram: texture("CardHologram", { format: 25 }),
      _Missing: null,
    },
    ["ARTWORK_ON", "EFFECTS_LAYER_COUNT_FOUR"],
  );
  const built = foilMaterialFromClient(PACK, recipe, client)!;

  it("reprend mots-clés, flottants et couleurs tels quels", () => {
    expect(built.keywords).toEqual(client.keywords);
    expect(built.floats).toEqual(client.floats);
    expect(built.colors).toEqual(client.colors);
    expect(built.fragment).toContain("EFFECTS_LAYER_COUNT_FOUR");
    expect(built.linearOutput).toBe(true);
  });

  it("sert chaque texture depuis son bundle, avec ses réglages", () => {
    const front = built.textures._FrontTex!;
    expect(front.file).toContain("bundle=carte.bundle");
    expect(front.file).toContain("name=ST01-004_PARA_Back");
    expect(front.srgb).toBe(true);
    expect(front.mipmaps).toBe(true);
    const holo = built.textures._HoloMap!;
    expect(holo.file).toContain("bundle=partage.bundle");
    expect(holo.srgb).toBe(false);
    expect(holo.wrap).toBe("clamp");
  });

  it("garde la plaque de texte du catalogue et le cadre en tranches", () => {
    expect(built.textures._Frame2Tex).toEqual({ role: "ink", srgb: true });
    expect(built.textures._FrameTex).toEqual({ srgb: true });
  });

  it("laisse non lié ce qu'il ne sait pas servir", () => {
    expect(built.textures._Cube).toBeUndefined();
    expect(built.textures._Hologram).toBeUndefined();
    expect(built.textures._Missing).toBeUndefined();
  });
});
