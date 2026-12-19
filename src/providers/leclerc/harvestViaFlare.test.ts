import { AxiosHeaders, type AxiosResponse } from "axios";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/httpClient", () => ({
  httpGet: vi.fn(),
}));

import { httpGet } from "@/lib/http/httpClient";
import {
  harvestTcdbSet,
  LECLERC_TCDB_SETS,
  parseColekaListingHtml,
  parseTcdbChecklistHtml,
} from "./harvestViaFlare";

describe("leclerc harvestViaFlare parsers", () => {
  it("parses TCDB checklist rows with rarities", () => {
    const html = `<table>
      <tr>
        <td><a href="/ViewCard.cfm/sid/454491/cid/1/2022-E-Leclerc-Marvel-Pars-en-Mission-42-Spider-Man">x</a></td>
        <td><a href="/Person.cfm/pid/1/Spider-Man">Spider-Man</a> FOIL</td>
      </tr>
      <tr>
        <td><a href="/ViewCard.cfm/sid/454491/cid/2/2022-E-Leclerc-Marvel-Pars-en-Mission-101-Groot">x</a></td>
        <td><a href="/Person.cfm/pid/2/Groot">Groot</a> GOLD</td>
      </tr>
      <tr>
        <td><a href="/ViewCard.cfm/sid/454491/cid/3/2022-E-Leclerc-Marvel-Pars-en-Mission-1-Thor">x</a></td>
        <td><a href="/Person.cfm/pid/3/Thor">Thor</a></td>
      </tr>
    </table>`;
    const cards = parseTcdbChecklistHtml(html);
    expect(cards.find((c) => c.number === "042")).toEqual({
      number: "042",
      // Le nom imprimé par TCDB, pas celui recomposé depuis le slug.
      name: "Spider-Man",
      rarity: "holographique",
      href: "https://www.tcdb.com/ViewCard.cfm/sid/454491/cid/1/2022-E-Leclerc-Marvel-Pars-en-Mission-42-Spider-Man",
    });
    expect(cards.find((c) => c.number === "101")?.rarity).toBe("gold");
    expect(cards.find((c) => c.number === "001")?.rarity).toBeUndefined();
  });

  it("parses Coleka product titles with Ref", () => {
    const html = `
      <h3 class="product-title">Mickey</h3>
      <span><span class="ref">Ref. 7</span></span>
      <h3 class="product-title">Fixeez Mickey</h3>
      <span><span class="ref">Ref. 201</span></span>
    `;
    const cards = parseColekaListingHtml(html);
    expect(cards).toEqual([{ number: "007", name: "Mickey" }]);
  });

  it("crawls TCDB pages through the shared HTTP client", async () => {
    const mockedHttpGet = vi.mocked(httpGet);
    const html = `<table><tr><td><a href="/ViewCard.cfm/sid/454652/cid/1/2021-E-Leclerc-Marvel-1-Iron-Man">x</a></td></tr></table>`;
    const response: AxiosResponse<string> = {
      data: html,
      status: 200,
      statusText: "OK",
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
    };
    mockedHttpGet.mockResolvedValue(response);

    const cards = await harvestTcdbSet(LECLERC_TCDB_SETS[0]!);

    expect(cards).toEqual([
      {
        number: "001",
        name: "Iron Man",
        href: "https://www.tcdb.com/ViewCard.cfm/sid/454652/cid/1/2021-E-Leclerc-Marvel-1-Iron-Man",
      },
    ]);
    expect(mockedHttpGet).toHaveBeenCalledTimes(2);
    expect(mockedHttpGet).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("/Checklist.cfm/sid/454652/"),
      expect.objectContaining({
        hostProfile: "scrape",
        responseType: "text",
        validateStatus: expect.any(Function),
      }),
    );
    expect(mockedHttpGet).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("?PageIndex=2"),
      expect.any(Object),
    );
  });
});

describe("parseTcdbChecklistHtml — liste du 2026-12-19", () => {
  const row = (cid: string, slug: string, number: string, cell: string) => `
    <tr bgcolor="#F7F9F9">
      <td nowrap="" valign="top" width="25" height="35"><a name="${cid}" id="${cid}"></a><a href="/ViewCard.cfm/sid/454652/cid/${cid}/${slug}?PageIndex=1"><img loading="lazy" class="bshadow" src="/Images/Thumbs/Non-Sport/454652/454652_${cid}Thumb.jpg" alt="Image thumbnail"></a></td>
      <td nowrap="" valign="top"><a href="/ViewCard.cfm/sid/454652/cid/${cid}/${slug}?PageIndex=1">${number}</a></td>
      <td valign="top" width="90%" colspan="2">${cell}</td>
      <td valign="top" width="45%"></td>
    </tr>`;

  it("lit le nom imprimé (accents, apostrophes, « + ») et la rareté sans lien de personnage", () => {
    const html = `<table>
      ${row("25923938", "2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-11-La-Gu-pe", "11", `<a href="/Person.cfm/pid/70479/La-Gu-pe">La Guèpe</a> <br><figcaption class="figure-caption">The Wasp</figcaption>`)}
      ${row("25923991", "2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-64-Courage-1", "64", `Courage +1 GLIT<br><figcaption class="figure-caption">Ghost-Spider</figcaption>`)}
      ${row("25924010", "2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-83-T-Challa-Star-Lord", "83", `T'Challa Star-Lord`)}
      ${row("25923927", "2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-02-Thor", "02", `<a href="/Person.cfm/pid/47419/Thor">Thor</a> FOIL`)}
    </table>`;
    expect(parseTcdbChecklistHtml(html)).toEqual([
      {
        number: "002",
        name: "Thor",
        rarity: "holographique",
        href: "https://www.tcdb.com/ViewCard.cfm/sid/454652/cid/25923927/2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-02-Thor",
      },
      {
        number: "011",
        name: "La Guèpe",
        rarity: undefined,
        href: "https://www.tcdb.com/ViewCard.cfm/sid/454652/cid/25923938/2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-11-La-Gu-pe",
      },
      {
        number: "064",
        name: "Courage +1",
        rarity: "pailletee",
        href: "https://www.tcdb.com/ViewCard.cfm/sid/454652/cid/25923991/2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-64-Courage-1",
      },
      {
        number: "083",
        name: "T'Challa Star-Lord",
        rarity: undefined,
        href: "https://www.tcdb.com/ViewCard.cfm/sid/454652/cid/25924010/2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir-83-T-Challa-Star-Lord",
      },
    ]);
  });
});
