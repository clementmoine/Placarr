import { describe, expect, it } from "vitest";

import {
  crosswalkCardForPrint,
  crosswalkCardForSourceKey,
  crosswalkLinksForSet,
  crosswalkNumberKey,
  crosswalkTitleKey,
  crosswalkTitlesAgree,
  learnSetCrosswalk,
  reconcileCuratedCodes,
  type CrosswalkCatalogueSet,
  type CrosswalkHint,
  type CrosswalkSourceSet,
} from "./learnSetCrosswalk";

const OBSERVED = "2026-11-28T12:00:00.000Z";

function catalogueSet(
  setId: string,
  cards: readonly [string, string][],
): CrosswalkCatalogueSet {
  return {
    setId,
    cards: cards.map(([localId, title]) => ({ localId, title })),
  };
}

function sourceSet(
  code: string,
  cards: readonly [string, string][],
  opts: { keys?: readonly string[] } = {},
): CrosswalkSourceSet {
  return {
    code,
    url: `https://source.test/series/${code}`,
    cards: cards.map(([number, title], i) => ({
      number,
      title,
      key: opts.keys?.[i] ?? String(i + 1),
      url: `https://source.test/card/${code}/${i + 1}`,
    })),
  };
}

function learn(
  sourceSets: readonly CrosswalkSourceSet[],
  catalogueSets: readonly CrosswalkCatalogueSet[],
  hints?: readonly CrosswalkHint[],
) {
  return learnSetCrosswalk({
    sourceId: "testsource",
    lang: "fr",
    observedAt: OBSERVED,
    sourceSets,
    catalogueSets,
    hints,
  });
}

describe("crosswalk keys", () => {
  it("compare les numéros sans zéros de tête ni total imprimé", () => {
    expect(crosswalkNumberKey("001/128")).toBe("1");
    expect(crosswalkNumberKey("SM01")).toBe("SM1");
    expect(crosswalkNumberKey("H1/H32")).toBe("H1");
    expect(crosswalkNumberKey("50a")).toBe("50A");
    // Le préfixe reste : H1 (holo Aquapolis) n'est pas la carte 1.
    expect(crosswalkNumberKey("H1")).not.toBe(crosswalkNumberKey("1"));
  });

  it("accepte un titre prolongé par mots entiers, jamais une sous-chaîne", () => {
    expect(crosswalkTitlesAgree("Arcanin", "Arcanin Niv. 53")).toBe(true);
    expect(crosswalkTitlesAgree("Darkrai Niv.X", "Darkrai")).toBe(true);
    expect(
      crosswalkTitlesAgree("Énergie Plante de Base", "Énergie Plante"),
    ).toBe(true);
    expect(crosswalkTitlesAgree("Mew", "Mewtwo")).toBe(false);
    expect(crosswalkTitlesAgree("Libégon", "Flygon")).toBe(false);
    expect(crosswalkTitlesAgree("", "Pikachu")).toBe(false);
  });

  it("compare les titres sans casse, accents, ponctuation ni parenthèses", () => {
    expect(crosswalkTitleKey("Mimiqui ex")).toBe(
      crosswalkTitleKey("Mimiqui-ex"),
    );
    expect(crosswalkTitleKey("Forêt de Noigrumes")).toBe(
      crosswalkTitleKey("Forêt de noigrumes"),
    );
    expect(crosswalkTitleKey("Noeunoeuf (Noeufnoeuf)")).toBe(
      crosswalkTitleKey("Noeunoeuf"),
    );
  });
});

