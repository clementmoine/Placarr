import { describe, expect, it } from "vitest";

import "@/effects";
import { variantRendering } from "./usePrintVariant";

const lorcana = {
  finishes: ["None", "Silver"],
  plainFinishes: ["None"],
  foilMaskUrl: "/uploads/mask.jpg",
  varnishMaskUrl: null,
  effectPack: "lorcana",
};

const BASE = "/uploads/card.jpg";

const plainFields = {
  effectPackId: null,
  finish: null,
  varnishType: null,
  shader: null,
  varnish: null,
};

describe("variantRendering", () => {
  it("renders a foil copy with its masks", () => {
    expect(variantRendering("Silver", lorcana, BASE)).toMatchObject({
      imageUrl: BASE,
      foilMaskUrl: "/uploads/mask.jpg",
      varnishMaskUrl: null,
      effectPackId: "lorcana",
      finish: "Silver",
      varnishType: null,
    });
  });

  it("gives a plain finish no foil layers but keeps the effect pack for card backs", () => {
    expect(variantRendering("None", lorcana, BASE)).toMatchObject({
      imageUrl: BASE,
      foilMaskUrl: null,
      varnishMaskUrl: null,
      shader: null,
      varnish: null,
      effectPackId: "lorcana",
      finish: "None",
    });
  });

  it("prefers the provider's own artwork for the variant when the item has no cover", () => {
    expect(
      variantRendering(
        "Silver",
        { ...lorcana, variantImageUrls: { Silver: "/uploads/foil.jpg" } },
        null,
      ),
    ).toMatchObject({ imageUrl: "/uploads/foil.jpg" });
  });

  it("keeps an Affiche /uploads pin over finish-specific catalogue art", () => {
    expect(
      variantRendering(
        "Silver",
        { ...lorcana, variantImageUrls: { Silver: "/uploads/foil.jpg" } },
        BASE,
      ),
    ).toMatchObject({ imageUrl: BASE });
  });

  it("keeps an Affiche gallery pick over live /prints/ catalogue face", () => {
    const ranks = {
      finishes: ["holo"],
      plainFinishes: [] as string[],
      effectPack: "naruto-ranks",
      imageUrl: "/assets/naruto/ranks/prints/s1-nr0001-fr/face",
      thumbnailUrl: "/assets/naruto/ranks/prints/s1-nr0001-fr/thumb",
      foilMaskUrl: "/assets/naruto/ranks/full_foil_mask.webp",
    };
    expect(
      variantRendering(
        "holo",
        ranks,
        "/assets/naruto/ranks/cards/fr/s1/nr0001/art.inkworks.jpg",
      ).imageUrl,
    ).toBe("/assets/naruto/ranks/cards/fr/s1/nr0001/art.inkworks.jpg");
    expect(
      variantRendering(
        "holo",
        ranks,
        "https://cdn.example/inkworks/itachi-sasuke.jpg",
      ).imageUrl,
    ).toBe("https://cdn.example/inkworks/itachi-sasuke.jpg");
  });

  it("uses catalogue print art when the item has no persisted cover", () => {
    const pokemon = {
      finishes: ["normal"],
      plainFinishes: ["normal"],
      effectPack: "pokemon",
      imageUrl: "/assets/pokemon/cards/fr/2023sv/004/art.coleka.webp",
      thumbnailUrl: "/assets/pokemon/cards/fr/2023sv/004/art.coleka.webp",
    };
    expect(variantRendering("normal", pokemon, null)).toMatchObject({
      imageUrl: "/assets/pokemon/cards/fr/2023sv/004/art.coleka.webp",
      foilMaskUrl: null,
      effectPackId: "pokemon",
      finish: "normal",
    });
    expect(variantRendering(null, pokemon, null).imageUrl).toBe(
      "/assets/pokemon/cards/fr/2023sv/004/art.coleka.webp",
    );
    // User /uploads pin still wins over catalogue art.
    expect(variantRendering("normal", pokemon, BASE).imageUrl).toBe(BASE);
  });

  it("keeps Affiche /cards/…/art.* picks (Sync densifies item.imageUrl instead)", () => {
    const carddass = {
      finishes: ["normal"],
      plainFinishes: ["normal"],
      effectPack: "naruto-carddass",
      imageUrl: "/assets/naruto/carddass/prints/s5-ni0229-fr/face",
      thumbnailUrl: "/assets/naruto/carddass/prints/s5-ni0229-fr/thumb",
    };
    const affichePick =
      "/assets/naruto/carddass/cards/fr/s5/ni0229/art.carddass.jpg";
    expect(variantRendering("normal", carddass, affichePick).imageUrl).toBe(
      affichePick,
    );
    expect(
      variantRendering("normal", carddass, "/uploads/my-scan.jpg").imageUrl,
    ).toBe("/uploads/my-scan.jpg");
    // No item cover → catalogue print role.
    expect(variantRendering("normal", carddass, null).imageUrl).toBe(
      carddass.imageUrl,
    );
  });

  it("prefers live /prints/ over a stale /prints/ stem left on the item", () => {
    const mythos = {
      finishes: ["holo"],
      plainFinishes: [] as string[],
      effectPack: "naruto-mythos",
      foilMaskUrl: "/assets/naruto/mythos/full_foil_mask.webp",
      imageUrl: "/assets/naruto/mythos/prints/ks1promo-0133-vv2-en/face",
      thumbnailUrl: "/assets/naruto/mythos/prints/ks1promo-0133-vv2-en/thumb",
    };
    const staleStem = "/assets/naruto/mythos/prints/vv2-0133-fr/face";
    expect(variantRendering("holo", mythos, staleStem).imageUrl).toBe(
      mythos.imageUrl,
    );
  });

  it("treats an unrecognized variant as plain rather than guessing", () => {
    expect(variantRendering("Rainbow", lorcana, BASE)).toMatchObject({
      imageUrl: BASE,
      foilMaskUrl: null,
      varnishMaskUrl: null,
      effectPackId: "lorcana",
      finish: null,
      varnishType: null,
      shader: null,
      varnish: null,
    });
  });

  it("keeps the effect pack for backs when the copy has no variant", () => {
    expect(variantRendering(null, lorcana, BASE)).toMatchObject({
      imageUrl: BASE,
      foilMaskUrl: null,
      effectPackId: "lorcana",
      finish: null,
      shader: null,
    });
    expect(variantRendering("  ", lorcana, BASE)).toMatchObject({
      effectPackId: "lorcana",
      finish: null,
    });
  });

  it("implies the only finish on foil-only prints when the copy has no variant", () => {
    expect(
      variantRendering(
        null,
        {
          finishes: ["holo"],
          plainFinishes: [],
          effectPack: "dbs-jcc",
          foilMaskUrl: "/assets/dragonball/jcc/full_foil_mask.webp",
        },
        BASE,
      ),
    ).toMatchObject({
      finish: "holo",
      foilMaskUrl: "/assets/dragonball/jcc/full_foil_mask.webp",
      effectPackId: "dbs-jcc",
      shader: { id: "flare" },
    });
  });

  it("keeps the declared default when a print gained separate releases", () => {
    const promo = {
      finishes: ["holo", "Sequin"],
      plainFinishes: [],
      defaultFinish: "holo",
      effectPack: "dbs-jcc",
    };
    expect(variantRendering(null, promo, BASE).finish).toBe("holo");
    expect(variantRendering("Sequin", promo, BASE).finish).toBe("Sequin");
    expect(variantRendering("reverse", promo, BASE).finish).toBeNull();
  });

  it("does not promote a stale plain variant onto a foil-only retail key", () => {
    // TE-007 retail is holo-only; opened non-holo lives on *-prerelease.
    // A copy still tagged `normal` on retail must stay flat — not become holo.
    expect(
      variantRendering(
        "normal",
        {
          finishes: ["holo"],
          plainFinishes: [],
          effectPack: "naruto-carddass",
          foilMaskUrl: "/assets/naruto/masks/holo.webp",
        },
        BASE,
      ),
    ).toMatchObject({
      finish: null,
      foilMaskUrl: null,
      shader: null,
      effectPackId: "naruto-carddass",
    });
  });

  it("gives no effect before the provider has answered", () => {
    expect(variantRendering("Silver", null, BASE)).toMatchObject({
      imageUrl: BASE,
      foilMaskUrl: null,
      varnishMaskUrl: null,
      ...plainFields,
    });
  });

  it("prefers a per-finish foil mask when the provider supplies one", () => {
    expect(
      variantRendering(
        "Silver",
        {
          ...lorcana,
          foilMaskUrl: "/uploads/mask.jpg",
          finishFoilMaskUrls: { Silver: "/assets/live/mask.png" },
        },
        BASE,
      ).foilMaskUrl,
    ).toBe("/assets/live/mask.png");
  });

  it("matches the finish case-insensitively", () => {
    expect(variantRendering("silver", lorcana, BASE).foilMaskUrl).toBe(
      "/uploads/mask.jpg",
    );
  });

  it("draws each finish from pack.resolveCss, not Unity finishShaders", () => {
    const enchanted = {
      finishes: ["Lava"],
      plainFinishes: [],
      effectPack: "lorcana",
      foilMaskUrl: "/uploads/mask.jpg",
      varnishMaskUrl: null,
    };

    expect(variantRendering("Lava", enchanted, BASE).shader?.id).toBe("lava");
    expect(variantRendering("Silver", lorcana, BASE).shader?.id).toBe("silver");
  });

  it("accepts provider finishShaders only when they are CSS look ids", () => {
    // Stale / partial candidates without effectPack still got CSS via this table.
    const legacy = {
      finishes: ["Lava"],
      plainFinishes: [],
      finishShaders: { Lava: "lava" },
      foilMaskUrl: "/uploads/mask.jpg",
    };
    expect(variantRendering("Lava", legacy, BASE).shader?.id).toBe("lava");
  });

  it("uses house flare for an unknown Lorcana foil finish", () => {
    const unknown = {
      finishes: ["Kaleidoscope"],
      plainFinishes: [],
      effectPack: "lorcana",
      foilMaskUrl: "/uploads/mask.jpg",
      varnishMaskUrl: null,
    };
    expect(variantRendering("Kaleidoscope", unknown, BASE).shader?.id).toBe(
      "flare",
    );
    expect(variantRendering("Kaleidoscope", unknown, BASE).foilMaskUrl).toBe(
      "/uploads/mask.jpg",
    );
  });

  it("gives Pokémon its catalogue sheet + materialName from finishShaders", () => {
    const sheet = {
      href: "/assets/pokemon/web/x.css",
      scope: "sheet-x",
      layers: ["card__shine"],
      attributes: { "data-rarity": "illustration rare" },
      maskMode: "alpha" as const,
      engraving: "asIs" as const,
    };
    const pokemon = {
      finishes: ["holo"],
      plainFinishes: [],
      effectPack: "pokemon",
      finishShaders: { holo: "SunPillar" },
      finishSheets: { holo: sheet },
      foilMaskUrl: "/uploads/mask.jpg",
      varnishMaskUrl: null,
    };
    const rendering = variantRendering("holo", pokemon, BASE);
    /*
      Unity leaf in finishShaders → WebGL materialName ; le style CSS vient du
      catalogue. Client cannot open card_foil SQLite.
    */
    expect(rendering.sheet).toBe(sheet);
    expect(rendering.shader?.id).toBe("flare");
    expect(rendering.materialName).toBe("SunPillar");
    expect(JSON.stringify(rendering.shader)).not.toContain("/assets/lorcana/");
    expect(rendering.foilMaskUrl).toBe("/uploads/mask.jpg");
    expect(rendering.effectPackId).toBe("pokemon");

    // Stale candidate without pack id: still shiny → house flare (not Unity
    // material names, not Lorcana textures).
    const stale = { ...pokemon, effectPack: undefined };
    expect(variantRendering("holo", stale, BASE).shader?.id).toBe("flare");
    expect(variantRendering("holo", stale, BASE).materialName).toBe(
      "SunPillar",
    );
  });

  it("maps 30th live-std finishShaders leaf to PikachuFoil", () => {
    const rendering = variantRendering(
      "live-std",
      {
        finishes: ["live-std"],
        plainFinishes: [],
        effectPack: "pokemon",
        finishShaders: { "live-std": "PikachuFoil" },
        foilMaskUrl: "/uploads/mask.jpg",
      },
      BASE,
    );
    expect(rendering.materialName).toBe("PikachuFoil");
  });

  it("uses house flare when shiny finish has no pack and no CSS finishShaders", () => {
    expect(
      variantRendering(
        "Silver",
        {
          finishes: ["Silver"],
          plainFinishes: [],
          foilMaskUrl: "/uploads/mask.jpg",
        },
        BASE,
      ).shader?.id,
    ).toBe("flare");
  });

  it("carries the varnish layer when the print has one", () => {
    expect(
      variantRendering(
        "Silver",
        { ...lorcana, varnishMaskUrl: "/uploads/v.jpg" },
        BASE,
      ),
    ).toMatchObject({ varnishMaskUrl: "/uploads/v.jpg" });
  });

  it("carries effect pack metadata for foil copies", () => {
    expect(
      variantRendering(
        "Silver",
        { ...lorcana, varnishType: "HighGloss" },
        BASE,
      ),
    ).toMatchObject({
      effectPackId: "lorcana",
      finish: "Silver",
      varnishType: "HighGloss",
      varnish: expect.objectContaining({ id: "hotFoil" }),
    });
  });
});
