import { describe, expect, it } from "vitest";

import {
  firstSchemaStringValue,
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
});

describe("JSON-LD", () => {
  const html = `<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Book"],"author":[{"name":"A"},{"name":"A"},{"text":"B"}]}]}</script>`;

  it("déplie @graph et trouve le bloc du type demandé", () => {
    expect(parseJsonLdBlocks(html)).toHaveLength(2);
    expect(schemaOfType(html)?.["@type"]).toEqual(["Book"]);
  });

  it("lit les noms distincts quelle que soit la clé", () => {
    expect(schemaNames(schemaOfType(html)?.author)).toEqual(["A", "B"]);
    expect(firstSchemaStringValue({ value: "x" })).toBe("x");
  });
});
