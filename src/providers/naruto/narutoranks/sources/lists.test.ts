import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  parseInkworksChecklist,
  parseNslistsPromos,
  refreshInkworksChecklist,
  refreshSupplementalPromos,
} from "./lists";

const page = (file: string): string =>
  new TextDecoder("windows-1252").decode(
    readFileSync(path.join(__dirname, "fixtures", file)),
  );

describe("checklists Ninja Ranks", () => {
  it("relit les cent cartes de la feuille Inkworks", () => {
    const cards = parseInkworksChecklist(page("inkworks-checklist.html"));
    const count = (set: string) => cards.filter((c) => c.setCode === set);
    expect(cards).toHaveLength(100);
    expect(count("nr")).toHaveLength(72);
    expect(count("pn").map((c) => c.number)).toEqual(["0001", "t", "ga", "i"]);
    expect(cards.find((c) => c.printed === "FF-2")).toEqual({
      printed: "FF-2",
      setCode: "ff",
      number: "0002",
      name: "Naruto - Fox Spirit",
      rarity: "Friends and Foes",
    });
  });

  it("n'ajoute de nslists que les promos absentes de la feuille", async () => {
    const official = parseInkworksChecklist(page("inkworks-checklist.html"));
    expect(parseNslistsPromos(page("nslists.html"))).toHaveLength(6);
    const list = await refreshSupplementalPromos(null, official, async () =>
      page("nslists.html"),
    );
    expect(list?.cards.map((c) => [c.number, c.name])).toEqual([
      ["sd2006", "San Diego Comic Con"],
      ["p", "SDCC Passport Program for Viz Media"],
    ]);
  });

  it("garde le nom relevé sur la carte et refuse une page vide", async () => {
    const known = {
      source: "x",
      cards: [
        { printed: "PN-P", setCode: "pn", number: "p", name: "SDCC PASSPORT" },
      ],
    };
    const list = await refreshSupplementalPromos(known, [], async () =>
      page("nslists.html"),
    );
    expect(list?.cards[0]?.name).toBe("SDCC PASSPORT");
    expect(await refreshInkworksChecklist(null, async () => "")).toBeNull();
  });
});
