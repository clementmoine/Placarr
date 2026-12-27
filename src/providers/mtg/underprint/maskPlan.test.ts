import { describe, expect, it } from "vitest";

import type { MtgoCard } from "./cardData";
import type { FrameCatalogue } from "./frameCatalogue";
import { frameAssetKey, type FoilFacts, planUnderprint } from "./maskPlan";

const facts = (over: Partial<FoilFacts> = {}): FoilFacts => ({
  id: 129375,
  frame: "2015",
  border: "black",
  layout: "normal",
  effects: [],
  type: "Creature — Bird Scout",
  cost: "{1}{U}",
  colors: "U",
  power: true,
  stamp: null,
  ...over,
});

const catalogue = (over: Partial<FrameCatalogue> = {}): FrameCatalogue => ({
  roots: new Map([
    [3, "M15_Standard"],
    [4, "Borderless_Favorite"],
  ]),
  arts: [
    {
      style: 3,
      type: 1,
      file: "_m15_standard.jpg",
      box: [57.5, 116.5, 629, 461],
    },
    { style: 4, type: 1, file: "_borderless.jpg", box: [0, 0, 744, 1039] },
  ],
  underprints: new Map([
    ["438017_m15_standard.jpg", "art-hash"],
    ["438017_borderless.jpg", "full-hash"],
  ]),
  // Tout calque demandé existe, sauf mention contraire.
  layers: { get: (_kind, _style, key) => `h${key}` },
  ...over,
});
const card: MtgoCard = [438017, 31, 1];
const plan = (f: FoilFacts, c = card, db = catalogue()) =>
  planUnderprint(f, c, db);
const layers = (f: FoilFacts, c = card) => {
  const result = plan(f, c);
  if ("refused" in result) throw new Error(result.refused);
  return result.layers.map((layer) => layer.path);
};

describe("frameAssetKey", () => {
  it("retrouve les clés relevées dans frame.db", () => {
    // Cadre ordinaire enneigé, puis terrain ordinaire.
    expect(
      frameAssetKey(["General", "Ordinary", "Snow", "Normal", "Generic"]),
    ).toBe(271597697);
    expect(
      frameAssetKey(["General", "Ordinary", "Regular", "Land", "Generic"]),
    ).toBe(272777345);
  });
});

describe("planUnderprint", () => {
  it("empile l'illustration, le cadre et la plaque, dans l'ordre du client", () => {
    const result = plan(facts());
    expect(result).toMatchObject({
      art: {
        path: "Card_Art_WUP/438017_m15_standard.jpg",
        hash: "art-hash",
        box: [57.5, 116.5, 629, 461],
      },
      border: {
        path: "Frame_Textures/M15_Standard/Border_Mask/Base/General/Ordinary/PT_NO_SCR.png",
      },
    });
    expect(layers(facts())).toEqual([
      "Frame_Textures_WUP/M15_Standard/Frame/Base/General/Ordinary/Regular/Normal/Blue.png",
      "Frame_Textures_WUP/M15_Standard/PT_Plate/Blue.png",
    ]);
  });

  it("suit la couronne, le tampon, le ciel étoilé et les deux couleurs", () => {
    expect(
      layers(
        facts({
          effects: ["legendary", "enchantment"],
          type: "Legendary Enchantment Creature — God",
          cost: "{W}{U}",
          colors: "UW",
          stamp: "oval",
        }),
      ),
    ).toEqual([
      "Frame_Textures_WUP/M15_Standard/Frame/Base/General/Legendary/Nyx/Normal/Gold_WU.png",
      "Frame_Textures_WUP/M15_Standard/SCR_Bump/Base/Nyx/Normal/Gold_WU.png",
      "Frame_Textures_WUP/M15_Standard/PT_Plate/Gold.png",
    ]);
  });

  it("distingue hybride, artefact, véhicule, terrain et incolore", () => {
    const frame = (over: Partial<FoilFacts>) => layers(facts(over))[0];
    const base =
      "Frame_Textures_WUP/M15_Standard/Frame/Base/General/Ordinary/Regular";
    expect(frame({ cost: "{G/W}{G/W}", colors: "GW" })).toBe(
      `${base}/Normal/Hybrid_GW.png`,
    );
    expect(frame({ cost: "{G/W}{G}{W}", colors: "GW" })).toBe(
      `${base}/Normal/Gold_GW.png`,
    );
    expect(frame({ type: "Artifact", cost: "{2}", colors: "" })).toBe(
      `${base}/Artifact/Colorless.png`,
    );
    expect(
      frame({ type: "Artifact — Vehicle", cost: "{2}{R}", colors: "R" }),
    ).toBe(`${base}/Vehicle/Red.png`);
    expect(
      frame({
        type: "Basic Land — Island",
        cost: "",
        colors: "",
        power: false,
      }),
    ).toBe(`${base}/Land/Generic.png`);
    expect(frame({ cost: "{W}{U}{B}", colors: "BUW" })).toBe(
      `${base}/Normal/Gold.png`,
    );
  });

  it("prend le calque commun quand le style n'a pas de calque par couleur", () => {
    const generic = frameAssetKey([
      "General",
      "Ordinary",
      "Regular",
      "Normal",
      "Generic",
    ]);
    const db = catalogue({
      layers: {
        get: (kind, _style, key) =>
          kind !== "frame" || key === generic ? "h" : null,
      },
    });
    const result = plan(
      facts({ border: "borderless", effects: ["inverted"] }),
      [438017, 180, 1],
      db,
    );
    expect(result).toMatchObject({
      art: { box: [0, 0, 744, 1039] },
      layers: [
        {
          path: "Frame_Textures_WUP/Borderless_Favorite/Frame/Base/General/Ordinary/Regular/Normal/Generic.png",
        },
        {},
      ],
    });
  });

  it("se passe du tampon quand le client n'a pas de calque pour lui", () => {
    const db = catalogue({
      layers: { get: (kind) => (kind === "bump" ? null : "h") },
    });
    const result = plan(facts({ stamp: "oval" }), card, db);
    expect(result).toMatchObject({
      layers: [{}, {}],
      border: { path: expect.stringContaining("/PT_SCR.png") },
    });
  });

  it("refuse ce que la source n'atteste pas", () => {
    expect(plan(facts(), [438017, 31, 6])).toEqual({
      refused: "premium",
    });
    // Même illustration, mais carte imprimée dans un autre cadre.
    expect(plan(facts({ frame: "2003" }))).toEqual({ refused: "frame" });
    expect(plan(facts({ effects: ["extendedart"] }))).toEqual({
      refused: "frame",
    });
    expect(plan(facts(), [438017, 85, 1])).toEqual({
      refused: "frame",
    });
    expect(plan(facts(), [1, 31, 1])).toEqual({ refused: "art" });
    expect(
      plan(facts(), card, catalogue({ layers: { get: () => null } })),
    ).toEqual({ refused: "layer" });
  });
});
