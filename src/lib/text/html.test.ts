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
