import { describe, expect, it } from "vitest";

import type { ScryfallCard } from "../harvest/scryfallBulk";
import { createFoilFactsCollector, foilTreatment } from "./foilFacts";

const card = (over: Partial<ScryfallCard> = {}): ScryfallCard => ({
  id: "x",
  name: "Plumecreed Escort",
  lang: "en",
  set: "blb",
  collector_number: "65",
  mtgo_id: 129375,
  finishes: ["nonfoil", "foil"],
  frame: "2015",
  border_color: "black",
  layout: "normal",
  type_line: "Creature — Bird Scout",
  mana_cost: "{1}{U}",
  colors: ["U"],
  power: "2",
  ...over,
});

describe("foilTreatment", () => {
  it("sépare le foil traditionnel des traitements spéciaux", () => {
    expect(foilTreatment(card())).toBe("traditional");
    expect(foilTreatment(card({ promo_types: ["boosterfun"] }))).toBe(
      "traditional",
    );
    expect(
      foilTreatment(card({ promo_types: ["surgefoil", "universesbeyond"] })),
    ).toBe("surge");
    expect(foilTreatment(card({ promo_types: ["fracturefoil"] }))).toBe(
      "fracture",
    );
    for (const promo of ["galaxyfoil", "textured", "neonink", "serialized"]) {
      expect(foilTreatment(card({ promo_types: [promo] }))).toBeNull();
    }
    expect(foilTreatment(card({ finishes: ["etched"] }))).toBeNull();
  });
});

describe("createFoilFactsCollector", () => {
  it("garde les tirages foil liés à MTGO et la liste des surge", () => {
    const collector = createFoilFactsCollector();
    collector.add(card());
    collector.add(card({ lang: "fr", mtgo_id: undefined }));
    collector.add(card({ collector_number: "66", mtgo_id: undefined }));
    collector.add(card({ collector_number: "67", promo_types: ["surgefoil"] }));
    const source = collector.finish("2026-12-27");
    expect(source).toEqual({
      observed: "2026-12-27",
      surge: ["mtg:blb-67"],
      fracture: {},
      prints: {
        "mtg:blb-65": {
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
        },
      },
    });
  });

  it("relie une fracture à la même illustration en foil traditionnel", () => {
    const collector = createFoilFactsCollector();
    const showcase = { set: "dsk", mtgo_id: undefined };
    // La fracture passe avant sa jumelle dans le fichier de Scryfall.
    collector.add(
      card({
        ...showcase,
        collector_number: "396",
        illustration_id: "a",
        promo_types: ["fracturefoil"],
      }),
    );
    collector.add(
      card({
        ...showcase,
        collector_number: "386",
        illustration_id: "a",
        mtgo_id: 129911,
      }),
    );
    // Même illustration dans une autre extension, puis aucune.
    collector.add(
      card({
        ...showcase,
        set: "dft",
        collector_number: "407",
        illustration_id: "a",
        promo_types: ["fracturefoil"],
      }),
    );
    const { fracture, prints } = collector.finish();
    expect(fracture).toEqual({ "mtg:dsk-396": "mtg:dsk-386" });
    expect(prints["mtg:dsk-386"]).toMatchObject({ id: 129911 });
    expect(prints["mtg:dsk-396"]).toMatchObject({
      id: 129911,
      fracture: true,
    });
    expect(prints["mtg:dft-407"]).toBeUndefined();
  });
});