describe("learnSetCrosswalk", () => {
  const base = catalogueSet("base1", [
    ["1", "Alakazam"],
    ["2", "Tortank"],
    ["3", "Leveinard"],
    ["4", "Dracaufeu"],
  ]);

  it("rattache un set source par le contenu attesté, avec sa provenance", () => {
    const cw = learn(
      [
        sourceSet("XX9", [
          ["1/102", "Alakazam"],
          ["2/102", "Tortank"],
          ["3/102", "Leveinard"],
          ["4/102", "Dracaufeu"],
        ]),
      ],
      [base],
    );
    expect(cw.sourceId).toBe("testsource");
    expect(cw.observedAt).toBe(OBSERVED);
    expect(crosswalkLinksForSet(cw, "base1")).toEqual([
      {
        setId: "base1",
        code: "XX9",
        agreed: 4,
        sourceCards: 4,
        catalogueCards: 4,
        score: 1,
        basis: "content",
        url: "https://source.test/series/XX9",
      },
    ]);
    expect(crosswalkCardForPrint(cw, "base1", "3")).toEqual({
      setId: "base1",
      localId: "3",
      code: "XX9",
      key: "3",
      url: "https://source.test/card/XX9/3",
    });
  });

  it("ne rattache pas sur l'abréviation ni sur un recouvrement trop maigre", () => {
    const cw = learn(
      [
        // Même code que l'id catalogue, mais d'autres cartes.
        sourceSet("base1", [
          ["1", "Pikachu"],
          ["2", "Raichu"],
          ["3", "Leveinard"],
          ["4", "Miaouss"],
          ["5", "Persian"],
          ["6", "Ronflex"],
        ]),
      ],
      [base],
    );
    expect(crosswalkLinksForSet(cw, "base1")).toEqual([]);
    expect(crosswalkCardForPrint(cw, "base1", "3")).toBeNull();
  });

  it("ne pose pas de face quand le titre diverge au même numéro", () => {
    const cw = learn(
      [
        sourceSet("XX9", [
          ["1", "Alakazam"],
          ["2", "Tortank"],
          ["3", "Leveinard"],
          ["4", "Florizarre"],
        ]),
      ],
      [base],
    );
    expect(crosswalkLinksForSet(cw, "base1")).toHaveLength(1);
    expect(crosswalkCardForPrint(cw, "base1", "4")).toBeNull();
  });

  it("garde la clé propre à la source quand sa numérotation diverge (AQ 144/147 = fichier 148)", () => {
    // PokéCardex range 50a/50b, 74a/74b, 95a/95b, 103a/103b à la suite : le
    // fichier scan suit le rang dans la liste, pas le numéro imprimé.
    const printed: [string, string][] = [];
    const catalogue: [string, string][] = [];
    const keys: string[] = [];
    const variants = new Set(["50", "74", "95", "103"]);
    for (let n = 1; n <= 147; n++) {
      const suffixes = variants.has(String(n)) ? ["a", "b"] : [""];
      for (const suffix of suffixes) {
        const title = n === 144 ? "Énergie Multicolore" : `Carte ${n}${suffix}`;
        printed.push([`${n}${suffix}/147`, title]);
        catalogue.push([`${n}${suffix}`, title]);
        keys.push(String(keys.length + 1));
      }
    }
    const cw = learn(
      [sourceSet("AQ", printed, { keys })],
      [catalogueSet("ecard2", catalogue)],
    );
    expect(crosswalkCardForPrint(cw, "ecard2", "144")?.key).toBe("148");
    expect(crosswalkCardForPrint(cw, "ecard2", "50b")?.key).toBe("51");
    expect(crosswalkCardForPrint(cw, "ecard2", "1")?.key).toBe("1");
  });

  it("une abréviation partagée (pkmcards `sv`) ne mélange pas deux sets", () => {
    const pl3 = catalogueSet("pl3", [
      ["1", "Absol"],
      ["2", "Blindalys"],
      ["3", "Charmina"],
      ["4", "Démolosse"],
    ]);
    const svp = catalogueSet("svp", [
      ["001", "Poussacha"],
      ["002", "Chochodile"],
      ["003", "Coiffeton"],
      ["004", "Mimiqui-ex"],
    ]);
    // Un seul code `sv` côté source : les cartes des deux sets mêlées.
    const merged = sourceSet(
      "sv",
      [
        ["001", "Poussacha"],
        ["002", "Chochodile"],
        ["003", "Coiffeton"],
        ["004", "Mimiqui EX"],
        ["001", "Absol"],
        ["002", "Blindalys"],
        ["003", "Charmina"],
        ["004", "Démolosse"],
      ],
      {
        keys: [
          "sv-fr-001-ecarlate-et-violet-promos-poussacha",
          "sv-fr-002-ecarlate-et-violet-promos-chochodile",
          "sv-fr-003-ecarlate-et-violet-promos-coiffeton",
          "sv-fr-004-ecarlate-et-violet-promos-mimiqui-ex",
          "sv-fr-001-platine-vainqueurs-supremes-absol",
          "sv-fr-002-platine-vainqueurs-supremes-blindalys",
          "sv-fr-003-platine-vainqueurs-supremes-charmina",
          "sv-fr-004-platine-vainqueurs-supremes-demolosse",
        ],
      },
    );
    const cw = learn([merged], [pl3, svp]);
    expect(crosswalkCardForPrint(cw, "svp", "001")?.key).toBe(
      "sv-fr-001-ecarlate-et-violet-promos-poussacha",
    );
    expect(crosswalkCardForPrint(cw, "pl3", "1")?.key).toBe(
      "sv-fr-001-platine-vainqueurs-supremes-absol",
    );
    expect(
      crosswalkCardForSourceKey(
        cw,
        "sv",
        "sv-fr-004-ecarlate-et-violet-promos-mimiqui-ex",
      ),
    ).toMatchObject({ setId: "svp", localId: "004" });
    expect(
      crosswalkCardForSourceKey(
        cw,
        "sv",
        "sv-fr-004-platine-vainqueurs-supremes-demolosse",
      ),
    ).toMatchObject({ setId: "pl3", localId: "4" });
  });

  it("laisse vide une carte qui concorde avec deux sets rattachés", () => {
    const a = catalogueSet("a", [
      ["1", "Pikachu"],
      ["2", "Raichu"],
      ["3", "Évoli"],
    ]);
    const b = catalogueSet("b", [
      ["1", "Pikachu"],
      ["2", "Raichu"],
      ["3", "Évoli"],
    ]);
    const cw = learn(
      [
        sourceSet("S", [
          ["1", "Pikachu"],
          ["2", "Raichu"],
          ["3", "Évoli"],
        ]),
      ],
      [a, b],
    );
    expect(crosswalkCardForPrint(cw, "a", "1")).toBeNull();
    expect(crosswalkCardForPrint(cw, "b", "1")).toBeNull();
  });

  it("laisse vide une carte catalogue réclamée par deux cartes source", () => {
    const cw = learn(
      [
        sourceSet("S", [
          ["1", "Alakazam"],
          ["1", "Alakazam"],
          ["2", "Tortank"],
          ["3", "Leveinard"],
          ["4", "Dracaufeu"],
        ]),
      ],
      [base],
    );
    expect(crosswalkCardForPrint(cw, "base1", "1")).toBeNull();
    expect(crosswalkCardForPrint(cw, "base1", "2")?.key).toBe("3");
  });
});

