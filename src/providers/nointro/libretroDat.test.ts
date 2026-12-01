import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseRetoolCloneList } from "./cloneLists";
import { parseClrMameProDat, parseNoIntroDatText } from "./parseDat";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("parseClrMameProDat (libretro-database)", () => {
  const dat = parseClrMameProDat(fixture("libretro-nds-excerpt.dat"));

  it("lit l'en-tête du système", () => {
    expect(dat.header.name).toBe("Nintendo - Nintendo DS");
    expect(dat.header.version).toBe("2026.11.14");
  });

  it("lit région, langues, numéro de série et ROM de chaque jeu", () => {
    const pippa = dat.games.find((game) =>
      game.name.startsWith("Pippa Funnell 2"),
    );
    expect(pippa).toMatchObject({
      name: "Pippa Funnell 2 - Farm Adventures (Europe) (En,Fr,De,Es,It,Nl,Sv,No,Da)",
      region: "Europe",
      serial: "YHZP",
    });
    expect(pippa?.languages).toContain("French");
    expect(pippa?.roms[0]).toMatchObject({
      crc: "f81006a4",
      sha1: "5060421b1e22780cf5431a508a2f6a800de8b6ca",
      size: 67108864,
    });
  });

  it("ne confond pas les parenthèses d'un nom avec la fin du bloc", () => {
    expect(dat.games.map((game) => game.name)).toContain(
      "Mario Kart DS (Europe) (En,Fr,De,Es,It) (Wii U Virtual Console)",
    );
    expect(dat.games.length).toBe(7);
  });

  it("choisit le parseur selon le contenu", () => {
    expect(
      parseNoIntroDatText(fixture("libretro-nds-excerpt.dat")).games,
    ).toHaveLength(7);
    expect(
      parseNoIntroDatText(
        '<?xml version="1.0"?><datafile><game name="X (Europe)"><rom name="x.nds" crc="01"/></game></datafile>',
      ).games[0]?.name,
    ).toBe("X (Europe)");
  });
});

describe("parseRetoolCloneList", () => {
  it("groupe les noms d'un même jeu entre régions", () => {
    const list = parseRetoolCloneList(fixture("retool-nds-excerpt.json"));
    expect(list.system).toBe("Nintendo - Nintendo DS");
    expect(list.groups).toContainEqual({
      group: "Petz - Horsez 2",
      titles: ["Petz - Horsez 2", "Pippa Funnell 2 - Farm Adventures"],
    });
  });

  it("ignore les motifs regex et un JSON illisible", () => {
    const list = parseRetoolCloneList(
      JSON.stringify({
        description: { name: "Nintendo - Nintendo DS (No-Intro)" },
        variants: [
          {
            group: "Lock's Quest",
            titles: [
              { searchTerm: "^Lock's Quest \\(USA\\)", nameType: "regex" },
            ],
          },
        ],
      }),
    );
    expect(list.groups).toEqual([]);
    expect(parseRetoolCloneList("{").groups).toEqual([]);
  });
});
