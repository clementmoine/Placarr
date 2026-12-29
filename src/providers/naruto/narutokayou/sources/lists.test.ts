import { describe, expect, it } from "vitest";

import type { KayouChecklist } from "../identity";
import {
  parseNarutocardsSetCards,
  parseNarutocardsSetTiles,
  refreshNarutocardsChecklist,
} from "./lists";

const tile = (slug: string, title: string, small: number | string) =>
  `<a href="/sets/kayou/${slug}"><div><div>KAYOU<!-- --> ◆ Tier 2</div><strong>${title}</strong><small>${typeof small === "number" ? `${small} cards` : small}</small></div></a>`;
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
  it("lit les séries annoncées, nombre de cartes compris", () => {
    const html =
      tile(
        "kayou-t2-w9",
        "Chapter of Soldiers",
        "Wave 9 · <!-- -->1,132 cards",
      ) +
      tile("kayou-t4-w9", "Chapter of Formation · Wave 9", 186) +
      tile(
        "kayou-zh-promo",
        "Promos ZH",
        "66 cards<!-- --> · Partial checklist",
      ) +
      tile(
        "kayou-ex1",
        "KAYOU Extra Set 1",
        "Gaara SP-009 · Related wave T4W1",
      );
    expect(parseNarutocardsSetTiles(html)).toEqual([
      {
        slug: "kayou-t2-w9",
        title: "Chapter of Soldiers — Wave 9",
        cardCount: 1132,
      },
      {
        slug: "kayou-t4-w9",
        title: "Chapter of Formation — Wave 9",
        cardCount: 186,
      },
      { slug: "kayou-zh-promo", title: "Promos ZH", cardCount: 66 },
      { slug: "kayou-ex1", title: "Extra Set 1", cardCount: null },
    ]);
  });

  it("garde le losange quand la carte existe aussi sans lui", () => {
    const numbers = parseNarutocardsSetCards(
      page(
        card("NRZ08-UR-001", "Naruto"),
        card("NRZ08-◇UR-001", "Naruto"),
        card("◇NRCC-XR-001YL5", "Naruto & Sasuke"),
      ),
    ).map((row) => row.number);
    expect(numbers).toEqual([
      "nrz08.ur.001",
      "nrz08.ur.001s",
      "nrcc.xr.001yl5",
    ]);
  });

  it("complète l'adresse d'une image donnée sans le site", () => {
    const html = page(card("NR-R-001", "Naruto")).replace(
      "https://cdn.narutocards.ca",
      "/uploads",
    );
    expect(parseNarutocardsSetCards(html)[0]!.faceUrl).toBe(
      "https://www.narutocards.ca/uploads/kayou/s/NR-R-001-ZH.webp",
    );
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
      const slug = url.split("/").pop()!;
      read.push(slug);
      const html = pages[slug];
      if (html == null) throw new Error(`HTTP 503 ${slug}`);
      return html;
    };
    return { read, deps: { read: fetch, delayMs: 0 } };
  };

  it("ne relit une série que si son nombre de cartes a changé", async () => {
    const pages = {
      sets: tile("kayou-t2-w9", "Wave 9", 2) + tile("kayou-ex1", "Ex 1", 1),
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
    expect(second.read).toEqual(["sets"]);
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
    const { deps } = site({ sets: tile("kayou-ex1", "Ex 1", 4) });
    const list = await refreshNarutocardsChecklist(previous, deps);
    expect(list!.sets[0]!.cards).toEqual(previous.sets[0]!.cards);
  });

  it("laisse les cartes que d'autres listes apportent déjà", async () => {
    const { read, deps } = site({
      sets:
        tile("kayou-en-nrv01", "Chapter Jin 1 SEA", 1) +
        tile("kayou-blast-book", "Blast Book", 2) +
        tile("kayou-zh-blistert3w1", "Blister T3W1", "4 booster packs"),
      "kayou-en-nrv01": page(card("NRV01-UR-001L3", "Naruto", "EN")),
      "kayou-blast-book": page(
        card("NR-PR-026", "Naruto"),
        card("NR-SP-042", "Tsunade"),
      ),
    });
    const list = await refreshNarutocardsChecklist(null, deps);
    expect(read).toEqual(["sets", "kayou-en-nrv01", "kayou-blast-book"]);
    expect(list!.sets.flatMap((set) => set.cards.map((c) => c.number))).toEqual(
      ["nr.sp.042"],
    );
  });

  it("ne garde qu'une ligne pour une carte réécrite `CC` puis `NRCC`", async () => {
    const pages = {
      sets: tile("kayou-ninja-age-box", "Ninja Age Box", 1),
      "kayou-ninja-age-box": page(card("CC-PTR-001", "Naruto")),
    };
    const list = await refreshNarutocardsChecklist(null, site(pages).deps);
    const again = await refreshNarutocardsChecklist(
      list,
      site({
        sets: tile("kayou-ninja-age-box", "Ninja Age Box", 2),
        "kayou-ninja-age-box": page(
          card("NRCC-PTR-001", "Naruto"),
          card("NRCC-PTR-002", "Sasuke"),
        ),
      }).deps,
    );
    expect(again!.sets[0]!.cards).toHaveLength(2);
  });

  it("lit une seule fois une série sans nombre annoncé", async () => {
    const pages = {
      sets: tile("kayou-ex1", "Extra Set 1", "Gaara SP-009"),
      "kayou-ex1": page(card("NR-SP-009", "Gaara")),
    };
    const list = await refreshNarutocardsChecklist(null, site(pages).deps);
    const second = site(pages);
    await refreshNarutocardsChecklist(list, second.deps);
    expect(second.read).toEqual(["sets"]);
  });
});