describe("conventions de nommage dans un set rattaché", () => {
  const catalogue = catalogueSet("sv08", [
    ["035", "Givrali"],
    ["036", "Malvalame-ex"],
    ["037", "Mentali"],
    ["038", "Noctali"],
    ["039", "Nymphali"],
  ]);

  it("même numéro + même premier mot suffit une fois le set prouvé", () => {
    const cw = learn(
      [
        sourceSet("ssp", [
          ["035", "Givrali"],
          ["036", "Malvalame Téracristal EX"],
          ["037", "Mentali"],
          ["038", "Noctali"],
          ["039", "Pyroli"],
        ]),
      ],
      [catalogue],
    );
    expect(crosswalkCardForPrint(cw, "sv08", "036")?.key).toBe("2");
    // Premier mot différent : on ne pose rien.
    expect(crosswalkCardForPrint(cw, "sv08", "039")).toBeNull();
  });

  it("le premier mot seul ne rattache jamais un set", () => {
    const cw = learn(
      [
        sourceSet("ssp", [
          ["035", "Givrali Téracristal EX"],
          ["036", "Malvalame Téracristal EX"],
          ["037", "Mentali Téracristal EX"],
          ["038", "Noctali Téracristal EX"],
        ]),
      ],
      [
        catalogueSet("sv08", [
          ["035", "Givrali-ex"],
          ["036", "Malvalame-ex"],
          ["037", "Mentali-ex"],
          ["038", "Noctali-ex"],
        ]),
      ],
    );
    expect(crosswalkLinksForSet(cw, "sv08")).toEqual([]);
  });
});

