import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  cropEbayDisney25CardSides,
  ebayVariationCardNumbers,
} from "./ebayDisney25Faces";
import {
  EBAY_DISNEY26_CARD_CROP,
  EBAY_DISNEY26_FIXEEZ_LEGACY_ITEM_ID,
  EBAY_DISNEY26_LEGACY_ITEM_ID,
  ebayDisney26AssetRow,
  parseEbayDisney26GroupNumber,
} from "./ebayDisney26Faces";

describe("parseEbayDisney26GroupNumber", () => {
  it.each([
    ["1", "001"],
    ["58", "058"],
    ["108", "108"],
  ] as const)("album %s → %s", (raw, number) => {
    expect(parseEbayDisney26GroupNumber(raw, "album")).toEqual({
      number,
      name: "",
    });
  });

  it.each([
    ["2 - Buzz L'Éclair", "f02", "Buzz L'Éclair"],
    ["24 - Mickey", "f24", "Mickey"],
  ] as const)("fixeez %s → %s", (raw, number, name) => {
    expect(parseEbayDisney26GroupNumber(raw, "fixeez")).toEqual({
      number,
      name,
    });
  });

  it("rejects out-of-range album / fixeez", () => {
    expect(parseEbayDisney26GroupNumber("0", "album")).toBeNull();
    expect(parseEbayDisney26GroupNumber("109", "album")).toBeNull();
    expect(parseEbayDisney26GroupNumber("25 - X", "fixeez")).toBeNull();
  });
});

describe("ebayDisney26 card side crop", () => {
  it("uses milder L/R than Disney25 on 1200-wide studio shots", async () => {
    const input = await sharp({
      create: {
        width: 1200,
        height: 1600,
        channels: 3,
        background: "#eeeeee",
      },
    })
      .jpeg()
      .toBuffer();

    const out = await cropEbayDisney25CardSides(input, EBAY_DISNEY26_CARD_CROP);
    const meta = await sharp(out).metadata();
    expect(meta.width).toBe(
      1200 - EBAY_DISNEY26_CARD_CROP.left - EBAY_DISNEY26_CARD_CROP.right,
    );
    expect(meta.height).toBe(1600);
    expect(meta.width).toBeGreaterThan(900);
  });
});

describe("ebayVariationCardNumbers", () => {
  const rows = [
    { number: "f01", fullName: "Buzz l'Éclair" },
    { number: "f02", fullName: "Woody" },
    { number: "f12", fullName: "Bambi" },
    { number: "f13", fullName: "Fixeez — Mickey" },
    { number: "f14", fullName: "Chat de Cheshire" },
    { number: "001", fullName: "Bambi" },
  ];
  const v = (number: string, name: string) => ({
    number,
    name,
    variationId: number,
  });

  it("le nom donné par le vendeur l'emporte sur sa propre numérotation", () => {
    const map = ebayVariationCardNumbers(
      [v("f01", "Bambi"), v("f02", "Buzz L'Éclair"), v("f12", "Woody")],
      rows,
    );
    expect(Object.fromEntries(map)).toEqual({
      f01: "f12",
      f02: "f01",
      f12: "f02",
    });
  });

  it("garde le numéro quand le nom y correspond ou ne correspond à aucune carte", () => {
    const map = ebayVariationCardNumbers(
      [v("f13", "Mickey"), v("f14", "Chat de Chesire"), v("f02", "")],
      rows,
    );
    expect(Object.fromEntries(map)).toEqual({
      f13: "f13",
      f14: "f14",
      f02: "f02",
    });
  });

  it("ne cherche que dans la même série et n'attribue jamais deux variations à une carte", () => {
    const map = ebayVariationCardNumbers(
      [v("f02", "Bambi"), v("f12", "Bambi")],
      rows,
    );
    // f02 → f12 (Bambi des Fixeez, pas l'album 001) entre en collision avec
    // f12 : aucune des deux n'est posée.
    expect(Object.fromEntries(map)).toEqual({});
  });
});

describe("ebayDisney26AssetRow", () => {
  const row = { variationId: "42" };
  const ledger = (legacyItemId: string) => ({
    legacyItemId,
    listingUrl: `https://www.ebay.fr/itm/${legacyItemId}`,
  });

  it("annonce Fixeez : photos signées par le vendeur → face marquée filigranée", () => {
    expect(
      ebayDisney26AssetRow(
        ledger(EBAY_DISNEY26_FIXEEZ_LEGACY_ITEM_ID),
        row,
        "f06",
        "art.ebay.jpg",
        "fr",
      ),
    ).toEqual({
      printKey: "leclerc:disney26-f06",
      lang: "fr",
      art: "art.ebay.jpg",
      sourceUrl: `https://www.ebay.fr/itm/${EBAY_DISNEY26_FIXEEZ_LEGACY_ITEM_ID}?var=42`,
      watermarked: true,
    });
  });

  it("annonce album : cartes recadrées, sans signature → marquée non filigranée", () => {
    expect(
      ebayDisney26AssetRow(
        ledger(EBAY_DISNEY26_LEGACY_ITEM_ID),
        row,
        "008",
        "art.ebay.jpg",
        "fr",
      ),
    ).toMatchObject({ printKey: "leclerc:disney26-008", watermarked: false });
  });
});
