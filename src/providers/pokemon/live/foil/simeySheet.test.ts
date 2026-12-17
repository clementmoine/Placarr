import { describe, expect, it } from "vitest";

import { cardLayers, pageStylesheets, scopeCardSheets } from "./simeySheet";

const assets = (stem: string) =>
  stem === "grain" ? "/assets/x/grain.webp" : null;

describe("scopeCardSheets", () => {
  it("range les couches et les variables sous la classe, sans les changer", () => {
    const { css, rarities } = scopeCardSheets(
      [
        `:root { --sun: red; font-size: 12px }
         .card { --grain: url("/img/grain.webp"); transform: scale(2); }
         .card[data-rarity="hyper rare"] { --shift: 3px }
         .card__shine { mix-blend-mode: color-dodge }
         .card[data-rarity="rare holo"]:not(.masked) .card__shine:after,
         .card[data-rarity$="reverse holo"] .card__shine,
         .card[data-rarity="rare holo v"] .card__glare {
           background: linear-gradient(red, blue), var(--grain);
         }`,
      ],
      "sheet-a",
      assets,
    );
    expect(css).toContain(".sheet-a {\n  --sun: red;\n}");
    expect(css).toContain(
      '.sheet-a.card {\n  --grain: url("/assets/x/grain.webp");\n}',
    );
    expect(css).toContain(
      '.sheet-a.card[data-rarity="hyper rare"] {\n  --shift: 3px;\n}',
    );
    expect(css).toContain(".sheet-a .card__shine {");
    expect(css).toContain(
      '.sheet-a.card[data-rarity="rare holo"]:not(.masked) .card__shine:after,',
    );
    expect(css).toContain("linear-gradient(red, blue), var(--grain)");
    expect(css).not.toContain("font-size");
    expect(css).not.toContain("scale(2)");
    expect(rarities).toEqual(["rare holo", "reverse holo"]);
  });

  it("laisse à l'app ce qui tient la carte", () => {
    const { css } = scopeCardSheets(
      [
        `.card__rotator { perspective: 600px }
         .card__rotator * { width: 100% }
         .card:not(.interactive):hover { --pointer-x: 25% !important; top: 0 }
         button.card__rotator { border: 0 }
         .card__front { opacity: 0 }`,
      ],
      "s",
      assets,
    );
    expect(css).not.toMatch(/rotator|front|perspective|top: 0/);
  });

  it("remplace les fenêtres fixes par le masque de la carte", () => {
    const { css } = scopeCardSheets(
      [
        `.card .card__shine, .card .card__glare:after { clip-path: var(--clip); opacity: 1 }
         .card.ball .card__shine { mask: none }
         .card .card__shine:after { --mask: var(--ball); clip-path: var(--clip-borders-invert) }`,
      ],
      "s",
      assets,
    );
    expect(css).not.toContain("clip-path");
    expect(css).toContain(".s.card .card__shine {\n  opacity: 1;\n}");
    expect(css).toMatch(
      /card__glare:after \{[^}]*mask-composite: var\(--window, intersect\)/,
    );
    // Le motif Poké Ball reste découpé : sa couche porte le vrai masque.
    expect(css).toContain(
      ".s.card.ball .card__shine {\n  mask: var(--card-mask) center / 100% 100%;",
    );
    expect(css).toContain("mask-mode: alpha");
  });

  it("garde les requêtes média à leur place", () => {
    const { css } = scopeCardSheets(
      [
        `.card .card__shine { --a: 1px }
         @media screen and (max-width: 900px) { .card .card__shine { --a: .5px } }
         .card .card__glare { --b: 2px }`,
      ],
      "s",
      assets,
    );
    expect(css.indexOf("--a: 1px")).toBeLessThan(css.indexOf("@media"));
    expect(css.indexOf("@media")).toBeLessThan(css.indexOf("--b: 2px"));
  });

  it("signale une image qu'on n'a pas", () => {
    const { css, missing } = scopeCardSheets(
      [`.card__shine { background: url(https://cdn/x/new-foil.webp) }`],
      "s",
      assets,
    );
    expect(missing).toEqual(["https://cdn/x/new-foil.webp"]);
    expect(css).toContain("background: none");
  });

  it("lit comment la feuille prend ses masques", () => {
    const rule = (extra: string) =>
      scopeCardSheets([`.card.masked .card__shine { ${extra} }`], "s", assets)
        .maskMode;
    expect(rule("mask-mode: luminance")).toBe("luminance");
    expect(rule("mask-image: var(--mask)")).toBe("alpha");
  });
});

describe("page amont", () => {
  it("rend ses feuilles dans l'ordre, sans les polices", () => {
    expect(
      pageStylesheets(
        `<link rel="stylesheet" href="https://fonts/x.css">
         <link rel="stylesheet" href="css/cards/base.css" />
         <link rel="icon" href="/a.png"><link href="/css/cards.css" rel="stylesheet">`,
      ),
    ).toEqual(["css/cards/base.css", "css/cards.css"]);
  });

  it("rend les couches du composant, du fond vers le dessus", () => {
    expect(
      cardLayers(
        `<div class="card__front"><img/>
         <div class="card__shine"></div><div class="card__glitter"></div>
         <div class="card__glare"></div><div class="card__glare2"></div></div>`,
      ),
    ).toEqual(["card__shine", "card__glitter", "card__glare", "card__glare2"]);
  });
});
