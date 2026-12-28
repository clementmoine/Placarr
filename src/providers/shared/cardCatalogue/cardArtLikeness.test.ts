import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { cardArt } from "../../../../tests/helpers/cardArt";

import {
  cardArtLikeness,
  OTHER_PRINT_BELOW,
  SAME_PRINT_FROM,
  SURELY_SAME_PRINT,
} from "./cardArtLikeness";

describe("cardArtLikeness", () => {
  it("reconnaît la même illustration à une autre taille et dans une autre langue", async () => {
    const fr = await cardArt(1, { text: "Cette carte gagne" });
    const en = await cardArt(1, { width: 640, height: 893, text: "This card" });
    expect(await cardArtLikeness(fr, en)).toBeGreaterThan(SAME_PRINT_FROM);
  });

  it("sépare deux illustrations du même numéro", async () => {
    const score = await cardArtLikeness(await cardArt(1), await cardArt(2));
    expect(score).toBeLessThan(OTHER_PRINT_BELOW);
  });

  it("voit un tampon posé sous l'illustration sans nier la carte", async () => {
    const plain = await cardArt(1);
    const larger = await cardArt(1, { width: 512, height: 715 });
    const score = await cardArtLikeness(
      plain,
      await cardArt(1, { stamp: true }),
    );
    expect(await cardArtLikeness(plain, larger)).toBeGreaterThan(
      SURELY_SAME_PRINT,
    );
    expect(score).toBeLessThan(SURELY_SAME_PRINT);
    expect(score).toBeGreaterThan(SAME_PRINT_FROM);
  });

  it("reconnaît une carte couchée servie debout, dans les deux sens", async () => {
    const lying = await cardArt(3, { turn: 90 });
    for (const turn of [0, 180]) {
      expect(
        await cardArtLikeness(lying, await cardArt(3, { turn })),
      ).toBeGreaterThan(SAME_PRINT_FROM);
    }
  });

  it("ignore la marge transparente d'une image détourée", async () => {
    const framed = await cardArt(4, { margin: 60, format: "png" });
    expect(await cardArtLikeness(await cardArt(4), framed)).toBeGreaterThan(
      SAME_PRINT_FROM,
    );
  });

  it("ne dit rien d'une image illisible ou unie", async () => {
    const art = await cardArt(5);
    const blank = await sharp({
      create: { width: 200, height: 280, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    expect(await cardArtLikeness(art, Buffer.from("<html>"))).toBeNull();
    expect(await cardArtLikeness(art, blank)).toBeNull();
  });
});
