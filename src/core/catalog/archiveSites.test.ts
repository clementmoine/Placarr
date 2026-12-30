import { expect, it } from "vitest";

import { PROVIDER_MODULES } from "@/core/catalog/catalog";
import { createArchivePolicy } from "@/providers/shared/wayback/archivePolicy";

const targetOf = createArchivePolicy(
  PROVIDER_MODULES.flatMap(({ info }) => info.archiveSites ?? []),
);
const family = (url: string) => {
  const target = targetOf(url);
  return target && Math.floor(target.priority / 10);
};

it("les providers déclarent annonces, boutiques et sites à ne pas envoyer", () => {
  for (const url of [
    "https://i.ebayimg.com/images/g/a/s-l1600.jpg",
    "https://static.mercdn.net/item/detail/orig/photos/m1_1.jpg",
    "https://cdn.suruga-ya.jp/database/pics/game/g1.jpg",
    "https://img.fril.jp/img/1/l/2.jpg?1750995749",
  ]) {
    expect(family(url), url).toBe(0);
  }
  expect(family("https://www.dbzcollection.fr/images/1.jpg")).toBe(1);
  expect(family("https://www.cardmarket.com/fr/Magic/Products/1")).toBe(2);
  for (const url of [
    "https://media.scanflip.fr/a.webp",
    "https://www.lerepairedudragon.fr/a.jpg",
    "https://static-sg.kayouofficial.com/a.png",
    "https://ayk-web.mo.konami.net/a.png",
    "https://picclick.it/a-123.html",
    "https://cards.scryfall.io/large/front/a.jpg",
    "https://assets.tcgdex.net/fr/a.png",
  ]) {
    expect(family(url), url).toBeNull();
  }
});
