import { describe, expect, it } from "vitest";

import { assertCardRelations } from "@/providers/shared/cardCatalogue/relationsStore";

import { buildYugiohRelations, unattestedYugiohCodes } from "./cardRelations";
import { parseYugipediaCard, parseYugipediaDecks } from "./sources/yugipedia";
import { ygoprodeckCardFacts } from "./ygoprodeck";

const OBSERVED = "2026-12-26T00:00:00.000Z";

const PALADIN = `{{For|x}}
{{CardTable2
| types                 = Spellcaster / Fusion / Effect
| fusion_material       =
* Dark Magician
* Buster Blader
| text                  = "[[Dark Magician]]" + "[[Buster Blader]]"
| en_sets               =
MFC-105; Magician's Force; Ultra Rare
| fr_sets               =
MDM-F105; Force du Magicien; Ultra Rare
| archseries            = Paladin (archetype)
| mentions              =
* Dark Magician
* Polymerization
| database_id           = 5908
<!-- alt_art = 1 -->
}}`;

describe("parseYugipediaCard", () => {
  it("lit codes de toutes langues, Matériels, citations et série", () => {
    expect(parseYugipediaCard("Dark Paladin", PALADIN, OBSERVED)).toEqual({
      title: "Dark Paladin",
      observed: OBSERVED,
      konamiId: 5908,
      frame: "fusion",
      race: "Spellcaster",
      codes: ["MFC-105", "MDM-F105"],
      series: ["Paladin"],
      materials: ["Dark Magician", "Buster Blader"],
      mentions: ["Dark Magician", "Polymerization"],
    });
  });

  it("ne lit pas une page qui n'est pas une carte", () => {
    expect(parseYugipediaCard("X", "texte", OBSERVED)).toBeNull();
  });
});

describe("parseYugipediaDecks", () => {
  it("sépare les listes par titre, et tait une quantité non déclarée", () => {
    const decks = parseYugipediaDecks(
      "Set Card Lists:Duo Deck (TCG-EN)",
      `== Yugi ==
{{Set list|region=EN|rarities=C|qty=1|
SD-EN001; Dark Magician; UR; New; 3
SD-EN002; Kuriboh // description::(x)
}}
== Kaiba ==
{{Set list|region=EN|
SD-EN050; Blue-Eyes White Dragon; UR
}}`,
      OBSERVED,
    );
    expect(decks.map((d) => [d.name, d.cards.map((c) => c.quantity)])).toEqual([
      ["Duo Deck · Yugi", [3, 1]],
      ["Duo Deck · Kaiba", [null]],
    ]);
    expect(decks[0]!.cards[1]).toMatchObject({
      code: "SD-EN002",
      name: "Kuriboh",
    });
  });
});

describe("buildYugiohRelations", () => {
  const facts = (id: number, frameType: string, level = 7) =>
    ygoprodeckCardFacts({
      id,
      name: "",
      frameType,
      attribute: "DARK",
      race: frameType === "spell" ? "Normal" : "Spellcaster",
      level,
      archetype: "Dark Magician",
      ygoprodeck_url: `https://ygoprodeck.com/card/${id}`,
    });
  const page = (title: string, extra = {}) => ({
    title,
    observed: OBSERVED,
    ...extra,
  });
  const relations = buildYugiohRelations({
    ledger: {
      source: "x",
      observed: "2026-12-26",
      format: "tcg",
      enCount: 3,
      frCount: 1,
      enNames: { 1: "Dark Magician", 2: "Dark Paladin", 3: "Polymerization" },
      frNames: { 1: "Magicien Sombre" },
      images: {},
      cards: {
        1: facts(1, "normal"),
        2: facts(2, "fusion", 8),
        3: facts(3, "spell"),
      },
      prints: [
        {
          passcode: 1,
          setCode: "lob",
          number: "en005",
          printed: "",
          rarity: null,
        },
        {
          passcode: 3,
          setCode: "lob",
          number: "en059",
          printed: "",
          rarity: null,
        },
      ],
    },
    wiki: {
      cards: {
        1: page("Dark Magician", { codes: ["LDD-F005"] }),
        2: page("Dark Paladin", {
          codes: ["MDM-F105"],
          series: ["Paladin"],
          materials: ["Dark Magician"],
          mentions: ["Dark Magician", "Polymerization"],
        }),
        3: page("Polymerization"),
      },
      decks: [],
    },
    catalogue: [
      {
        printKey: "yugioh:lob-en005",
        setCode: "lob",
        number: "en005",
        fullName: "Dark Magician",
      },
      {
        printKey: "yugioh:lob-en059",
        setCode: "lob",
        number: "en059",
        fullName: "Polymerization",
      },
      {
        printKey: "yugioh:ldd-f005",
        setCode: "ldd",
        number: "f005",
        fullName: "Magicien Sombre",
      },
      {
        printKey: "yugioh:zzz-f001",
        setCode: "zzz",
        number: "f001",
        fullName: "Magicien sombre",
      },
      {
        printKey: "yugioh:mdm-f105",
        setCode: "mdm",
        number: "f105",
        fullName: "Paladin",
      },
      {
        printKey: "yugioh:zzz-f002",
        setCode: "zzz",
        number: "f002",
        fullName: "Inconnue",
      },
    ],
  });

  it("rend un index valide", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
  });

  it("joint par le code imprimé, et dit déduit ce que le nom seul relie", () => {
    expect(
      relations.groups
        .filter((g) => g.kind === "card" && g.key === "1")
        .map((g) => [g.proof.provider, g.proof.basis, g.prints]),
    ).toEqual([
      ["ygoprodeck", "source", ["yugioh:lob-en005"]],
      ["yugipedia", "source", ["yugioh:ldd-f005"]],
      ["ygoprodeck", "deduced", ["yugioh:zzz-f001"]],
    ]);
  });

  it("ne répète pas en citation un Matériel déjà relié", () => {
    expect(relations.links!.map((l) => [l.kind, l.from.key, l.to.key])).toEqual(
      [
        ["material", "2", "1"],
        ["cites", "2", "3"],
      ],
    );
  });

  it("préfère les séries de Yugipedia à l'unique archétype de YGOPRODeck", () => {
    const series = relations.groups.filter((g) => g.kind === "archetype");
    expect(series.map((g) => [g.key, g.proof.provider])).toEqual(
      expect.arrayContaining([
        ["paladin", "yugipedia"],
        ["dark-magician", "ygoprodeck"],
      ]),
    );
    expect(series.find((g) => g.key === "dark-magician")!.prints).not.toContain(
      "yugioh:mdm-f105",
    );
  });
});

