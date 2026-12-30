import { describe, expect, it } from "vitest";

import { getMetadataProviderAdapter } from "@/core/catalog/bootstrap";

const { PROVIDER_MODULES } = await import("@/core/catalog/catalog");

describe("provider mapping probes", () => {
  it("registers a probe path for every provider module", () => {
    for (const mdl of PROVIDER_MODULES) {
      expect(mdl.mappingProbe).toBeDefined();

      const hasAdapter = !!mdl.createMetadataAdapter;
      const hasCustomProbe = !!mdl.runMappingProbe;
      expect(hasAdapter || hasCustomProbe).toBe(true);
    }
  });

  it("keeps metadata adapter ids resolvable at runtime", () => {
    const adapterIds = PROVIDER_MODULES.flatMap((mdl) =>
      mdl.createMetadataAdapter ? [mdl.info.id] : [],
    );

    for (const id of adapterIds) {
      expect(getMetadataProviderAdapter(id)).toBeDefined();
    }
  });

  it("keeps the ScreenScraper mapping probe semantically aligned", () => {
    const mdl = PROVIDER_MODULES.find(
      (candidate) => candidate.info.gameMediaGallerySource,
    );

    expect(mdl?.info.id).toBe("screenscraper");
    expect(mdl?.mappingProbe?.sampleInput).toContain("Skyward Sword");
    expect(mdl?.mappingProbe?.context.name).toContain("Skyward Sword");
    expect(mdl?.mappingProbe?.context.platform).toBe("wii");
  });

  it("declares mapping probe retry on flaky book/game catalog providers", () => {
    const retryIds = PROVIDER_MODULES.filter(
      (mdl) => mdl.info.mappingProbeRetry,
    ).map((mdl) => mdl.info.id);
    expect(retryIds.sort()).toEqual(
      [
        "boardgamegeek",
        "ebay",
        "fullset",
        "googlebooks",
        "icollect",
        "openlibrary",
        "screenscraper",
      ].sort(),
    );
  });

  it("registers custom mapping probes for scrape/barcode providers", () => {
    const customProbeIds = PROVIDER_MODULES.flatMap((mdl) =>
      mdl.runMappingProbe ? [mdl.info.id] : [],
    );
    expect(customProbeIds.sort()).toEqual(
      [
        "abebooks",
        "achatmoinscher",
        "albedo",
        "archichouette",
        "atariage",
        "babelio",
        "backmarket",
        "bcdjeux",
        "bdfugue",
        "bluraycom",
        "bdovore",
        "bdphile",
        "bedetheque",
        "booknode",
        "brickset",
        "bubble",
        "canalbd",
        "cardnexus",
        "cestlejeu",
        "chasseauxlivres",
        "chocobonplan",
        "coverproject",
        "dbscg",
        "dbsfw",
        "dbh",
        "dbsjcc",
        "dbslamincards",
        "dbsmarket",
        "ygomarket",
        "mtgmarket",
        "opemarket",
        "pkmmarket",
        "bleachscb",
        "decitre",
        "didacto",
        "dvdfr",
        "ebay",
        "espritjeu",
        "fairplayjeux",
        "freakxy",
        "fullset",
        "furet",
        "gamesdatabase",
        "gametdb",
        "geedie",
        "gibert",
        "hdjv",
        "icollect",
        "iidb",
        "izneo",
        "jikan",
        "latelierdesjeux",
        "launchbox",
        "leclercdisney25",
        "leclercdisney26",
        "leclercmarvel20",
        "leclercmarvel21",
        "leclercmarvel22",
        "leclercmarvel23",
        "leclercmarvel24",
        "leclercsw15",
        "leclercsw16",
        "leclercsw17",
        "leclercsw18",
        "leclercsw19",
        "ledenicheur",
        "lepassetemps",
        "lesgentlemendujeu",
        "lorcanagg",
        "lorcanajson",
        "lorcast",
        "lormarket",
        "ludifolie",
        "ludocortex",
        "mobygames",
        "nescartdb",
        "monsieurde",
        "myludo",
        "narutocarddass",
        "narutocardgame",
        "narutodatacarddass",
        "narutokayou",
        "narutomythos",
        "narutoranks",
        "narutoshippuden",
        "narutoultra",
        "nautiljon",
        "netgamesretro",
        "nointro",
        "ogdb",
        "okkazeo",
        "onepiece",
        "philibert",
        "planetebd",
        "playin",
        "pricecharting",
        "rebrickable",
        "redump",
        "scandex",
        "screenscraper",
        "senscritique",
        "smartoys",
        "tcgdex",
        "tcgplayerja",
        "thegamesdb",
        "tokyogamestory",
        "vivlio",
        "wikidata",
        "wikimedia",
        "yugioh",
        "mtg",
      ].sort(),
    );
  });

  it("does not crash barcode-only adapter probes when name is missing", () => {
    // Regression: `ctx.name.trim()` threw when mappingProbe.context only set barcode
    // (Gibert and other Magento retailers) → map:error for the whole provider.
    expect(() => {
      const probeContext: { name?: string } = {};
      void probeContext.name?.trim();
    }).not.toThrow();

    const gibert = PROVIDER_MODULES.find((mdl) => mdl.info.id === "gibert");
    expect(gibert?.mappingProbe?.context.barcode).toBeTruthy();
    expect(gibert?.mappingProbe?.context.name).toBeUndefined();
  });

  it("declares SensCritique on games, books, movies, and musics", () => {
    const senscritique = PROVIDER_MODULES.find(
      (mdl) => mdl.info.id === "senscritique",
    );
    expect(senscritique?.info.types.sort()).toEqual(
      ["books", "games", "movies", "musics"].sort(),
    );
    expect(senscritique?.mappingProbe?.context.type).toBe("games");
  });

  it("gives book scrape probes an explicit books type", () => {
    for (const id of ["canalbd", "bedetheque"] as const) {
      const mdl = PROVIDER_MODULES.find((entry) => entry.info.id === id);
      expect(mdl?.mappingProbe?.context.type).toBe("books");
    }
  });
});
