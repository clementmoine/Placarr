import { describe, expect, it } from "vitest";

import { refreshBandaiFest, refreshCardgameSealed } from "./lists";

const FEST = `<img src="/26-27/a/img_naruto03.webp" alt="NARUTO CARD GAME プレミアムカードコレクション vol.00 -チャクラセット-">
  <img src="/26-27/b/naruto_card_CC_JP_01.webp" alt=""><img src="/26-27/c/naruto_card_CC_JP_06.webp" alt="">`;

describe("listes Naruto Card Game", () => {
  it("relit les faces du Fest sans perdre un nom déjà relevé", async () => {
    const cold = await refreshBandaiFest(null, async () => FEST);
    expect(cold?.packshotUrl).toBe(
      "https://www.bandaicardgames-fest.com/26-27/a/img_naruto03.webp",
    );
    expect(cold?.cards.map((c) => [c.number, c.nameJa])).toEqual([
      ["c001", "チャクラカード C-001"],
      ["s001", "S-001"],
    ]);
    const named = {
      ...cold!,
      cards: [{ ...cold!.cards[0]!, nameJa: "うずまきナルト" }],
    };
    const again = await refreshBandaiFest(named, async () => FEST);
    expect(again?.cards.map((c) => c.nameJa)).toEqual([
      "うずまきナルト",
      "S-001",
    ]);
    expect(await refreshBandaiFest(named, async () => "")).toBeNull();
  });

  it("relit le prix de chaque boutique, et le garde si elle ne répond pas", async () => {
    const list = await refreshCardgameSealed(null, async (url) => {
      if (url.endsWith(".json")) {
        return JSON.stringify({
          product: { variants: [{ id: 58417751195992, price: "95.00" }] },
        });
      }
      if (url.includes("english")) throw new Error("503");
      return `<meta property="product:price:amount" content="149.99" /><meta property="product:price:currency" content="EUR" />`;
    });
    expect(list?.products.map((p) => [p.slug, p.priceCents])).toEqual([
      ["display-launch-fr", 14999],
      ["display-launch-en", 17999],
      ["display-launch-jp", 9500],
      ["case-launch-jp", 120000],
      ["premium-chakra-vol00-jp", 1650],
    ]);
    expect(
      await refreshCardgameSealed(list, async () => {
        throw new Error("503");
      }),
    ).toBeNull();
  });
});
