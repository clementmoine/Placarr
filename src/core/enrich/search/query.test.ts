import { describe, expect, it } from "vitest";

import {
  cleanSearchQuery,
  registerSearchSourceNames,
  uniqueSearchQueries,
} from "@/core/enrich/search/query";

describe("cleanSearchQuery", () => {
  it("keeps New in franchise titles like New Super Mario Bros.", () => {
    expect(cleanSearchQuery("New Super Mario Bros. Wii")).toBe(
      "New Super Mario Bros.",
    );
  });

  it("still strips trailing condition markers", () => {
    expect(cleanSearchQuery("Mario Kart Wii neuf")).toBe("Mario Kart");
    expect(cleanSearchQuery("Zelda Breath of the Wild NEW")).toBe(
      "Zelda Breath of the Wild",
    );
  });

  it("keeps French prepositions in titles", () => {
    expect(cleanSearchQuery("Club Football 2005 Olympique de Marseille")).toBe(
      "Club Football 2005 Olympique de Marseille",
    );
  });

  it("strips legal mark symbols from provider search queries", () => {
    expect(cleanSearchQuery("You Suck at Parking® - Complete Edition")).toBe(
      "You Suck at Parking - Complete Edition",
    );
    expect(cleanSearchQuery("Parking™ Deluxe©")).toBe("Parking Deluxe");
  });

  it("strips trailing French video-game suffix without leaving a dangling article", () => {
    expect(cleanSearchQuery("LEGO La Grande Aventure Le Jeu Vidéo")).toBe(
      "LEGO La Grande Aventure",
    );
    expect(cleanSearchQuery("SOS Fantômes, le jeu vidéo")).toBe("SOS Fantômes");
  });

  it("keeps bracketed magazine issue markers used by book marketplaces", () => {
    expect(cleanSearchQuery("SUPER PICSOU GEANT [No 120] Walt Disney.")).toBe(
      "SUPER PICSOU GEANT No 120 Walt Disney.",
    );
    expect(cleanSearchQuery("Halo [Complete Edition]")).toBe("Halo");
  });
});

describe("cleanSearchQuery — vocabulaire déclaré, pas de liste locale", () => {
  it("retire les plateformes du registre, y compris hors de l'ancienne liste", () => {
    expect(cleanSearchQuery("Gran Turismo 4 PlayStation 2")).toBe(
      "Gran Turismo 4",
    );
    expect(cleanSearchQuery("Mario Kart 8 Deluxe Nintendo Switch")).toBe(
      "Mario Kart 8 Deluxe",
    );
    expect(cleanSearchQuery("Sonic Adventure Dreamcast")).toBe(
      "Sonic Adventure",
    );
  });

  it("ne prend pas un alias de plateforme qui est aussi un mot de titre", () => {
    expect(cleanSearchQuery("La Dolce Vita")).toBe("La Dolce Vita");
  });

  it("retire les supports physiques déclarés dans listingTerms", () => {
    expect(cleanSearchQuery("Le Roi Lion DVD")).toBe("Le Roi Lion");
    expect(cleanSearchQuery("Alien Blu-ray")).toBe("Alien");
  });

  it("épluche la traîne région / langue / état de listingTerms", () => {
    expect(cleanSearchQuery("Halo 3 PAL FR Xbox 360 neuf")).toBe("Halo 3");
    expect(cleanSearchQuery("Le Voyage de Chihiro VOSTFR")).toBe(
      "Le Voyage de Chihiro",
    );
    expect(cleanSearchQuery("Mario Kart jeu Wii")).toBe("Mario Kart");
  });

  it("garde les mots de titre qui ne sont du bruit qu'en traîne de fiche", () => {
    expect(cleanSearchQuery("It Takes Two")).toBe("It Takes Two");
    expect(cleanSearchQuery("The Game")).toBe("The Game");
    expect(cleanSearchQuery("Made in Japan")).toBe("Made in Japan");
  });

  it("retire un éditeur de listingTerms en tête ou en queue", () => {
    expect(cleanSearchQuery("Nintendo - Mario Kart 8")).toBe("Mario Kart 8");
    expect(cleanSearchQuery("Zelda Ocarina of Time Nintendo")).toBe(
      "Zelda Ocarina of Time",
    );
  });

  it("un nom de source enregistré après coup s'applique à un titre déjà vu", () => {
    const title = "Wave Race 64 - Placarr Late Shop";
    expect(cleanSearchQuery(title)).toBe(title);
    registerSearchSourceNames(["Placarr Late Shop"]);
    expect(cleanSearchQuery(title)).toBe("Wave Race 64");
  });

  it("coupe la traîne qui nomme une source enregistrée", () => {
    registerSearchSourceNames(["Placarr Test Shop", "testshop"]);
    expect(cleanSearchQuery("Super Mario 64 - Placarr Test Shop")).toBe(
      "Super Mario 64",
    );
    expect(cleanSearchQuery("Super Mario 64 | achat sur TestShop.fr")).toBe(
      "Super Mario 64",
    );
    expect(cleanSearchQuery("Testshop Racing")).toBe("Testshop Racing");
  });

  it("reçoit les noms de sources du registre dès que le catalogue est chargé", async () => {
    const { PROVIDERS } = await import("@/core/catalog/catalog");
    const source = PROVIDERS.find((info) => info.sourceAliases?.length);
    expect(source).toBeDefined();
    expect(cleanSearchQuery(`Super Mario 64 - ${source!.label}`)).toBe(
      "Super Mario 64",
    );
  }, 60_000);

  it("garde le modèle d'une console qui n'est qu'une plateforme", () => {
    expect(cleanSearchQuery("Nintendo 64")).toBe("64");
    expect(cleanSearchQuery("Nintendo 64 System")).toBe("64 System");
    expect(cleanSearchQuery("PlayStation 2 Slim Rose")).toBe("Slim Rose");
    expect(cleanSearchQuery("PS2 - Gran Turismo 4")).toBe("Gran Turismo 4");
  });
});

describe("uniqueSearchQueries", () => {
  it("garde l'ordre, regroupe les espaces, ignore casse, vides et doublons", () => {
    expect(
      uniqueSearchQueries(["  Zelda  DS ", "zelda ds", "", "Mario", "Zelda"]),
    ).toEqual(["Zelda DS", "Mario", "Zelda"]);
    expect(uniqueSearchQueries("Zelda")).toEqual(["Zelda"]);
  });

  it("ignore le deux-points d'un sous-titre", () => {
    expect(
      uniqueSearchQueries([
        "Call of Duty: Le Jour De Gloire",
        "Call of Duty : Le Jour De Gloire",
        "Call of Duty Le Jour De Gloire",
      ]),
    ).toEqual(["Call of Duty: Le Jour De Gloire"]);
  });

  it("garde distincts accents et apostrophes, que certains sites respectent", () => {
    expect(
      uniqueSearchQueries([
        "Pokémon X",
        "Pokemon X",
        "Assassin's",
        "Assassins",
      ]),
    ).toEqual(["Pokémon X", "Pokemon X", "Assassin's", "Assassins"]);
  });

  it("s'arrête à la limite demandée", () => {
    expect(uniqueSearchQueries(["a", "A", "b", "c"], 2)).toEqual(["a", "b"]);
  });
});
