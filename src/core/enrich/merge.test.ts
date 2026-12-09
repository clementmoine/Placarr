import { describe, expect, it } from "vitest";

import {
  makeObservationUsage,
  METADATA_OBSERVATION_SCHEMA_VERSION,
} from "@/core/enrich/observations";
import {
  mergeMetadata,
  preferRequestedDisplayTitle,
} from "@/core/enrich/fetch";
import type { MetadataResult } from "@/types/metadataProvider";
import type { MetadataObservation } from "@/types/metadataObservation";

describe("preferRequestedDisplayTitle", () => {
  it("prefers a clean requested Latin title over a CJK-prefixed metadata title", () => {
    const metadata: MetadataResult = {
      title: "下村陽子 - KINGDOM HEARTS Orchestra -World of Tres-",
    };
    const requested = "KINGDOM HEARTS: ORCHESTRA - World Of Tres";
    const result = preferRequestedDisplayTitle(metadata, requested);
    expect(result.title).toBe("KINGDOM HEARTS: ORCHESTRA - World Of Tres");
  });

  it("prefers the requested title when quality scores are tied", () => {
    const metadata: MetadataResult = {
      title: "Yoko Shimomura - Kingdom Hearts Orchestra  -World Of Tres- Album",
    };
    const requested = "KINGDOM HEARTS: ORCHESTRA - World Of Tres";
    const result = preferRequestedDisplayTitle(metadata, requested);
    expect(result.title).toBe("KINGDOM HEARTS: ORCHESTRA - World Of Tres");
  });

  it("prefers a more specific requested title over a shorter provider title", () => {
    const metadata: MetadataResult = {
      title: "Super Mario Bros.",
    };
    const requested = "New Super Mario Bros. Wii";
    const result = preferRequestedDisplayTitle(metadata, requested);
    expect(result.title).toBe("New Super Mario Bros. Wii");
  });

  it("rejects a mismatched provider title in favor of the requested catalog name", () => {
    const metadata: MetadataResult = {
      title: "Super Blue Boy Planet",
      aliases: ["Super Blue Boy Planet.exe"],
    };
    const requested = "Game Boy Player";
    const result = preferRequestedDisplayTitle(metadata, requested);
    expect(result.title).toBe("Game Boy Player");
    expect(result.aliases).toContain("Super Blue Boy Planet");
  });

  it("drops a cover whose URL belongs to a different hardware edition", () => {
    const metadata: MetadataResult = {
      title:
        "Console Nintendo Switch Modèle OLED Edition Pokémon Ecarlate & Pokémon Violet",
      imageUrl:
        "https://static.fnac-static.com/multimedia/Images/FR/MDM/bb/08/25/19204283/1505-1/tsp20260619170440/Console-Nintendo-Switch-Modele-OLED-Edition-Pokemon-Ecarlate-Pokemon-Violet.jpg",
      attachments: [
        {
          type: "cover",
          url: "https://static.fnac-static.com/multimedia/Images/FR/MDM/bb/08/25/19204283/1505-1/tsp20260619170440/Console-Nintendo-Switch-Modele-OLED-Edition-Pokemon-Ecarlate-Pokemon-Violet.jpg",
          source: "achatmoinscher",
        },
      ],
    };
    const requested = "Nintendo Switch OLED Édition The Legend of Zelda";
    const result = preferRequestedDisplayTitle(metadata, requested);
    expect(result.title).toBe(requested);
    expect(result.imageUrl).toBeUndefined();
    expect(result.attachments).toBeUndefined();
  });

  it("keeps the catalog card title when the request was a collector code", () => {
    const metadata: MetadataResult = {
      title: "Ariel - Sur des jambes humaines",
      externalIds: { printKey: "lorcana:1-1", lorcanajson: "1" },
      imageUrl: "https://example.test/ariel.jpg",
    };
    const result = preferRequestedDisplayTitle(metadata, "TFC#001", {
      shelfType: "tcg",
    });
    expect(result.title).toBe("Ariel - Sur des jambes humaines");
    expect(result.imageUrl).toBe("https://example.test/ariel.jpg");
  });

  it("keeps catalog cartridge scans whose titles identify the requested game", () => {
    const sourceUrl = "https://example.test/record";
    const scans: NonNullable<MetadataResult["attachments"]> = [
      {
        type: "image",
        role: "cart-us",
        title: "Jr. Pac-Man — Atari · Red",
        url: "https://example.test/c_JuniorPacMan_Red_front.jpg",
        sourceUrl,
      },
      {
        type: "image",
        role: "cart-end-us",
        title: "Jr. Pac-Man — Atari · Red",
        url: "https://example.test/c_JuniorPacMan_Red_end.jpg",
        sourceUrl,
      },
    ];
    const result = preferRequestedDisplayTitle(
      { title: "Ms. Pac-Man", imageUrl: scans[0].url, attachments: scans },
      "Jr. Pac-Man",
      { shelfType: "games" },
    );

    expect(result.title).toBe("Jr. Pac-Man");
    expect(result.attachments).toEqual(scans);
    expect(result.imageUrl).toBe(scans[0].url);
  });
});

