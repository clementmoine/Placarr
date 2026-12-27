import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { houseFoil, listHouseFoilNames } from "@/effects/pokemon/houseFoils";
import { paperMaterial } from "@/effects/pokemon/materials";

import { withReverseFinishes } from "../../reverseFoils";
import {
  backgroundMask,
  isRefusedReverse,
  REVERSE_LAYOUTS,
  reverseLayoutOf,
  reverseMaskSvg,
} from "./reverseLayouts";
import { reverseCards, reverseIndex } from "./syncReverseFoils";

const card = (id: string, category: string, finishes?: string[]) => ({
  id,
  name: id,
  category,
  finishes,
});

describe("reverses d'avant 2011", () => {
  it("ne retient que les cartes attestées dont la zone est connue", () => {
    const sold = ["normal", "reverse"];
    expect(reverseLayoutOf(card("dp1-20", "Pokemon", sold))?.id).toBe(
      "dp-pokemon",
    );
    expect(reverseLayoutOf(card("pl2-90", "Trainer", sold))?.id).toBe(
      "dp-trainer",
    );
    // Pas de reverse au relevé, Énergie, série au motif inconnu.
    expect(reverseLayoutOf(card("dp1-20", "Pokemon", ["normal"]))).toBeNull();
    expect(reverseLayoutOf(card("dp1-20", "Pokemon"))).toBeNull();
    expect(reverseLayoutOf(card("dp2-120", "Energy", sold))).toBeNull();
    expect(reverseLayoutOf(card("ecard3-5", "Pokemon", sold))).toBeNull();
  });

  it("range chaque carte sous sa mise en page", () => {
    const cards = reverseCards([
      card("hgss1-4", "Pokemon", ["holo", "reverse"]),
      card("hgss1-5", "Pokemon", ["holo"]),
    ]);
    expect(cards.map(({ layout, printKey }) => [layout.id, printKey])).toEqual([
      ["hgss-pokemon", "pokemon:hgss1-4"],
    ]);
  });

  it("n'annonce un masque commun que s'il existe pour toute la mise en page", () => {
    const { layouts } = reverseIndex({});
    expect(layouts["hgss-pokemon"]).toEqual({
      material: "Rainbow",
      maskUrl: "/assets/pokemon/textures/reverse/hgss-pokemon/mask-ph.webp",
    });
    expect(layouts["ex8-pokemon"]).toEqual({ material: "Pinwheel" });
    expect(layouts["ex8-trainer"]?.maskUrl).toBeTruthy();
  });

  it("dessine le masque de chaque exemple du catalogue de foils", () => {
    const drawn = Object.values(reverseIndex({}).layouts).map(
      ({ maskUrl }) => maskUrl,
    );
    const shown = listHouseFoilNames()
      .flatMap((name) => houseFoil(name)!.samples.map(({ maskUrl }) => maskUrl))
      .filter((url) => url.includes("/textures/reverse/"));
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.filter((url) => !drawn.includes(url))).toEqual([]);
  });

  it("écarte les détourages relus et jugés faux", () => {
    expect(isRefusedReverse("ex5-25")).toBe(true);
    expect(isRefusedReverse("ex5-16")).toBe(false);
  });

  it("allume le décor, pas le Pokémon ni la pastille d'évolution", () => {
    const layout = {
      window: [10, 10, 14, 12],
      badge: [10, 11, 1, 1],
    } as const;
    const subject = [0, 255, 0, 0, 0, 255, 0, 0];
    const at = (mask: Uint8Array, x: number, y: number) => mask[y * 600 + x];
    const basic = backgroundMask(layout, subject, false);
    expect([at(basic, 10, 11), at(basic, 11, 10), at(basic, 13, 10)]).toEqual([
      255, 0, 255,
    ]);
    expect(at(basic, 20, 10)).toBe(0);
    expect(at(backgroundMask(layout, subject, true), 10, 11)).toBe(0);
  });

  it("laisse mats l'illustration et le bord, sauf aux séries à bord brillant", async () => {
    for (const layout of REVERSE_LAYOUTS) {
      expect(paperMaterial(layout.material), layout.id).not.toBeNull();
      const { data, info } = await sharp(Buffer.from(reverseMaskSvg(layout)))
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const at = (x: number, y: number) =>
        data[info.channels * (y * info.width + x)];
      expect([info.width, info.height]).toEqual([600, 825]);
      const body = layout.zone === "body" ? 255 : 0;
      expect(at(300, 250), layout.id).toBe(255 - body);
      expect(at(300, 600), layout.id).toBe(body);
      expect(at(4, 600), layout.id).toBe(layout.frame[0] ? 0 : body);
    }
  });

  it("ajoute la reverse sans perdre une finition déjà listée", () => {
    const reverse = {
      material: "Rainbow",
      maskUrl: "",
      finishes: ["normal", "reverse"],
    };
    expect(withReverseFinishes([], reverse)).toEqual(["normal", "reverse"]);
    expect(withReverseFinishes(["holo"], reverse)).toEqual([
      "normal",
      "reverse",
      "holo",
    ]);
    expect(withReverseFinishes(["holo"], null)).toEqual(["holo"]);
  });
});
