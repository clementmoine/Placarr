import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { pokemonPaperCardDir } from "../../disk/paperCardDisk";
import { fillPokecardexJaFaces } from "./fillJaFaces";

const PAGE = `<div class="seo-links"><nav><a href="https://www.pokecardex.com/series?zone=jp">Séries</a></nav>
<h1>Golden Sky, Silvery Ocean</h1><ul>
<li><a href="https://www.pokecardex.com/carte/jp/1998">001/106 Mystherbe</a></li>
<li><a href="https://www.pokecardex.com/carte/jp/1999">002/106 Ortide</a></li>
<li><a href="https://www.pokecardex.com/carte/jp/2000">003/106 Insécateur</a></li>
<li><a href="https://www.pokecardex.com/carte/jp/2001">003/106 Doublon</a></li>
</ul></div>`;

const print = (setId: string, localId: string) => ({
  printKey: `pokemon:${setId}-${localId}`,
  setId,
  localId,
  lang: "ja",
});

describe("fillPokecardexJaFaces", () => {
  it("n'écrit que les numéros attestés une seule fois par la série", async () => {
    const cardsRoot = mkdtempSync(path.join(tmpdir(), "pcx-ja-"));
    const pages: string[] = [];
    const images: string[] = [];
    const run = () =>
      fillPokecardexJaFaces({
        cardsRoot,
        prints: [
          print("pcg4", "002"),
          print("pcg4", "003"), // deux cartes au même numéro
          print("pcg4", "107"), // absent de la page
          print("inconnu", "001"),
        ],
        fetchHtml: async (url) => {
          pages.push(url);
          return PAGE;
        },
        downloadImage: async (url) => {
          images.push(url);
          return Buffer.alloc(2000, 1);
        },
      });

    expect(await run()).toMatchObject({ written: 1, unmapped: 3, failed: 0 });
    expect(pages).toEqual(["https://www.pokecardex.com/series/jp/PCG4"]);
    expect(images).toEqual([
      "https://pokecardex-scans.b-cdn.net/sets_jp/PCG4/2.jpg?class=hd",
    ]);
    const dir = pokemonPaperCardDir({
      setId: "pcg4",
      lang: "ja",
      localId: "002",
      cardsRoot,
    });
    expect(existsSync(dir) && readdirSync(dir)).toContain("art.pokecardex.jpg");

    // Déjà une face : rien n'est retéléchargé.
    expect(await run()).toMatchObject({ written: 0, skipped: 1 });
    expect(images).toHaveLength(1);
  });

  it("ne demande aucune page quand rien ne manque", async () => {
    const report = await fillPokecardexJaFaces({
      prints: [],
      fetchHtml: async () => {
        throw new Error("aucune requête attendue");
      },
    });
    expect(report.written).toBe(0);
  });
});
