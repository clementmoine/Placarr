import { describe, expect, it } from "vitest";

import {
  extractScanflipPageResultForTests,
  normalizeScanflipCardForTests,
  parseScanflipExplorerHtml,
} from "./client";

// Re-export test hooks — added below in client via test-only exports.
describe("scanflip client normalize", () => {
  it("keeps code, name and CDN face", () => {
    const card = normalizeScanflipCardForTests({
      id: "abc",
      slug: "ks-001-fr-hiruzen-sarutobi",
      code: "KS-001",
      name: "Hiruzen Sarutobi",
      version: "Le Professeur",
      imageCdn: "https://media.scanflip.fr/x/a.jpg",
      imageLowResCdn: "https://media.scanflip.fr/x/b.jpg",
      expansionName: "Konoha Shidō",
      rarity: { code: "C", name: "Common" },
      releaseDate: "!Date:2024-01-01T00:00:00.000Z",
    });
    expect(card).toMatchObject({
      code: "KS-001",
      name: "Hiruzen Sarutobi",
      rarityCode: "C",
      releaseDate: "2024-01-01",
      imageCdn: "https://media.scanflip.fr/x/a.jpg",
    });
  });

  it("reads telefunc ret.data pages", () => {
    const page = extractScanflipPageResultForTests({
      ret: {
        data: {
          page: 2,
          pageSize: 500,
          totalCount: 1000,
          data: [
            {
              id: "1",
              slug: "ldd-f000",
              code: "LDD-F000",
              name: "Dragon à Trois Cornes",
              imageCdn: "https://media.scanflip.fr/a",
            },
          ],
        },
      },
    });
    expect(page?.page).toBe(2);
    expect(page?.data[0]?.code).toBe("LDD-F000");
  });

  it("parses SSR HTML tiles when pageContext JSON is gone", () => {
    const html = `
      totalCount:42245,
      <img src="https://media.scanflip.fr/x/ldd.jpg" />
      <span class="min-w-fit text-xs text-muted-foreground font-bold">LDD-F000</span>
      <a href="/fr/yugioh/card/ldd-f000-scr-dragon-a-trois-cornes">x</a>
    `;
    const page = parseScanflipExplorerHtml(html, 1);
    expect(page.totalCount).toBe(42245);
    expect(page.data).toEqual([
      expect.objectContaining({
        code: "LDD-F000",
        slug: "ldd-f000-scr-dragon-a-trois-cornes",
        imageCdn: "https://media.scanflip.fr/x/ldd.jpg",
      }),
    ]);
  });
});

describe("parseScanflipExplorerHtml — tuiles du 2026-12-19", () => {
  it("lit code, nom et lien d'une tuile Naruto Mythos (`/cards/`, code en `title`)", () => {
    const html = `
      <h3 class="font-bold">403 Cartes</h3><script>self.__next_f.push([1,"totalCount:403"])</script>
      <div id="cards-list" data-sf-list="naruto-cards">
        <div data-sf-tile="" class="bg-background">
          <div class="font-bold text-sm text-black text-left" title="Hiruzen Sarutobi">Hiruzen Sarutobi</div>
          <div class="h-4 italic" title="Le Professeur">Le Professeur</div>
          <picture class="contents"><img src="https://media.scanflip.fr/abc/KS-001.jpg" alt="Hiruzen Sarutobi"/></picture>
          <span class="min-w-0 truncate text-xs text-muted-foreground font-bold" title="KS-001">KS-001</span>
          <a class="shrink-0" href="/fr/naruto-mythos/cards/ks-001-fr-hiruzen-sarutobi"><svg/></a>
        </div>
      </div>`;
    const page = parseScanflipExplorerHtml(html, 1);
    expect(page.totalCount).toBe(403);
    expect(page.data).toEqual([
      expect.objectContaining({
        code: "KS-001",
        name: "Hiruzen Sarutobi",
        slug: "ks-001-fr-hiruzen-sarutobi",
        imageCdn: "https://media.scanflip.fr/abc/KS-001.jpg",
      }),
    ]);
  });
});
