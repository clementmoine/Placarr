/**
 * Site officiel sous WordPress (relevé du 19 décembre 2026) — fixtures tirées
 * des vraies pages `https://disneylorcana.com/<lang>/product/<slug>/`, élaguées
 * des scripts / styles / srcset (`fixtures/official-site/`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  inferLangFromPackshotUrl,
  inferOfficialSetId,
  inferPackshotKind,
  judgeOfficialSiteHarvest,
  officialSiteHomeUrl,
  officialSiteImageUrl,
  officialSiteProductUrl,
  parseOfficialProductMenu,
  parseOfficialProductPage,
  parseOfficialSitemap,
  parseOfficialSpoilerTitle,
  type OfficialProductPage,
} from "./officialSite";

const FIXTURES = path.join(__dirname, "fixtures", "official-site");
const fixture = (name: string) =>
  readFileSync(path.join(FIXTURES, name), "utf8");

const UPLOADS = "https://disneylorcana.com/wp-content/uploads";

function page(slug: string, lang: string): OfficialProductPage {
  const locale = { fr: "fr-FR", en: "en-US", de: "de-DE", it: "it-IT" }[lang]!;
  return parseOfficialProductPage(fixture(`${slug}.${lang}.html`), slug, {
    locale,
  });
}

function kindsByLang(p: OfficialProductPage): string[] {
  return p.packshots
    .map((s) => `${s.kind}:${inferLangFromPackshotUrl(s.url) ?? "?"}`)
    .sort();
}

describe("URLs WordPress", () => {
  it("vise les chemins canoniques /<lang>/product/<slug>/", () => {
    expect(officialSiteHomeUrl("fr-FR")).toBe("https://disneylorcana.com/fr/");
    expect(officialSiteProductUrl("hyperia-city", "de-DE")).toBe(
      "https://disneylorcana.com/de/product/hyperia-city/",
    );
  });

  it("ramène l'image Jetpack (i0.wp.com, ?fit=) à l'original WordPress", () => {
    expect(
      officialSiteImageUrl(
        "https://i0.wp.com/disneylorcana.com/wp-content/uploads/2026/10/WHTZuxaqg5_fr.png?fit=648%2C300&ssl=1",
      ),
    ).toBe(`${UPLOADS}/2026/10/WHTZuxaqg5_fr.png`);
    expect(officialSiteImageUrl("data:image/svg+xml;base64,AAAA")).toBeNull();
  });
});

describe("parseOfficialProductMenu (WordPress)", () => {
  it("lit le sous-menu Produits FR avec ses libellés", () => {
    const menu = parseOfficialProductMenu(fixture("home.fr.html"));
    expect(menu.map((e) => e.slug).sort()).toEqual([
      "2-player-starter-set",
      "attack-of-the-vine",
      "collection-starter-set",
      "cosmic-quest",
      "fabled",
      "hyperia-city",
      "into-the-inkdark",
      "wilds-unknown",
      "winterspell",
    ]);
    expect(menu.find((e) => e.slug === "attack-of-the-vine")?.title).toBe(
      "Invasion épineuse!",
    );
    expect(menu.find((e) => e.slug === "fabled")?.title).toBe("Fabuleux");
  });

  it("lit le menu italien", () => {
    const menu = parseOfficialProductMenu(fixture("home.it.html"));
    expect(menu.find((e) => e.slug === "into-the-inkdark")?.title).toBe(
      "NELLE TERRE OSCURE",
    );
    expect(menu.some((e) => e.slug === "books")).toBe(false);
  });
});

describe("parseOfficialSitemap", () => {
  it("liste toutes les fiches produit, anciennes extensions comprises", () => {
    const { productSlugs } = parseOfficialSitemap(fixture("sitemap-1.en.xml"));
    expect(productSlugs).toContain("the-first-chapter");
    expect(productSlugs).toContain("whispers");
    expect(productSlugs).toContain("great-hunny-rescue");
    expect(productSlugs).toContain("elsa-gift-box");
    // Sous-pages, page liste et livres : pas des fiches produit.
    expect(productSlugs).not.toContain("chain-stores");
    expect(productSlugs).not.toContain("retailers");
    expect(productSlugs).not.toContain("books");
    expect(productSlugs).not.toContain("");
  });

  it("suit l'index Jetpack vers les sitemaps de pages", () => {
    const index = `<?xml version="1.0"?><sitemapindex>
<sitemap><loc>https://disneylorcana.com/en/sitemap-1.xml</loc></sitemap>
<sitemap><loc>https://disneylorcana.com/en/image-sitemap-index-1.xml</loc></sitemap>
</sitemapindex>`;
    expect(parseOfficialSitemap(index).childSitemaps).toEqual([
      "https://disneylorcana.com/en/sitemap-1.xml",
    ]);
  });
});

describe("parseOfficialProductPage (WordPress)", () => {
  it("Hyperia City FR : logo, trois packshots FR, spoilers titrés", () => {
    const p = page("hyperia-city", "fr");
    expect(p.setId).toBe("set14");
    expect(p.lang).toBe("fr");
    expect(p.sourceUrl).toBe(
      "https://disneylorcana.com/fr/product/hyperia-city/",
    );
    expect(p.logoUrl).toBe(`${UPLOADS}/2026/10/WHTZuxaqg5_fr.png`);
    expect(p.packshots.map((s) => s.kind).sort()).toEqual([
      "display",
      "prerelease",
      "trove",
    ]);
    expect(p.packshots.every((s) => s.url.startsWith(UPLOADS))).toBe(true);
    expect(p.packshots.find((s) => s.kind === "display")?.url).toBe(
      `${UPLOADS}/2026/10/fr_6s4w2snbfe.webp`,
    );
    const titles = p.spoilers.map((s) => s.title);
    expect(titles).toContain("Hector Rivera - Musicien de rue");
    expect(titles).toContain("Pepita - Bras droit d'Imelda");
    // Teaser carré, tapis, écran d'appli : jamais des cartes.
    expect(titles.some((t) => /ancêtres|playmat|smartphone/i.test(t))).toBe(
      false,
    );
    expect(p.spoilers.every((s) => s.kind === "reveal")).toBe(true);
  });

  it("Hyperia City EN / DE / IT : une variante par type et par langue", () => {
    expect(kindsByLang(page("hyperia-city", "en"))).toEqual([
      "display:en",
      "prerelease:en",
      "trove:en",
    ]);
    expect(kindsByLang(page("hyperia-city", "de"))).toEqual([
      "display:de",
      "prerelease:de",
      "trove:de",
    ]);
    // La page IT ré-emploie le visuel EN du Trésor : il garde sa langue.
    expect(kindsByLang(page("hyperia-city", "it"))).toEqual([
      "display:it",
      "prerelease:it",
      "trove:en",
    ]);
    expect(page("hyperia-city", "de").logoUrl).toBe(
      `${UPLOADS}/2026/10/WHTZuxaqg5_de.png`,
    );
  });

  it("Fabled FR : logo localisé, trésor + boîte de boosters, pas de deck box ni logo RPH", () => {
    const p = page("fabled", "fr");
    expect(p.setId).toBe("set9");
    expect(p.logoUrl).toBe(`${UPLOADS}/2026/10/fr_xdceeumyxu_v2.webp`);
    expect(p.packshots.map((s) => s.kind).sort()).toEqual(["display", "trove"]);
    expect(p.packshots.some((s) => /deck/i.test(s.alt))).toBe(false);
  });

  it("Great Hunny Rescue EN : spoilers sur la carte, pas l'illustration recadrée", () => {
    const p = page("great-hunny-rescue", "en");
    expect(p.setId).toBe("quest3");
    expect(p.logoUrl).toBe(`${UPLOADS}/2026/08/en_gosdhfht9u.png`);
    const pooh = p.spoilers.filter((s) => /winnie/i.test(s.title));
    expect(pooh).toHaveLength(1);
    expect(pooh[0]?.url).toBe(`${UPLOADS}/2026/08/en_2r4pagsgqj.webp`);
    // Photo d'ambiance et carte de rencontre : pas un SKU.
    expect(p.packshots).toEqual([]);
  });

  it("Elsa Gift Box EN : composants + « Contents Include »", () => {
    const p = page("elsa-gift-box", "en");
    expect(p.title).toBe("Elsa Gift Box");
    expect(p.packshots).toHaveLength(1);
    expect(p.packshots[0]?.kind).toBe("collector_box");
    expect(p.packshots[0]?.alt).toBe("Elsa Gift Box Components");
    expect(p.logoUrl).toBeNull();
    expect(p.contents?.trusted).toBe(true);
    expect(p.contents?.packsContained).toBe(5);
    expect(p.contents?.cardsPerPack).toBe(12);
    expect(p.contents?.bullets).toContain(
      "5 Booster packs (each with 12 randomized cards)",
    );
  });

  it("Elsa Gift Box FR : « Contenu : »", () => {
    const p = page("elsa-gift-box", "fr");
    expect(p.contents?.trusted).toBe(true);
    expect(p.contents?.packsContained).toBe(5);
    expect(p.contents?.cardsPerPack).toBe(12);
    expect(p.contents?.bullets.length).toBe(4);
  });

  it("Gateway EN : liste ul et photo de la boîte", () => {
    const p = page("gateway", "en");
    expect(p.setId).toBe("gateway1");
    expect(p.contents?.declaredCardCount).toBe(132);
    expect(p.packshots.map((s) => s.kind)).toEqual(["collector_box"]);
    expect(p.packshots[0]?.url).toBe(`${UPLOADS}/2026/08/en_tviy9z6gfk.png`);
  });

  it("2-Player Starter FR : photo produit, pas l'image clé", () => {
    const p = page("2-player-starter-set", "fr");
    expect(p.packshots).toHaveLength(1);
    expect(p.packshots[0]?.url).toBe(
      `${UPLOADS}/2026/09/fr_zaWmByVYHH_1x1.jpg`,
    );
    expect(page("2-player-starter-set", "en").contents?.declaredCardCount).toBe(
      120,
    );
  });

  it("The First Chapter EN : trésor, starters, boosters", () => {
    const p = page("the-first-chapter", "en");
    expect(p.setId).toBe("set1");
    expect(p.packshots.map((s) => s.kind).sort()).toEqual([
      "booster",
      "collector_box",
      "trove",
    ]);
  });
});

describe("alts relevés à la moisson du 19 décembre 2026", () => {
  it("coffret Collection Starter : collector_box même si l'alt cite ses boosters", () => {
    for (const [alt, file] of [
      [
        "Visuel du coffret de démarrage de la collection Disney Lorcana (édition Raiponce), incluant un portfolio, des boosters et une carte promotionnelle",
        "j8f3rdp22x_fr-2.webp",
      ],
      [
        "Spill shot of the Rapunzel Collection Starter Set with porfolio, booster packs, and a promo card of Elsa",
        "j8f3rdp22x_en.webp",
      ],
      [
        "Foto del prodotto Disney Lorcana SET INTRODUTTIVO DA COLLEZIONE: EDIZIONE RAPUNZEL, che mostra un raccoglitore, bustine di espansione e una carta promozionale.",
        "j8f3rdp22x_it.webp",
      ],
    ]) {
      expect(inferPackshotKind(alt, `${UPLOADS}/2026/10/${file}`)).toBe(
        "collector_box",
      );
    }
  });

  it("cartes rencontre FR : jamais un SKU de quête", () => {
    expect(
      inferPackshotKind(
        "Cartes rencontre du jeu Equipe miel à la rescousse",
        `${UPLOADS}/2026/10/fr_cklkadqyuv_660x440.webp`,
        { setId: "quest3" },
      ),
    ).toBeNull();
  });

  it("IQ2 nommé dans le fichier : quête, pas coffret", () => {
    expect(
      inferPackshotKind(
        "Image of Illumineer’s Quest",
        `${UPLOADS}/2026/08/dlc_iq2_product-shot_en-1.webp`,
        { setId: "set8" },
      ),
    ).toBe("quest");
  });

  it("ne devine pas l'extension d'un nom de fichier WordPress", () => {
    expect(
      inferOfficialSetId("2-player-starter-set", [
        `${UPLOADS}/2026/10/S14-Two-Player_Header_it_1x1.jpg`,
      ]),
    ).toBeNull();
  });
});

describe("parseOfficialSpoilerTitle — alts WordPress", () => {
  it("retire les préfixes / suffixes « carte » des quatre langues", () => {
    const cases: [string, string][] = [
      [
        "Carte Disney Lorcana : Raya - Experte en infiltration",
        "Raya - Experte en infiltration",
      ],
      [
        "carte de Merin - Terminant ses recherches",
        "Merin - Terminant ses recherches",
      ],
      [
        "Karte: Baymax - Gepanzerter Begleiter",
        "Baymax - Gepanzerter Begleiter",
      ],
      [
        "karte von ELisa Maza - Unerschrockene Ermittlerin",
        "ELisa Maza - Unerschrockene Ermittlerin",
      ],
      [
        "Violetta Parr - Superresilient karte",
        "Violetta Parr - Superresilient",
      ],
      [
        "carta di Powerline - La Piu Grande Rock Star del Mondo",
        "Powerline - La Piu Grande Rock Star del Mondo",
      ],
      [
        "Carta Disney Lorcana: Jasmine - Stratega Sicura",
        "Jasmine - Stratega Sicura",
      ],
      [
        "Mittens - Sassy Street Cat card from the Disney Lorcana Trading Card Game",
        "Mittens - Sassy Street Cat",
      ],
      ["Image of Abu - Illusory Pachyderm", "Abu - Illusory Pachyderm"],
      ["card - Pull the Lever!", "Pull the Lever!"],
      [
        "- Ariel - Abenteurlustige Sammlerin",
        "Ariel - Abenteurlustige Sammlerin",
      ],
      [
        "Meilin Lee - Popular Red Panda enchanted card for Disney Lorcana",
        "Meilin Lee - Popular Red Panda enchanted",
      ],
    ];
    for (const [alt, title] of cases) {
      expect(parseOfficialSpoilerTitle(alt)).toBe(title);
    }
    expect(parseOfficialSpoilerTitle("karte aus I2I")).toBeNull();
  });

  it("un fond 1080×1920 n'est pas une face de carte", () => {
    const p = page("hyperia-city", "en");
    expect(
      p.spoilers.some((s) =>
        /cityscapes|Map_1080x1920/i.test(`${s.title} ${s.url}`),
      ),
    ).toBe(false);
  });
});

describe("judgeOfficialSiteHarvest", () => {
  const withShots = (slug: string, n = 1): OfficialProductPage => ({
    slug,
    title: slug,
    logoUrl: null,
    logoAlt: null,
    setId: null,
    packshots: Array.from({ length: n }, (_, i) => ({
      url: `${UPLOADS}/${slug}-${i}.png`,
      alt: "",
      kind: "display" as const,
    })),
    spoilers: [],
    contents: null,
    sourceUrl: officialSiteProductUrl(slug),
    lang: "fr",
  });
  const bare = (slug: string): OfficialProductPage => ({
    ...withShots(slug, 0),
  });

  it("refuse une moisson vide", () => {
    expect(judgeOfficialSiteHarvest([], null).accept).toBe(false);
    expect(
      judgeOfficialSiteHarvest([], [withShots("a"), withShots("b")]).accept,
    ).toBe(false);
  });

  it("refuse des pages sans aucun logo ni packshot", () => {
    expect(judgeOfficialSiteHarvest([bare("a"), bare("b")], null).accept).toBe(
      false,
    );
  });

  it("refuse une moisson partielle face au ledger durable", () => {
    const previous = ["a", "b", "c", "d", "e", "f"].map((s) => withShots(s));
    expect(
      judgeOfficialSiteHarvest([withShots("a"), withShots("b")], previous)
        .accept,
    ).toBe(false);
    expect(
      judgeOfficialSiteHarvest(
        [
          ...previous.map((p): OfficialProductPage => ({
            ...p,
            packshots: [],
          })),
          withShots("z"),
        ],
        previous,
      ).accept,
    ).toBe(false);
  });

  it("accepte une moisson complète, ou la première après un ledger vide", () => {
    const previous = ["a", "b", "c"].map((s) => withShots(s));
    expect(judgeOfficialSiteHarvest(previous, previous).accept).toBe(true);
    expect(judgeOfficialSiteHarvest([withShots("a")], []).accept).toBe(true);
  });
});