describe("tirages retrouvés par leur code imprimé", () => {
  const row = (setCode: string, number: string, fullName = "") => ({
    printKey: `yugioh:${setCode}-${number}`,
    setCode,
    number,
    fullName,
  });
  const skill = parseYugipediaCard(
    "Ancient Fusion",
    `{{CardTable2
| fr_name             = Fusion Ancienne
| character           = Yubel (character)
| types               = Dr. Crowler / Skill
| en_sets             =
SGX1-ENS04; Speed Duel GX; Common
| fr_sets             =
SGX1-FRS04; Speed Duel GX; Commune
}}`,
    OBSERVED,
  )!;
  const token = parseYugipediaCard(
    "Slime Token",
    `{{CardTable2
| card_type       = Token
| attribute       = WATER
| types           = Aqua / Normal
| level           = 1
| password        =
}}`,
    OBSERVED,
  )!;
  const input = {
    ledger: {
      source: "x",
      observed: "2026-12-26",
      format: "tcg",
      enCount: 1,
      frCount: 0,
      enNames: { 300101001: "Ancient Fusion" },
      frNames: {},
      images: {},
      cards: {
        300101001: ygoprodeckCardFacts({
          id: 300101001,
          name: "",
          frameType: "skill",
        }),
      },
      prints: [
        {
          passcode: 300101001,
          setCode: "sgx1",
          number: "ens04",
          printed: "",
          rarity: null,
        },
      ],
    },
    wiki: {
      cards: { "Ancient Fusion": skill, "Slime Token": token },
      decks: [],
      codes: {
        "SGX1-FRS04": { card: "Ancient Fusion", observed: OBSERVED },
        "OP19-FR029": { card: "Slime Token", observed: OBSERVED },
        "DR1-FR36": { card: null, observed: OBSERVED },
      },
    },
    catalogue: [
      row("sgx1", "ens04", "Ancient Fusion"),
      row("sgx1", "frs04"),
      row("op19", "fr029"),
      row("dr1", "fr36", "Magies Archdémon"),
    ],
  };
  const relations = buildYugiohRelations(input);
  const prints = (kind: string, key: string) =>
    relations.groups
      .filter((g) => g.kind === kind && g.key === key)
      .flatMap((g) => g.prints);

  it("réunit une Compétence par ses codes, malgré le numéro de YGOPRODeck", () => {
    expect(() => assertCardRelations(relations)).not.toThrow();
    expect(prints("card", "300101001")).toEqual([
      "yugioh:sgx1-ens04",
      "yugioh:sgx1-frs04",
    ]);
    expect(prints("character", "yubel")).toHaveLength(2);
  });

  it("prend sur le wiki les faits d'une carte absente de YGOPRODeck", () => {
    expect(prints("card", "Slime Token")).toEqual(["yugioh:op19-fr029"]);
    expect(
      ["frame", "attribute", "level"].map(
        (kind) =>
          relations.groups.find(
            (g) => g.kind === kind && g.prints.includes("yugioh:op19-fr029"),
          )?.key,
      ),
    ).toEqual(["token", "water", "1"]);
  });

  it("ne prend pas une carte conseil pour la carte dont elle porte le nom", () => {
    const tip = { ...row("dr1", "fr36", "Ancient Fusion") };
    const linked = (wiki: typeof input.wiki | null) =>
      buildYugiohRelations({ ...input, wiki, catalogue: [tip] }).groups.length;
    expect(linked(null)).toBeGreaterThan(0);
    expect(linked(input.wiki)).toBe(0);
  });

  it("laisse à une carte sa propre page, même si une autre partage un code", () => {
    const { cards } = input.wiki;
    const wiki = {
      ...input.wiki,
      cards: { 300101001: { ...skill, title: "La vraie" }, ...cards },
    };
    expect(
      buildYugiohRelations({ ...input, wiki })
        .groups.filter((g) => g.kind === "character")
        .map((g) => g.proof.url),
    ).toEqual(["https://yugipedia.com/wiki/La_vraie"]);
  });

  it("ne relie pas un tirage sans nom à une carte nommée « ??? »", () => {
    const enNames = { 300101001: "???" };
    const { groups } = buildYugiohRelations({
      ledger: { ...input.ledger, enNames },
      wiki: null,
      catalogue: [row("dl1", "c002")],
    });
    expect(groups).toEqual([]);
  });

  it("laisse sans carte une carte conseil, et ne redemande que les inconnus", () => {
    expect(relations.groups.flatMap((g) => g.prints)).not.toContain(
      "yugioh:dr1-fr36",
    );
    expect(unattestedYugiohCodes({ ...input, wiki: null })).toEqual([
      "SGX1-FRS04",
      "OP19-FR029",
      "DR1-FR36",
    ]);
  });
});
