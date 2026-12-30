import { describe, expect, it } from "vitest";

import { MOTIF_IDS } from "@/core/render/motifTile";

import { listPokemonFoilNames } from "./foilNames";
import {
  houseFoil,
  listHouseFoilNames,
  motifTexture,
  SILVER_TEXTURE,
  SQUARE_FLAKES_TEXTURE,
} from "./houseFoils";
import { pokemonPaperEffectPack } from "./index";
import { paperMaterial } from "./materials";
import { simeyStyleForPattern } from "./simeyStyle";

describe("finitions maison", () => {
  it("reprend le shader du client et ne change que le motif", () => {
    const base = paperMaterial("Celebrations")!;
    const house = paperMaterial("SquareConfetti")!;
    expect(house.textures._TexDots?.file).toBe(SQUARE_FLAKES_TEXTURE);
    expect({
      ...house,
      textures: { ...house.textures, _TexDots: null },
    }).toEqual({
      ...base,
      textures: { ...base.textures, _TexDots: null },
    });
    // Le motif du client reste le sien.
    expect(base.textures._TexDots?.file).not.toBe(SQUARE_FLAKES_TEXTURE);
  });

  it("ne se fait pas passer pour une finition extraite du client", () => {
    expect(listPokemonFoilNames()).not.toContain("SquareConfetti");
    expect(houseFoil("Celebrations")).toBeNull();
    expect(houseFoil("toString")).toBeNull();
  });

  it("figure au catalogue de foils avec une carte par année", () => {
    const names = pokemonPaperEffectPack.listMaterials();
    expect(names).toContain("SquareConfetti");
    expect(names).toContain("Celebrations");
    const [art, ...others] =
      pokemonPaperEffectPack.playroomArtsForMaterial!("SquareConfetti");
    expect(new Set(others.map(({ imageUrl }) => imageUrl)).size).toBe(13);
    expect(art).toMatchObject({
      imageUrl: "/assets/pokemon/prints/m26-002-fr/face",
      maskUrl: "/assets/pokemon/cards/fr/m26/002/mask.webp",
      label: "Lugulabre · Promo McDonald's 2026 n°2",
    });
  });

  it("s'affiche en WebGL, et en CSS avec ses propres paillettes", () => {
    expect(
      pokemonPaperEffectPack.materialForPrint?.("SquareConfetti", {
        printKey: "pokemon:m26-002",
        finish: "holo",
      })?.textures._TexDots?.file,
    ).toBe(SQUARE_FLAKES_TEXTURE);
    expect(
      pokemonPaperEffectPack.resolveCss("SquareConfetti", null).finishShaderId,
    ).toBe("squareConfetti");
    expect(
      pokemonPaperEffectPack.resolveCss("Celebrations", null).finishShaderId,
    ).toBe("flare");
  });
});

it("garde son propre CSS : aucune feuille d'auteur ne le remplace", () => {
  for (const effect of listHouseFoilNames()) {
    expect(simeyStyleForPattern({ effect, setId: "ex15" })).toBeNull();
  }
});

it("rend les Shining en miroir argenté : le spectre du client devient gris", () => {
  const house = paperMaterial("Shining")!;
  expect(house.fragment).toBe(paperMaterial("SwHolo")!.fragment);
  expect(house.textures._SpectrumTexture?.file).toBe(SILVER_TEXTURE);
  expect(houseFoil("Shining")!.css).toBe("mirror");
});

it("rend chaque motif de reverse avec son dessin, en WebGL comme en CSS", () => {
  for (const id of MOTIF_IDS) {
    const name = listHouseFoilNames().find(
      (foil) => houseFoil(foil)!.css === id,
    );
    expect(name, id).toBeDefined();
    expect(paperMaterial(name!)!.textures._TexDots?.file).toBe(
      motifTexture(id),
    );
    expect(houseFoil(name!)!.samples.length).toBeGreaterThan(0);
  }
});

it("dose les motifs qui couvraient la carte, et ceux-là seulement", () => {
  const mask = (name: string) =>
    paperMaterial(name)!.textures._CardWhitePlateMask!;
  const dosed = listHouseFoilNames().filter((name) => mask(name).dose);
  expect(dosed).toEqual([
    "Fireworks",
    "Pinwheel",
    "BigGlitter",
    "Sequin",
    "AcidWash",
    "Disco",
  ]);
  // Le foil qui passe sous le texte laisse l'encre opaque.
  expect(dosed.filter((name) => mask(name).opaqueInk)).toEqual([
    "Fireworks",
    "BigGlitter",
  ]);
  // Le shader du client garde son masque tel quel.
  expect(mask("Celebrations")).toEqual({ role: "foilMask", srgb: true });
});
