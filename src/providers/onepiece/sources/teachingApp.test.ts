import { describe, expect, it } from "vitest";

import { onepieceTeachingTexture, yieldsToTeachingFace } from "./teachingApp";

describe("onepieceTeachingTexture", () => {
  it("lit la langue dans le dossier et complète le numéro de set", () => {
    expect(onepieceTeachingTexture("images_en/cards/st1-001")).toEqual({
      key: "en st01-001",
      role: "art",
    });
    expect(onepieceTeachingTexture("images/cards/op05-097")?.key).toBe(
      "ja op05-097",
    );
  });

  it("laisse les langues que nous n'avons pas et ce qui n'est pas une carte", () => {
    for (const path of [
      "images_ko/cards/op05-097",
      "images_zh_cn/cards/st1-001",
      "images/battle/attack_num",
      "images/cards/don",
    ]) {
      expect(onepieceTeachingTexture(path), path).toBeNull();
    }
  });
});

describe("yieldsToTeachingFace", () => {
  it("passe devant une image SAMPLE, pas devant un scan propre", () => {
    expect(yieldsToTeachingFace(null)).toBe(true);
    expect(yieldsToTeachingFace("art.bandai.webp")).toBe(true);
    expect(yieldsToTeachingFace("art.tcgplus-sample.webp")).toBe(true);
    expect(yieldsToTeachingFace("art.opecards.webp")).toBe(false);
    expect(yieldsToTeachingFace("art.cardnexus.webp")).toBe(false);
  });
});