describe("sets source concurrents (réimpressions, packs récompense)", () => {
  it("le set source fait surtout de ce set l'emporte sur un pack de réimpressions", () => {
    const energies = catalogueSet("mee", [
      ["001", "Énergie Plante"],
      ["002", "Énergie Feu"],
      ["003", "Énergie Eau"],
      ["004", "Énergie Électrique"],
    ]);
    const kit = catalogueSet("kit", [
      ["1", "Pikachu"],
      ["2", "Raichu"],
      ["3", "Évoli"],
    ]);
    const own = sourceSet("MEE", [
      ["001", "Énergie Plante"],
      ["002", "Énergie Feu"],
      ["003", "Énergie Eau"],
      ["004", "Énergie Électrique"],
    ]);
    // Pack récompense : réimprime ces cartes au milieu de dizaines d'autres.
    const filler: [string, string][] = Array.from({ length: 40 }, (_, i) => [
      `${100 + i}`,
      `Autre ${i}`,
    ]);
    const reward = sourceSet(
      "PRZP",
      [
        ["001", "Énergie Plante"],
        ["002", "Énergie Feu"],
        ["003", "Énergie Eau"],
        ["004", "Énergie Électrique"],
        ["1", "Pikachu"],
        ["2", "Raichu"],
        ["3", "Évoli"],
        ...filler,
      ],
      { keys: Array.from({ length: 47 }, (_, i) => `z${i + 1}`) },
    );
    const cw = learn([reward, own], [energies, kit]);
    expect(crosswalkLinksForSet(cw, "mee").map((l) => l.code)).toEqual(["MEE"]);
    expect(crosswalkCardForPrint(cw, "mee", "001")?.code).toBe("MEE");
    // Personne d'autre ne réclame `kit` : le lien reste.
    expect(crosswalkLinksForSet(cw, "kit").map((l) => l.code)).toEqual([
      "PRZP",
    ]);
  });
});

describe("variantes d'une même carte chez la source", () => {
  it("le titre exact l'emporte sur la variante entre parenthèses", () => {
    const cw = learn(
      [
        sourceSet(
          "pal",
          [
            ["001", "Granivol"],
            ["001", "Granivol (Reverse Holo)"],
            ["002", "Floravol (Reverse Holo)"],
            ["002", "Floravol"],
            ["003", "Cotovol"],
          ],
          { keys: ["g", "g-rev", "f-rev", "f", "c"] },
        ),
      ],
      [
        catalogueSet("sv02", [
          ["001", "Granivol"],
          ["002", "Floravol"],
          ["003", "Cotovol"],
        ]),
      ],
    );
    expect(crosswalkCardForPrint(cw, "sv02", "001")?.key).toBe("g");
    expect(crosswalkCardForPrint(cw, "sv02", "002")?.key).toBe("f");
    expect(crosswalkCardForPrint(cw, "sv02", "003")?.key).toBe("c");
  });
});

