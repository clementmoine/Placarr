import { describe, expect, it } from "vitest";

import { load } from "cheerio";

import {
  elementLines,
  firstSchemaStringValue,
  htmlAttribute,
  metaContent,
  parseJsonLdBlocks,
  schemaNames,
  schemaOfType,
} from "./jsonLdHtml";

describe("metaContent", () => {
  it("garde l'apostrophe du contenu et accepte les deux ordres d'attributs", () => {
    const html = `
      <meta property="og:title" content="Professeur Layton et l'appel du spectre">
      <meta content='Nintendo &amp; Level-5' name="publisher">
      <meta itemprop="isbn" content="  978 2  ">`;
    expect(metaContent(html, "og:title")).toBe(
      "Professeur Layton et l'appel du spectre",
    );
    expect(metaContent(html, "PUBLISHER")).toBe("Nintendo & Level-5");
    expect(metaContent(html, "isbn")).toBe("978 2");
    expect(metaContent(html, "absent")).toBeUndefined();
  });

  it("ignore les attributs préfixés et garde un chevron entre guillemets", () => {
    const html =
      '<meta data-property="og:title" property="description" content="2 > 1">';

    expect(metaContent(html, "og:title")).toBeUndefined();
    expect(metaContent(html, "description")).toBe("2 > 1");
    expect(
      htmlAttribute(
        '<img data-src="/small.jpg" alt=" src=other" src="/full.jpg">',
        "src",
      ),
    ).toBe("/full.jpg");
  });
});

describe("JSON-LD", () => {
  const html = `<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Book"],"author":[{"name":"A"},{"name":"A"},{"text":"B"}]}]}</script>`;

  it("déplie @graph et trouve le bloc du type demandé", () => {
    expect(parseJsonLdBlocks(html)).toHaveLength(2);
    expect(schemaOfType(html)?.["@type"]).toEqual(["Book"]);
  });

  it("reconnaît un type écrit en URL schema.org", () => {
    const markup = `<script type="application/ld+json">{"@type":"https://schema.org/Product","name":"P"}</script>`;
    expect(schemaOfType(markup, ["Product"])?.name).toBe("P");
  });

  it("lit les noms distincts quelle que soit la clé", () => {
    expect(schemaNames(schemaOfType(html)?.author)).toEqual(["A", "B"]);
    expect(firstSchemaStringValue({ value: "x" })).toBe("x");
  });

  it("lit le JSON brut avant de décoder les champs affichables", () => {
    const markup = `<script data-note="a > b" type='application/ld+json'>
      {"@type":"Book","name":"Roman &quot;spécial&quot;","url":"https://example.test/a?x=1&y=2"}
    </script>`;
    const schema = schemaOfType(markup);

    expect(firstSchemaStringValue(schema?.name)).toBe('Roman "spécial"');
    expect(schema?.url).toBe("https://example.test/a?x=1&y=2");
  });

  it("accepte encore un bloc entièrement encodé et ignore les blocs invalides", () => {
    const markup = `<script type="application/ld+json">{bad}</script>
      <script data-type="application/ld+json">{"@type":"Book","name":"Faux"}</script>
      <script type="application/ld+json">{&quot;@type&quot;:&quot;Book&quot;,&quot;name&quot;:&quot;A &amp; B&quot;}</script>`;

    expect(parseJsonLdBlocks(markup)).toEqual([
      { "@type": "Book", name: "A & B" },
    ]);
  });
});

describe("elementLines", () => {
  it("coupe aux <br> et aux fins de bloc, décode et retire les lignes vides", () => {
    const $ = load(
      `<table><tr><td>
        <a href="?color=1">Rouge</a><br/>
        <div>Bleu &amp; vert</div>
        <span>   </span>
        Noir
      </td></tr></table>`,
    );
    expect(elementLines($("td"))).toEqual(["Rouge", "Bleu & vert", "Noir"]);
    expect(elementLines($("th"))).toEqual([]);
  });
});
