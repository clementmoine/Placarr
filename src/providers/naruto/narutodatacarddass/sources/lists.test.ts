import { describe, expect, it } from "vitest";

import { parseTvTokyoPage, refreshChitoroshop, refreshTvTokyo } from "./lists";

const cell = (src: string, skill: string, name: string): string =>
  `<td align="center" width="151"><img src="images/_spacer.gif"><br><img src="cardimg/dcd/${src}">
    <table><tr><td class="size1115"><font>${skill}</font></td></tr><tr><td class="size1115">${name}</td></tr></table></td>`;
const page = (...cells: string[]): string =>
  `<table><tr>${cells.join("")}</tr></table>`;

describe("TV Tokyo", () => {
  it("lit technique et nom de chaque case", () => {
    expect(
      parseTvTokyoPage(
        page(
          cell("01/dn-001t.gif", "変わり身", "うずまきナルト"),
          cell("p/dnp-006.gif", "-", "うずまきナルト"),
        ),
        "dcard_01.html",
      ).map((row) => [row.printed, row.skill, row.name]),
    ).toEqual([
      ["DN-001T", "変わり身", "うずまきナルト"],
      ["DNP-006", null, "うずまきナルト"],
    ]);
  });

  it("garde la réédition la plus récente, les lignes connues et les refus", async () => {
    const known = await refreshTvTokyo(null, async (url) =>
      url.endsWith("01.html")
        ? page(cell("01/dn-009t.gif", "-", "ロック・リー"))
        : url.endsWith("02.html")
          ? page(cell("02/dn-009t.gif", "-", "ロック・リー"))
          : page(),
    );
    expect(known?.faces.map((row) => row.url.slice(-13))).toEqual([
      "02/dn-009t.gif".slice(-13),
    ]);
    const refused = {
      ...known!,
      faces: [{ ...known!.faces[0]!, ingest: false }],
    };
    const again = await refreshTvTokyo(refused, async () =>
      page(
        cell("03/dn-009t.gif", "-", "ロック・リー"),
        cell("03/dn-100t.gif", "-", "テンテン"),
      ),
    );
    expect(again?.faces.map((row) => [row.printed, row.ingest])).toEqual([
      ["DN-009T", false],
      ["DN-100T", true],
    ]);
    expect(await refreshTvTokyo(refused, async () => "")).toBeNull();
  });
});

describe("Chitoroshop", () => {
  const product = (ref: string) => ({
    handle: `naruto-${ref.toLowerCase()}-card`,
    title: `Naruto ${ref} | Narutimet Card Battle`,
    images: [{ src: "https://cdn.shopify.com/s/files/1/a.jpg" }],
  });

  it("ajoute les nouvelles cartes sans retirer celles déjà vendues", async () => {
    const first = await refreshChitoroshop(null, async () => [
      product("DN-003T"),
    ]);
    const again = await refreshChitoroshop(first, async () => [
      product("NX-101"),
    ]);
    expect(again?.faces).toHaveLength(2);
    expect(again?.listed).toBe(2);
    expect(await refreshChitoroshop(first, async () => [])).toBeNull();
  });
});
