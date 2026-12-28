import { describe, expect, it } from "vitest";

import type { KayouChecklist } from "../identity";
import {
  parseNarutocardsSetCards,
  parseNarutocardsSetTiles,
  refreshNarutocardsChecklist,
} from "./lists";

const tile = (slug: string, title: string, count: number) =>
  `<li><a class="block" href="/sets/kayou/${slug}"><p class="font-medium">${title}</p><p class="text-xs">${count}<!-- --> cards</p></a></li>`;
const card = (cardNumber: string, name: string, language = "ZH") =>
  JSON.stringify({
    id: "x",
    cardNumber,
    name,
    character: name,
    artworkUrl: `https://cdn.narutocards.ca/kayou/s/${cardNumber}-${language}.webp`,
    language,
    rarity: "SP",
  }).replace(/"/g, '\\"');
const page = (...cards: string[]) =>
  `<script>self.__next_f.push([1,"{\\"cards\\":[${cards.join(",")}]}"])</script>`;

describe("narutocards.ca", () => {
  it("lit les séries annoncées par l'accueil", () => {
    expect(
      parseNarutocardsSetTiles(tile("kayou-t2-w9", "Chapter — Wave 9", 1132)),
    ).toEqual([
      { slug: "kayou-t2-w9", title: "Chapter — Wave 9", cardCount: 1132 },
    ]);
  });

  it("regroupe les langues d'une carte, image chinoise d'abord", () => {
    expect(
      parseNarutocardsSetCards(
        page(card("NR-SP-042", "Tsunade", "EN"), card("NR-SP-042", "Tsunade")),
      ),
    ).toEqual([
      {
        printed: "NR-SP-042",
        number: "nr.sp.042",
        name: "Tsunade",
        rarity: "SP",
        faceUrl: "https://cdn.narutocards.ca/kayou/s/NR-SP-042-ZH.webp",
        faceUrlAlternates: [
          "https://cdn.narutocards.ca/kayou/s/NR-SP-042-EN.webp",
        ],
      },
    ]);
  });

  const site = (pages: Record<string, string>) => {
    const read: string[] = [];
    const fetch = async (url: string) => {
      const slug = url.split("/").pop() || "accueil";
      read.push(slug);
      const html = pages[slug];
      if (html == null) throw new Error(`HTTP 503 ${slug}`);
      return html;
    };
    return { read, deps: { read: fetch, delayMs: 0 } };
  };

  it("ne relit une série que si son nombre de cartes a changé", async () => {
    const pages = {
      accueil: tile("kayou-t2-w9", "Wave 9", 2) + tile("kayou-ex1", "Ex 1", 1),
      "kayou-t2-w9": page(
        card("NR-R-001", "Naruto"),
        card("NR-SE-001 EX/777", "Sakura"),
      ),
      "kayou-ex1": page(card("NR-R-002", "Sasuke")),
    };
    const first = site(pages);
    const list = await refreshNarutocardsChecklist(null, first.deps);
    expect(first.read).toHaveLength(3);
    expect(list!.sets.map((s) => [s.code, s.cards.length])).toEqual([
      ["t2w9", 1],
      ["ex1", 1],
    ]);
    const second = site(pages);
    await refreshNarutocardsChecklist(list, second.deps);
    expect(second.read).toEqual(["accueil"]);
  });

  it("garde les cartes d'une série dont la page échoue", async () => {
    const previous: KayouChecklist = {
      source: "",
      url: "",
      sets: [
        {
          slug: "kayou-ex1",
          code: "ex1",
          label: "KAYOU Ex 1",
          url: "",
          cards: [
            { printed: "NR-R-9", number: "nr.r.9", name: "Lee", rarity: "R" },
          ],
        },
      ],
    };
    const { deps } = site({ accueil: tile("kayou-ex1", "Ex 1", 4) });
    const list = await refreshNarutocardsChecklist(previous, deps);
    expect(list!.sets[0]!.cards).toEqual(previous.sets[0]!.cards);
  });
});
