import { describe, expect, it } from "vitest";

import { decodeHtmlEntities, decodeHtmlLine } from "./html";

describe("decodeHtmlEntities", () => {
  it("décode toutes les entités, une seule fois", () => {
    expect(
      decodeHtmlEntities("Pok&eacute;mon &amp;lt;3 &#39;x&#x27; &nbsp;a"),
    ).toBe("Pokémon &lt;3 'x'  a");
  });
});

describe("decodeHtmlLine", () => {
  it("regroupe les espaces et rogne", () => {
    expect(decodeHtmlLine("  Coupe&nbsp;du\n Monde  ")).toBe("Coupe du Monde");
  });
});

describe("htmlToLine / htmlToParagraphs", () => {
  it("une ligne : balises, scripts et entités", async () => {
    const { htmlToLine, cleanHtmlLine } = await import("./html");
    expect(
      htmlToLine("<p>Mario <b>Kart</b><br>DS<script>x()</script> &amp; co</p>"),
    ).toBe("Mario Kart DS & co");
    expect(cleanHtmlLine("  <br> ")).toBeUndefined();
    expect(cleanHtmlLine(null)).toBeUndefined();
  });

  it("paragraphes : sauts de ligne et puces gardés", async () => {
    const { htmlToParagraphs } = await import("./html");
    expect(
      htmlToParagraphs(
        "<p>Un  jeu</p><p>Deux<br/>lignes</p><ul><li>A</li><li>B</li></ul>",
      ),
    ).toBe("Un jeu\n\nDeux\nlignes\n\n• A\n• B");
  });
});
