import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  atariAgeSearchUrl,
  atariAgeSystem,
  parseAtariAgeCartPage,
  parseAtariAgeSoftwareList,
} from "./fetch";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("AtariAge parsers", () => {
  it("lit chaque variante de la liste de recherche", () => {
    const rows = parseAtariAgeSoftwareList(fixture("search-river-raid.html"));
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.find((row) => row.softwareLabelId === "409")).toEqual({
      softwareLabelId: "409",
      title: "River Raid",
      company: "Activision",
      label: "Standard",
      rarity: 2,
      rarityLabel: "Common+",
      region: "North America",
      tvFormat: "NTSC",
      hasCartScan: true,
    });
    expect(rows.find((row) => row.softwareLabelId === "2206")).toMatchObject({
      company: "Action Games",
      label: null,
      rarity: null,
      rarityLabel: "Undetermined",
      region: "South America",
    });
  });

  it("lit les scans de la face et de la tranche", () => {
    expect(parseAtariAgeCartPage(fixture("cart-409.html"))).toEqual({
      front: "/2600/carts/c_RiverRaid_front.jpg",
      end: "/2600/carts/c_RiverRaid_end.jpg",
    });
  });

  it("ne cherche que sur les systèmes du site", () => {
    expect(atariAgeSystem("atari2600")).toBe("2600");
    expect(atariAgeSystem("nes")).toBeNull();
    expect(atariAgeSearchUrl("2600", "River Raid")).toBe(
      "https://atariage.com/software_list.php?SystemID=2600&searchValue=River+Raid",
    );
  });
});