describe("indices (alias curé, abréviation)", () => {
  const energies = (setId: string) =>
    catalogueSet(setId, [
      ["001", "Énergie Plante"],
      ["002", "Énergie Feu"],
      ["003", "Énergie Eau"],
      ["004", "Énergie Électrique"],
    ]);
  const meeSource = sourceSet("MEE", [
    ["001", "Énergie Plante de Base"],
    ["002", "Énergie Feu de Base"],
    ["003", "Énergie Eau de Base"],
    ["004", "Énergie Électrique de Base"],
  ]);

  it("sans indice, deux sets identiques restent vides", () => {
    const cw = learn([meeSource], [energies("sve"), energies("mee")]);
    expect(crosswalkCardForPrint(cw, "mee", "001")).toBeNull();
    expect(crosswalkCardForPrint(cw, "sve", "001")).toBeNull();
  });

  it("l'indice départage deux sets attestés à égalité", () => {
    const cw = learn(
      [meeSource],
      [energies("sve"), energies("mee")],
      [{ setId: "mee", code: "mee" }],
    );
    expect(crosswalkCardForPrint(cw, "mee", "001")?.code).toBe("MEE");
    expect(crosswalkCardForPrint(cw, "sve", "001")).toBeNull();
  });

  it("l'indice repêche un set sous le seuil, carte par carte", () => {
    const catalogue = catalogueSet("dc1", [
      ["1", "Kyogre de la Team Aqua"],
      ["2", "Groudon de la Team Magma"],
      ["3", "Carchacrok"],
      ["4", "Pikachu"],
      ["5", "Raichu"],
      ["6", "Évoli"],
    ]);
    const source = sourceSet("DCR", [
      ["1", "Kyogre de la Team Aqua"],
      ["2", "Groudon de la Team Magma"],
      ["3", "Garchomp"],
      ["4", "Pichu"],
      ["5", "Magnéton"],
      ["6", "Évolie"],
    ]);
    expect(crosswalkLinksForSet(learn([source], [catalogue]), "dc1")).toEqual(
      [],
    );
    const cw = learn([source], [catalogue], [{ setId: "dc1", code: "DCR" }]);
    expect(crosswalkLinksForSet(cw, "dc1")[0]).toMatchObject({
      code: "DCR",
      agreed: 2,
      basis: "hint",
    });
    expect(crosswalkCardForPrint(cw, "dc1", "1")?.key).toBe("1");
    expect(crosswalkCardForPrint(cw, "dc1", "3")).toBeNull();
  });

  it("un indice sans aucune carte concordante ne rattache rien (basep ≠ WBP)", () => {
    const basep = catalogueSet("basep", [
      ["1", "Pikachu"],
      ["2", "Élektek"],
      ["3", "Deuxmiaou"],
      ["4", "Pikachu"],
    ]);
    const wbp = sourceSet("WBP", [
      ["1", "Élektek"],
      ["2", "Tygnon"],
      ["3", "Professeur Orme"],
      ["4", "Cizayox de Rocket"],
    ]);
    const prwc = sourceSet("PRWC", [
      ["1", "Pikachu"],
      ["2", "Élektek"],
      ["3", "Deuxmiaou"],
      ["4", "Pikachu"],
    ]);
    const cw = learn([wbp, prwc], [basep], [{ setId: "basep", code: "WBP" }]);
    expect(crosswalkLinksForSet(cw, "basep").map((l) => l.code)).toEqual([
      "PRWC",
    ]);
    expect(crosswalkCardForPrint(cw, "basep", "2")?.code).toBe("PRWC");
  });

  it("un indice vise aussi les autres noms d'un set source", () => {
    const pl3 = catalogueSet("pl3", [
      ["1", "Absol"],
      ["2", "Blindalys"],
    ]);
    const source: CrosswalkSourceSet = {
      ...sourceSet("sv|platine-vainqueurs-supremes", [
        ["001", "Absol"],
        ["002", "Blindalys"],
      ]),
      aliases: ["sv"],
    };
    const cw = learn([source], [pl3], [{ setId: "pl3", code: "SV" }]);
    expect(crosswalkCardForPrint(cw, "pl3", "2")?.code).toBe(
      "sv|platine-vainqueurs-supremes",
    );
  });
});

describe("reconcileCuratedCodes", () => {
  it("sépare alias confirmés, contredits et non attestés", () => {
    const cw = learn(
      [
        sourceSet("XX9", [
          ["1", "Alakazam"],
          ["2", "Tortank"],
          ["3", "Leveinard"],
        ]),
        sourceSet("YY", [
          ["1", "Pikachu"],
          ["2", "Raichu"],
          ["3", "Évoli"],
        ]),
      ],
      [
        catalogueSet("base1", [
          ["1", "Alakazam"],
          ["2", "Tortank"],
          ["3", "Leveinard"],
        ]),
        catalogueSet("jungle", [
          ["1", "Pikachu"],
          ["2", "Raichu"],
          ["3", "Évoli"],
        ]),
      ],
    );
    const report = reconcileCuratedCodes(cw, {
      base1: "xx9",
      jungle: "ZZ",
      kit: "TK1-LA",
    });
    expect(report.confirmed).toEqual([{ setId: "base1", code: "XX9" }]);
    expect(report.contradicted).toEqual([
      { setId: "jungle", curated: "ZZ", learned: ["YY"] },
    ]);
    expect(report.unattested).toEqual([{ setId: "kit", curated: "TK1-LA" }]);
  });
});