describe("mergeMetadata print lookup covers", () => {
  it("keeps catalog cover when requested title is a collector code", () => {
    const merged = mergeMetadata(
      "tcg",
      [
        {
          providerId: "lorcanajson",
          metadata: {
            title: "Ariel - Chanteuse exceptionnelle",
            imageUrl: "https://example.test/ariel-2.jpg",
            externalIds: { printKey: "lorcana:1-2", lorcanajson: "2" },
            attachments: [
              {
                type: "cover",
                url: "https://example.test/ariel-2.jpg",
                source: "lorcanajson",
              },
            ],
          },
        },
      ],
      { requestedTitle: "TFC#002" },
    );

    expect(merged.title).toBe("Ariel - Chanteuse exceptionnelle");
    expect(merged.imageUrl).toBe("https://example.test/ariel-2.jpg");
    expect(merged.externalIds?.printKey).toBe("lorcana:1-2");
  });
});

describe("mergeMetadata generic function", () => {
  it("prefers trusted display observations over noisy regional fallback titles", () => {
    const noisyListingObservation = {
      kind: "title",
      role: "listing_title",
      value: "Mille Sabords - Complet Boite Notice",
      region: "fr",
      provenance: {
        providerId: "screenscraper",
        sourceDocumentRole: "marketplace_listing",
        evidenceSignals: ["same_provider_listing"],
      },
      usage: makeObservationUsage({
        displayCandidate: false,
        searchAlias: "weak",
        evidence: "weak",
      }),
    } satisfies MetadataObservation;

    const catalogObservation = {
      kind: "title",
      role: "catalog_title",
      value: "Mille Sabords",
      language: "fr",
      provenance: {
        providerId: "okkazeo",
        sourceDocumentRole: "catalog_product",
        evidenceSignals: ["structured_data", "barcode_match"],
      },
      usage: makeObservationUsage({
        displayCandidate: true,
        searchAlias: "strong",
        evidence: "strong",
      }),
    } satisfies MetadataObservation;

    const merged = mergeMetadata("boardgames", [
      {
        providerId: "screenscraper",
        metadata: {
          title: "Mille Sabords - Complet Boite Notice",
          regionalTitles: [
            { region: "fr", text: "Mille Sabords - Complet Boite Notice" },
          ],
          observations: [noisyListingObservation],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
      {
        providerId: "okkazeo",
        metadata: {
          title: "Mille Sabords",
          regionalTitles: [{ region: "wor", text: "Mille Sabords" }],
          observations: [catalogObservation],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
    ]);

    expect(merged.title).toBe("Mille Sabords");
  });

  it("uses medoid-like consensus inside the best title tier", () => {
    const catalogUsage = makeObservationUsage({
      displayCandidate: true,
      searchAlias: "strong",
      evidence: "strong",
    });

    const merged = mergeMetadata("boardgames", [
      {
        providerId: "screenscraper",
        metadata: {
          title: "Les Aventuriers du Rail",
          observations: [
            {
              kind: "title",
              role: "catalog_title",
              value: "Les Aventuriers du Rail",
              language: "fr",
              provenance: {
                providerId: "screenscraper",
                sourceDocumentRole: "catalog_product",
                evidenceSignals: ["structured_data"],
              },
              usage: catalogUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
      {
        providerId: "okkazeo",
        metadata: {
          title: "Les Aventuriers du Rail",
          observations: [
            {
              kind: "title",
              role: "catalog_title",
              value: "Les Aventuriers du Rail",
              language: "fr",
              provenance: {
                providerId: "okkazeo",
                sourceDocumentRole: "catalog_product",
                evidenceSignals: ["structured_data"],
              },
              usage: catalogUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
      {
        providerId: "philibert",
        metadata: {
          title: "Les Aventuriers du Rail - Complet Boite Notice",
          observations: [
            {
              kind: "title",
              role: "catalog_title",
              value: "Les Aventuriers du Rail - Complet Boite Notice",
              language: "fr",
              provenance: {
                providerId: "philibert",
                sourceDocumentRole: "catalog_product",
                evidenceSignals: ["structured_data"],
              },
              usage: catalogUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
    ]);

    expect(merged.title).toBe("Les Aventuriers du Rail");
  });

  it("keeps legacy regional ranking when no display observation can be consumed", () => {
    const merged = mergeMetadata("boardgames", [
      {
        providerId: "screenscraper",
        metadata: {
          title: "Mille Sabords - Complet Boite Notice",
          regionalTitles: [
            { region: "fr", text: "Mille Sabords - Complet Boite Notice" },
          ],
        },
      },
      {
        providerId: "okkazeo",
        metadata: {
          title: "Mille Sabords",
          regionalTitles: [{ region: "wor", text: "Mille Sabords" }],
        },
      },
    ]);

    expect(merged.title).toBe("Mille Sabords - Complet Boite Notice");
  });

  it("merges game metadata correctly matching legacy outcomes", () => {
    const hltb: MetadataResult = {
      title: "Commandos 2 : Men Of Courage",
      facts: [
        {
          kind: "time-to-beat",
          label: "Durée",
          value: "55 h",
          source: "How Long to Beat",
        },
      ],
    };
    const rawg: MetadataResult = {
      title: "Commandos 2: Men of Courage",
      facts: [
        {
          kind: "duration",
          label: "Temps de jeu",
          value: "1 h",
          source: "RAWG",
        },
        {
          kind: "rating",
          label: "RAWG",
          value: "4.2/5",
          source: "RAWG",
        },
      ],
    };

    const merged = mergeMetadata("games", [
      { providerId: "howlongtobeat", metadata: hltb },
      { providerId: "rawg", metadata: rawg },
    ]);

    expect(merged.title).toContain("Commandos 2");
    expect(
      merged.facts?.some(
        (fact) => fact.source === "rawg" && fact.kind === "duration",
      ),
    ).toBe(false);
    expect(
      merged.facts?.some(
        (fact) =>
          fact.source === "How Long to Beat" || fact.source === "howlongtobeat",
      ),
    ).toBe(true);
  });

  it("keeps catalog covers when the requested title is a french edition alias", () => {
    const merged = mergeMetadata(
      "games",
      [
        {
          providerId: "geedie",
          metadata: {
            title: "PS3 The Secret of Monkey Island: Special Edition",
            // FR packaging comes from provider aliases — not a Placarr FR↔EN map.
            aliases: ["Monkey Island Édition Spéciale Collection"],
            attachments: [
              {
                type: "cover",
                url: "https://example.com/monkey-ps3.jpg",
                source: "geedie",
                role: "eu",
                title: "PS3 The Secret of Monkey Island: Special Edition",
              },
            ],
          },
        },
      ],
      {
        requestedTitle: "Monkey Island Édition Spéciale Collection",
        requestedPlatformKey: "ps3",
      },
    );

    expect(
      merged.attachments?.some((attachment) => attachment.source === "geedie"),
    ).toBe(true);
  });

  it("keeps LaunchBox discs when the FR shelf title only matches an alias", () => {
    const merged = mergeMetadata(
      "games",
      [
        {
          providerId: "launchbox",
          metadata: {
            title: "Oddworld: Abe's Oddysee",
            aliases: ["Oddworld: L'Odyssée D'Abe"],
            attachments: [
              {
                type: "cover",
                url: "https://images.launchbox-app.com/cover.png",
                source: "launchbox",
                title: "Box - Front",
              },
              {
                type: "image",
                url: "https://images.launchbox-app.com/disc-eu.png",
                source: "launchbox",
                role: "disc-eu",
                title: "Disc",
              },
            ],
          },
        },
      ],
      {
        requestedTitle: "Oddworld L'odyssée d'Abe",
        requestedPlatformKey: "ps1",
      },
    );

    expect(
      merged.attachments?.some(
        (attachment) =>
          attachment.source === "launchbox" && attachment.role === "disc-eu",
      ),
    ).toBe(true);
  });

  it("keeps LaunchBox discs when the catalog title has a Road & Track prefix", () => {
    const merged = mergeMetadata(
      "games",
      [
        {
          providerId: "launchbox",
          metadata: {
            title: "Road & Track Presents: The Need for Speed",
            aliases: ["Need for Speed"],
            attachments: [
              {
                type: "image",
                url: "https://images.launchbox-app.com/nfs-disc.png",
                source: "launchbox",
                role: "disc-eu",
                title: "Disc",
              },
            ],
          },
        },
      ],
      {
        requestedTitle: "The Need for Speed",
        requestedPlatformKey: "ps1",
      },
    );

    expect(
      merged.attachments?.some(
        (attachment) =>
          attachment.source === "launchbox" && attachment.role === "disc-eu",
      ),
    ).toBe(true);
  });

  it("n'emprunte pas l'ean d'un provider dont le titre catalogue diverge", () => {
    const chipweld: MetadataResult = {
      title: "The Last of Us Part II PS4",
      barcode: "711719330103",
    };
    const igdb: MetadataResult = {
      title: "The Last of Us Part I",
      barcode: "0711719405399",
    };

    const merged = mergeMetadata(
      "games",
      [
        { providerId: "chipweld", metadata: chipweld },
        { providerId: "igdb", metadata: igdb },
      ],
      { requestedTitle: "The Last of Us Part I" },
    );

    expect(merged.barcode).toBe("0711719405399");
  });

  it("n'adopte pas l'ean d'une autre console sur une shelf plateforme spécifique", () => {
    // Same franchise title ships on many consoles, so a title-only gate would
    // wrongly pin the PS3 EAN onto a PS Vita item. The PS3-confirmed barcode must
    // be dropped, and an unknown-platform EAN must not be adopted either.
    const ps3Listing: MetadataResult = {
      title: "Angry Birds Star Wars",
      barcode: "5030917132322",
      platformKey: "ps3",
    };
    const marketplace: MetadataResult = {
      title: "Angry Birds Star Wars",
      barcode: "5030917140099",
    };

    const merged = mergeMetadata(
      "games",
      [
        { providerId: "geedie", metadata: ps3Listing },
        { providerId: "smartoys", metadata: marketplace },
      ],
      {
        requestedTitle: "Angry Birds Star Wars",
        requestedPlatformKey: "psvita",
      },
    );

    expect(merged.barcode).toBeFalsy();
  });

  it("n'adopte pas l'ean PS4 d'un marketplace sur une shelf PS Vita", () => {
    const ps4Listing: MetadataResult = {
      title: "La Grande Aventure LEGO Le Jeu Vidéo",
      barcode: "5051889325581",
      platformKey: "ps4",
    };

    const merged = mergeMetadata(
      "games",
      [{ providerId: "geedie", metadata: ps4Listing }],
      {
        requestedTitle: "La Grande Aventure LEGO Le Jeu Vidéo",
        requestedPlatformKey: "psvita",
      },
    );

    expect(merged.barcode).toBeFalsy();
  });

  it("adopte l'ean d'un provider confirmé sur la plateforme de la shelf", () => {
    const vitaListing: MetadataResult = {
      title: "Angry Birds Star Wars",
      barcode: "5030917135125",
      platformKey: "psvita",
    };

    const merged = mergeMetadata(
      "games",
      [{ providerId: "screenscraper", metadata: vitaListing }],
      {
        requestedTitle: "Angry Birds Star Wars",
        requestedPlatformKey: "psvita",
      },
    );

    expect(merged.barcode).toBe("5030917135125");
  });

  it("garde l'ean scanné même sans plateforme confirmée sur une shelf console", () => {
    // The user's own scan is ground truth and must never be platform-gated.
    const scanned: MetadataResult = {
      title: "Angry Birds Star Wars",
      barcode: "5030917135125",
    };

    const merged = mergeMetadata(
      "games",
      [{ providerId: "smartoys", metadata: scanned }],
      {
        requestedTitle: "Angry Birds Star Wars",
        requestedPlatformKey: "psvita",
        itemBarcode: "5030917135125",
      },
    );

    expect(merged.barcode).toBe("5030917135125");
  });

  it("merges book metadata correctly matching legacy outcomes", () => {
    const openlibrary: MetadataResult = {
      title: "Fantastic Mr. Fox",
      barcode: "9780140328721",
      pageCount: 96,
      releaseDate: "1974-06-01",
      authors: [{ name: "Roald Dahl" }],
    };
    const googlebooks: MetadataResult = {
      title: "Fantastic Mr Fox",
      pageCount: 95,
      description: "Longer synopsis from Google Books.",
      imageUrl: "https://books.google.com/cover.jpg",
    };

    const merged = mergeMetadata("books", [
      { providerId: "openlibrary", metadata: openlibrary },
      { providerId: "googlebooks", metadata: googlebooks },
    ]);

    expect(merged.title).toBe("Fantastic Mr. Fox");
    expect(merged.pageCount).toBe(96);
    expect(merged.description).toBe("Longer synopsis from Google Books.");
    expect(merged.imageUrl).toBe("https://books.google.com/cover.jpg");
    expect(merged.barcode).toBe("9780140328721");
  });

  it("indexe les titres provider alternatifs dans aliases pour la recherche", () => {
    const merged = mergeMetadata("books", [
      {
        providerId: "bedetheque",
        metadata: {
          title: "L'Attaque des Titans n°1",
          aliases: ["Shingeki no Kyojin"],
        },
      },
      {
        providerId: "openlibrary",
        metadata: {
          title: "Attack on Titan, Vol. 1",
        },
      },
    ]);

    expect(merged.title).toBe("L'Attaque des Titans n°1");
    expect(merged.aliases).toEqual(
      expect.arrayContaining(["Shingeki no Kyojin", "Attack on Titan, Vol. 1"]),
    );
  });

  it("prefers Booknode covers over OpenLibrary when both are present", () => {
    const merged = mergeMetadata("books", [
      {
        providerId: "booknode",
        metadata: {
          title: "Super Picsou Géant n°26",
          imageUrl:
            "https://cdn1.booknode.com/book_cover/1255/full/super-picsou-geant-n26-1254911.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://cdn1.booknode.com/book_cover/1255/full/super-picsou-geant-n26-1254911.jpg",
              source: "booknode",
            },
          ],
        },
      },
      {
        providerId: "openlibrary",
        metadata: {
          title: "Super Picsou Géant n°26",
          imageUrl: "https://covers.openlibrary.org/b/id/14424812-L.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://covers.openlibrary.org/b/id/14424812-L.jpg",
              source: "openlibrary",
            },
          ],
        },
      },
    ]);

    expect(merged.imageUrl).toBe(
      "https://cdn1.booknode.com/book_cover/1255/full/super-picsou-geant-n26-1254911.jpg",
    );
    expect(
      merged.attachments?.some(
        (attachment) =>
          attachment.source === "openlibrary" && attachment.type === "image",
      ),
    ).toBe(true);
    expect(
      merged.attachments?.some(
        (attachment) =>
          attachment.source === "openlibrary" && attachment.type === "cover",
      ),
    ).toBe(false);
  });

  it("prefers Bédéthèque scans over Booknode photos when both are present", () => {
    const merged = mergeMetadata("books", [
      {
        providerId: "booknode",
        metadata: {
          title: "Super Picsou Géant n°08",
          imageUrl:
            "https://cdn1.booknode.com/book_cover/1255/mod11/super-picsou-geant-n8-1254911-211-300.webp",
          attachments: [
            {
              type: "cover",
              url: "https://cdn1.booknode.com/book_cover/1255/mod11/super-picsou-geant-n8-1254911-211-300.webp",
              source: "booknode",
            },
          ],
        },
      },
      {
        providerId: "bedetheque",
        metadata: {
          title: "Super Picsou Géant n°08",
          imageUrl:
            "https://www.bedetheque.com/media/Couvertures/Couv_56641.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://www.bedetheque.com/media/Couvertures/Couv_56641.jpg",
              source: "bedetheque",
              role: "fr",
            },
          ],
        },
      },
    ]);

    expect(merged.imageUrl).toBe(
      "https://www.bedetheque.com/media/Couvertures/Couv_56641.jpg",
    );
  });

  it("merges externalIds in observation-strength order with stable input fallback", () => {
    const tmdb: MetadataResult = {
      title: "Toy Story",
      externalIds: { imdb: "tt0114709" },
    };
    const omdb: MetadataResult = {
      title: "Toy Story",
      externalIds: { imdb: "tt0114709_different", launchbox: "123" },
    };

    const merged = mergeMetadata("movies", [
      { providerId: "tmdb", metadata: tmdb },
      { providerId: "omdb", metadata: omdb },
    ]);

    expect(merged.externalIds).toEqual({
      imdb: "tt0114709", // tmdb listed first; no observation tie-break needed
      launchbox: "123", // only omdb has launchbox
    });
  });

  it("orders scalar merge tie-breaks by observation tier instead of provider weight", () => {
    const catalogUsage = makeObservationUsage({
      displayCandidate: true,
      searchAlias: "strong",
      evidence: "strong",
    });
    const listingUsage = makeObservationUsage({
      displayCandidate: false,
      searchAlias: "weak",
      evidence: "weak",
    });

    const merged = mergeMetadata("games", [
      {
        providerId: "rawg",
        metadata: {
          duration: 999,
          observations: [
            {
              kind: "title",
              role: "listing_title",
              value: "Heavy Rain",
              provenance: {
                providerId: "rawg",
                sourceDocumentRole: "marketplace_listing",
                evidenceSignals: [],
              },
              usage: listingUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
      {
        providerId: "screenscraper",
        metadata: {
          duration: 12,
          observations: [
            {
              kind: "title",
              role: "catalog_title",
              value: "Heavy Rain",
              provenance: {
                providerId: "screenscraper",
                sourceDocumentRole: "catalog_product",
                evidenceSignals: ["structured_data"],
              },
              usage: catalogUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
    ]);

    expect(merged.duration).toBe(12);
  });

  it("prefers cover_front image observations over listing photos", () => {
    const catalogImageUsage = makeObservationUsage({
      displayCandidate: true,
      evidence: "strong",
    });
    const listingImageUsage = makeObservationUsage({
      displayCandidate: false,
      evidence: "weak",
    });

    const merged = mergeMetadata("boardgames", [
      {
        providerId: "ebay",
        metadata: {
          title: "Mille Sabords",
          imageUrl: "https://example.test/listing.jpg",
          observations: [
            {
              kind: "image",
              role: "listing_photo",
              type: "cover",
              url: "https://example.test/listing.jpg",
              provenance: {
                providerId: "ebay",
                sourceDocumentRole: "marketplace_listing",
                evidenceSignals: [],
              },
              usage: listingImageUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
      {
        providerId: "philibert",
        metadata: {
          title: "Mille Sabords",
          imageUrl: "https://example.test/catalog.jpg",
          observations: [
            {
              kind: "image",
              role: "cover_front",
              type: "cover",
              url: "https://example.test/catalog.jpg",
              provenance: {
                providerId: "philibert",
                sourceDocumentRole: "catalog_product",
                evidenceSignals: ["structured_data"],
              },
              usage: catalogImageUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
    ]);

    expect(merged.imageUrl).toBe("https://example.test/catalog.jpg");
  });

  it("prefers structured fact observations over weaker listing facts", () => {
    const catalogUsage = makeObservationUsage({
      displayCandidate: true,
      evidence: "strong",
    });
    const listingUsage = makeObservationUsage({
      displayCandidate: false,
      evidence: "weak",
    });

    const merged = mergeMetadata("boardgames", [
      {
        providerId: "ebay",
        metadata: {
          title: "Mille Sabords",
          observations: [
            {
              kind: "fact",
              role: "listing_fact",
              factKind: "players",
              label: "Joueurs",
              value: "1-99",
              provenance: {
                providerId: "ebay",
                sourceDocumentRole: "marketplace_listing",
                evidenceSignals: [],
              },
              usage: listingUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
      {
        providerId: "philibert",
        metadata: {
          title: "Mille Sabords",
          observations: [
            {
              kind: "fact",
              role: "structured_fact",
              factKind: "players",
              label: "Joueurs",
              value: "2 à 4",
              provenance: {
                providerId: "philibert",
                sourceDocumentRole: "catalog_product",
                evidenceSignals: ["structured_data"],
              },
              usage: catalogUsage,
            } satisfies MetadataObservation,
          ],
          observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
        },
      },
    ]);

    expect(merged.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "players",
          value: "2 à 4",
          source: "philibert",
        }),
      ]),
    );
    expect(
      merged.facts?.some(
        (fact) => fact.kind === "players" && fact.value === "1-99",
      ),
    ).toBe(false);
  });

  it("drops misaligned retailer covers from the gallery merge", () => {
    const merged = mergeMetadata(
      "boardgames",
      [
        {
          providerId: "okkazeo",
          metadata: {
            title: "Black Stories - Faits vécus",
            attachments: [
              {
                type: "cover",
                url: "https://example.test/faits-vecus.jpg",
                source: "okkazeo",
              },
            ],
          },
        },
        {
          providerId: "philibert",
          metadata: {
            title: "Black Stories VF",
            attachments: [
              {
                type: "cover",
                url: "https://example.test/generic-black-stories.jpg",
                source: "philibert",
              },
            ],
          },
        },
        {
          providerId: "lesgentlemendujeu",
          metadata: {
            title: "Black Stories",
            attachments: [
              {
                type: "cover",
                url: "https://example.test/wrong-gentlemen.jpg",
                source: "lesgentlemendujeu",
              },
            ],
          },
        },
      ],
      { requestedTitle: "Black Stories - Faits vécus" },
    );

    expect(merged.attachments?.map((attachment) => attachment.url)).toEqual([
      "https://example.test/faits-vecus.jpg",
    ]);
  });

  it("keeps hardware PriceCharting gallery when residual finish synonyms align", () => {
    // Shelf "Slim Rose" ↔ PC "System [Pink]" — without shelfType=hardware the
    // gallery filter used to drop PC attachments and leave a sourceless cover.
    const merged = mergeMetadata(
      "hardware",
      [
        {
          providerId: "pricecharting",
          metadata: {
            title: "Slim Playstation 2 System [Pink]",
            imageUrl: "https://example.test/pc-pink-main.jpg",
            attachments: [
              {
                type: "cover",
                url: "https://example.test/pc-pink-main.jpg",
                source: "pricecharting",
                role: "eu",
                title: "Main Image",
              },
            ],
            facts: [
              {
                kind: "external-link",
                label: "PriceCharting",
                value: "Voir la fiche",
                url: "https://www.pricecharting.com/game/pal-playstation-2/slim-playstation-2-system-pink",
                source: "pricecharting",
              },
            ],
          },
        },
        {
          providerId: "ebay",
          metadata: {
            title: "PlayStation 2 Slim Rose",
            aliases: [
              "Console PS2 Pink Rose -PlayStation 2 Slim Édition Collector",
            ],
          },
        },
      ],
      { requestedTitle: "PlayStation 2 Slim Rose" },
    );

    expect(merged.attachments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: "https://example.test/pc-pink-main.jpg",
          source: "pricecharting",
          title: "Main Image",
        }),
      ]),
    );
    expect(
      merged.attachments?.filter(
        (attachment) =>
          attachment.url === "https://example.test/pc-pink-main.jpg",
      ),
    ).toHaveLength(1);
    expect(merged.imageUrl).toBe("https://example.test/pc-pink-main.jpg");
  });

  it("does not duplicate gallery covers when imageUrl matches an attachment", () => {
    const cover = "https://www.lddb.com/cover/ld/33801-33900/33828.jpg";
    const merged = mergeMetadata("movies", [
      {
        providerId: "lddb",
        metadata: {
          title: "Toy Story",
          imageUrl: cover,
          attachments: [
            {
              type: "cover",
              url: cover,
              role: "front",
              title: "Box - Front",
              source: "lddb",
            },
          ],
        },
      },
      {
        providerId: "cdandlp",
        metadata: {
          title: "Toy Story",
          imageUrl: "https://img.cdandlp.com/2017/09/imgL/118938116.jpg",
          attachments: [
            {
              type: "cover",
              url: "https://img.cdandlp.com/2017/09/imgL/118938116.jpg",
              role: "front",
              title: "Cover",
              source: "cdandlp",
            },
          ],
        },
      },
    ]);

    const urls = merged.attachments?.map((a) => a.url) ?? [];
    expect(urls.filter((url) => url === cover)).toHaveLength(1);
    expect(
      urls.filter(
        (url) => url === "https://img.cdandlp.com/2017/09/imgL/118938116.jpg",
      ),
    ).toHaveLength(1);
  });

  it("prefers a clean alias over a noisy retailer object title", () => {
    const merged = mergeMetadata(
      "boardgames",
      [
        {
          providerId: "monsieurde",
          metadata: {
            title: "Black Stories Morts de Rire FR KikiGagne?KIKIBS06F",
            aliases: [
              "Black Stories - Morts de Rire",
              "Black Stories : Morts de Rire",
            ],
          },
        },
      ],
      { requestedTitle: "Black Stories Morts de Rire FR KikiGagne?KIKIBS06F" },
    );

    expect([
      "Black Stories - Morts de Rire",
      "Black Stories : Morts de Rire",
    ]).toContain(merged.title);
    expect(merged.aliases).toContain(
      "Black Stories Morts de Rire FR KikiGagne?KIKIBS06F",
    );
  });

  it("prefers a catalog alias when the lookup title is still the barcode", () => {
    const merged = mergeMetadata(
      "boardgames",
      [
        {
          providerId: "okkazeo",
          metadata: {
            title: "0087169139499",
            aliases: ["Black stories - Autour du monde"],
          },
        },
      ],
      {
        requestedTitle: "0087169139499",
        itemBarcode: "0087169139499",
      },
    );

    expect(merged.title).toBe("Black stories - Autour du monde");
    expect(merged.aliases).toContain("0087169139499");
  });

  it("keeps bundle provider covers when catalog title uses + instead of &", () => {
    const merged = mergeMetadata(
      "games",
      [
        {
          providerId: "geedie",
          metadata: {
            title: "LEGO Indiana Jones + Kung Fu Panda - Xbox 360",
            imageUrl: "https://example.test/geedie.jpg",
            attachments: [
              {
                type: "cover",
                url: "https://example.test/geedie.jpg",
                source: "geedie",
              },
            ],
          },
        },
      ],
      {
        requestedTitle:
          "LEGO Indiana Jones: The Original Adventures & Kung Fu Panda",
        requestedPlatformKey: "xbox-360",
      },
    );

    expect(
      merged.attachments?.some((attachment) =>
        attachment.url?.includes("geedie"),
      ),
    ).toBe(true);
  });

  it("persists provider external-link facts from provider metadata hits", () => {
    const merged = mergeMetadata("boardgames", [
      {
        providerId: "philibert",
        metadata: {
          observations: [
            {
              kind: "title",
              role: "catalog_title",
              value: "Black Stories",
              provenance: {
                providerId: "philibert",
                sourceUrl: "https://www.philibertnet.com/fr/black-stories.html",
                sourceDocumentRole: "catalog_product",
                evidenceSignals: [],
              },
              usage: makeObservationUsage({
                displayCandidate: true,
                searchAlias: "strong",
                evidence: "strong",
              }),
            },
          ],
        },
      },
    ]);

    expect(
      merged.facts?.some(
        (fact) =>
          fact.kind === "external-link" &&
          fact.source === "philibert" &&
          fact.url === "https://www.philibertnet.com/fr/black-stories.html",
      ),
    ).toBe(true);
  });

  it("mirrors source-url facts into external-link during merge", () => {
    const merged = mergeMetadata("boardgames", [
      {
        providerId: "chasseauxlivres",
        metadata: {
          facts: [
            {
              kind: "source-url",
              label: "Chasse aux Livres",
              value:
                "https://www.chasse-aux-livres.fr/prix/B01/black-stories.html",
              url: "https://www.chasse-aux-livres.fr/prix/B01/black-stories.html",
              source: "chasseauxlivres",
            },
          ],
        },
      },
    ]);

    expect(
      merged.facts?.filter((fact) => fact.kind === "external-link"),
    ).toHaveLength(1);
  });
});