describe("sets renumérotés par le catalogue", () => {
  const MAIN: [string, string][] = Array.from({ length: 12 }, (_, i) => [
    String(i + 1),
    `Principal${i + 1}`,
  ]);
  const CLASSIC = [
    "Tortank",
    "Dracaufeu",
    "Florizarre",
    "Mélo",
    "Kaorine",
    "Donphan",
    "Reshiram",
    "Zekrom",
    "Pikachu",
    "Pikachu et Zekrom GX",
  ];
  /** Numéro d'origine de la carte chez la source, dans un autre ordre. */
  const reprints: [string, string][] = CLASSIC.map(
    (title, i): [string, string] => [`${40 + i}/102`, title],
  ).reverse();
  const classic = catalogueSet(
    "classic",
    CLASSIC.map((title, i) => [`CC${i + 1}`, title]),
  );

  it("rattache le reste d'une série dont le début est un autre set", () => {
    const cw = learn(
      [sourceSet("CEL", [...MAIN, ...reprints])],
      [catalogueSet("main", MAIN), classic],
    );
    expect(crosswalkLinksForSet(cw, "classic")).toMatchObject([
      { code: "CEL", basis: "titles", agreed: 10, score: 1 },
    ]);
    // Dixième titre du catalogue, première carte du reste (rang 13).
    expect(crosswalkCardForPrint(cw, "classic", "CC10")?.key).toBe("13");
    expect(crosswalkCardForPrint(cw, "classic", "CC9")?.key).toBe("14");
    expect(crosswalkCardForPrint(cw, "main", "1")?.key).toBe("1");
  });

  it("tolère quelques cartes de la série absentes du catalogue", () => {
    const cw = learn(
      [sourceSet("30C", [...MAIN, ...reprints, ["R/RGB", "Mew"]])],
      [catalogueSet("main", MAIN), classic],
    );
    expect(crosswalkCardForPrint(cw, "classic", "CC1")?.key).toBe("22");
    expect(cw.cards.some((card) => card.key === "23")).toBe(false);
  });

  it("laisse vides deux cartes au même titre, garde les autres", () => {
    const titles = [...CLASSIC, ...MAIN.map(([, title]) => title)];
    const twins = [...titles, "Darkrai LÉGENDE", "Darkrai LÉGENDE"];
    const cw = learn(
      [
        sourceSet(
          "X",
          twins.map((t, i) => [String(200 + i), t]),
        ),
      ],
      [
        catalogueSet(
          "twins",
          twins.map((t, i) => [String(i + 1), t]),
        ),
      ],
    );
    expect(crosswalkCardForPrint(cw, "twins", "1")?.key).toBe("1");
    expect(crosswalkCardForPrint(cw, "twins", "23")).toBeNull();
    expect(crosswalkCardForPrint(cw, "twins", "24")).toBeNull();
  });

  it("refuse une taille différente, des titres trop différents ou deux séries rivales", () => {
    const links = (sources: CrosswalkSourceSet[]) =>
      crosswalkLinksForSet(learn(sources, [classic]), "classic");
    expect(links([sourceSet("A", [...reprints, ...MAIN])])).toEqual([]);
    expect(
      links([
        sourceSet("A", [
          ...reprints.slice(3),
          ["1/9", "Autre"],
          ["2/9", "Encore"],
          ["3/9", "Inconnu"],
        ]),
      ]),
    ).toEqual([]);
    expect(links([sourceSet("A", reprints), sourceSet("B", reprints)])).toEqual(
      [],
    );
  });
});
