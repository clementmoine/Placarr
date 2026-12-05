import { describe, expect, it } from "vitest";

import { isRetailerCatalogTitleAccepted } from "@/core/commerce/retailer/metadataLookup";
import { buildBoardGameMetadataSearchQueries } from "@/core/enrich/boardGame";
import {
  acceptRetailerCatalogCandidate,
  isShelfOnlyBundleLookupQuery,
  retailerListingHitWorthOpening,
  retailerSearchQueryUsesOnlyInputTokens,
} from "@/core/commerce/retailer/metadataLookup";

describe("retailer metadata lookup policy", () => {
  it("flags shelf-only bundle queries", () => {
    expect(
      isShelfOnlyBundleLookupQuery({
        requestedName: "Alpha + Beta",
        searchQuery: "Ma Collection",
        shelfName: "Ma Collection",
      }),
    ).toBe(true);
    expect(
      isShelfOnlyBundleLookupQuery({
        requestedName: "Alpha + Beta",
        searchQuery: "Ma Collection Alpha",
        shelfName: "Ma Collection",
      }),
    ).toBe(false);
  });

  it("rejects shelf-prefix false positives unless bundle scenarios match", () => {
    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Alpha + Beta",
        searchQuery: "Ma Collection",
        shelfName: "Ma Collection",
        catalogTitle: "Ma Collection - Extension Gamma",
      }),
    ).toBe(false);

    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Alpha + Beta",
        searchQuery: "Ma Collection",
        shelfName: "Ma Collection",
        catalogTitle: "Line - Alpha / Beta",
        catalogAliases: ["Box set Alpha + Beta"],
      }),
    ).toBe(true);
  });

  it("rejects Nintendogs for a Nintendo DS hardware shelf", () => {
    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Nintendo DS",
        shelfName: "Consoles",
        shelfType: "hardware",
        catalogTitle:
          "Nintendogs + cats Caniche Toy & ses nouveaux amis Nintendo 3DS",
      }),
    ).toBe(false);
    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Nintendo DS",
        shelfName: "Consoles",
        shelfType: "hardware",
        catalogTitle: "Black Nintendo DS System",
      }),
    ).toBe(true);
  });

  it("rejects generic edition/platform search queries that match another game", () => {
    const cultOfTheLamb = "Cult of the Lamb Deluxe Edition PS5";
    const genericQuery = "Deluxe Edition PS5";
    const games = [
      "Alan Wake II Deluxe Edition",
      "Gris Deluxe Edition",
      "Baldur's Gate 3 Deluxe Edition",
      "Neva Deluxe Edition",
      "Soul Reaver 1 and 2 Remastered Deluxe Edition",
    ];

    for (const requestedName of games) {
      expect(
        isRetailerCatalogTitleAccepted({
          requestedName,
          searchQuery: genericQuery,
          catalogTitle: cultOfTheLamb,
        }),
      ).toBe(false);
    }
  });

  it("rejects barcode-confirmed cult-of-the-lamb hits for unrelated deluxe games", () => {
    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "Gris - Deluxe Edition",
        catalogTitle: "Cult of the Lamb Deluxe Edition PS5",
        barcodeConfirmed: true,
      }),
    ).toBe(false);
  });

  it("accepts barcode-confirmed short-title retailer listings", () => {
    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "Catan",
        catalogTitle: "Catan — Édition FR",
        barcodeConfirmed: true,
      }),
    ).toBe(true);
  });

  it("accepts barcode-confirmed catalog hits for bulk-scan placeholder names", () => {
    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Objet 0087169139499",
        shelfName: "Black Stories",
        catalogTitle: "Black stories - Autour du monde",
        barcodeConfirmed: true,
        itemBarcode: "0087169139499",
      }),
    ).toBe(true);
  });

  it("rejects ps4 catalog hits on a ps5 shelf", () => {
    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Hogwarts Legacy L'Heritage De Poudlard",
        shelfName: "Playstation 5",
        catalogTitle: "Hogwarts Legacy L'Heritage De Poudlard PS4",
      }),
    ).toBe(false);

    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Hogwarts Legacy L'Heritage De Poudlard",
        shelfName: "Playstation 5",
        catalogTitle: "Hogwarts Legacy L'Heritage De Poudlard PS5",
      }),
    ).toBe(true);
  });

  it("rejects barcode-confirmed sequel mismatches (Part I vs Part II)", () => {
    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "The Last of Us Part I",
        shelfName: "Playstation 5",
        catalogTitle: "The Last of Us Part II PS4",
        barcodeConfirmed: true,
      }),
    ).toBe(false);

    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "The Last of Us Part I",
        shelfName: "Playstation 5",
        catalogTitle: "The Last of Us Part I PS5",
        barcodeConfirmed: true,
      }),
    ).toBe(true);
  });

  it("rejects barcode-confirmed wrong platform on platform shelf", () => {
    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "Hogwarts Legacy L'Heritage De Poudlard",
        shelfName: "Playstation 5",
        catalogTitle: "Hogwarts Legacy L'Heritage De Poudlard PS4",
        barcodeConfirmed: true,
      }),
    ).toBe(false);
  });

  it("still accepts a shorter identity query for the same deluxe game", () => {
    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "Alan Wake II Deluxe Edition",
        searchQuery: "Alan Wake II",
        catalogTitle: "Alan Wake II Deluxe Edition PS5",
      }),
    ).toBe(true);

    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "Tekken 7 Deluxe Edition",
        searchQuery: "Tekken 7",
        catalogTitle: "Tekken 7 Deluxe Edition PS5",
      }),
    ).toBe(true);
  });

  it("rejects shelf/franchise search hits that drop a scenario-specific suffix", () => {
    expect(
      acceptRetailerCatalogCandidate({
        requestedName: "Black Stories - Musique D'enfer",
        searchQuery: "Black Stories",
        shelfName: "Black Stories",
        catalogTitle: "Black Stories",
      }),
    ).toBe(false);
  });

  it("rejects trust-confirmed barcode hits that drop a scenario-specific suffix", () => {
    expect(
      isRetailerCatalogTitleAccepted({
        requestedName: "Black Stories - Faits vécus",
        catalogTitle: "Black Stories VF",
        barcodeConfirmed: true,
        trustConfirmedProductBarcode: true,
        itemBarcode: "0626570607465",
      }),
    ).toBe(false);
  });

  it("never injects tokens outside the item title and shelf name", () => {
    const cases = [
      { name: "Scenario A + Scenario B", shelf: "Jeux Ambiance" },
      { name: "Horreur", shelf: "Escape Room" },
      { name: "Catan", shelf: "Jeux de société" },
    ];

    for (const { name, shelf } of cases) {
      const queries = buildBoardGameMetadataSearchQueries(name, shelf);
      for (const query of queries) {
        expect(retailerSearchQueryUsesOnlyInputTokens(query, name, shelf)).toBe(
          true,
        );
      }
    }
  });
});

describe("retailerListingHitWorthOpening", () => {
  const zombie = "Zombie - 60 minutes pour vous échapper";

  it("n'ouvre pas une fiche dont le libellé de liste ne couvre pas la demande", () => {
    for (const label of [
      "14 Minutes",
      "zombie-burrito",
      "Garcon S Il Vous Plait",
      "caesar-emparez-vous-de-rome-en-20-minutes",
    ]) {
      expect(
        retailerListingHitWorthOpening({
          requestedName: zombie,
          searchQuery: zombie,
          listingLabel: label,
        }),
      ).toBe(false);
    }
  });

  it("ouvre une fiche proche malgré un slug imparfait ou plus long", () => {
    expect(
      retailerListingHitWorthOpening({
        requestedName: "Stranger Things - L’Ombre de Hawkins",
        searchQuery: "Stranger Things - L’Ombre de Hawkins",
        listingLabel: "dossiers-criminels-strangers-things-l-ombre-de-hawkins",
      }),
    ).toBe(true);
    expect(
      retailerListingHitWorthOpening({
        requestedName: "Le coeur de l’océan",
        searchQuery: "Unlock! Le coeur de l’océan",
        listingLabel: "Unlock Short Adventures Le Coeur De L Ocean",
      }),
    ).toBe(true);
  });

  // 2026-12-05 : pour Super Picsou Géant 180, chasseauxlivres ouvrait les
  // fiches des n° 225, 211 et 88 bis — un rendu Byparr de 4 à 7 s chacune.
  it("n'ouvre pas la fiche d'un autre numéro de la même série", () => {
    for (const label of [
      "Super Picsou Géant n° 225 - Nouvelle formule",
      "Super Picsou Géant 211 - Le retour de Doubleduck",
      "Super Picsou Géant 88 bis",
    ]) {
      expect(
        retailerListingHitWorthOpening({
          requestedName: "Super Picsou Géant 180",
          searchQuery: "Super Picsou Géant 180",
          listingLabel: label,
        }),
      ).toBe(false);
    }
    expect(
      retailerListingHitWorthOpening({
        requestedName: "Super Picsou Géant 180",
        searchQuery: "Super Picsou Géant 180",
        listingLabel: "Super Picsou Géant n°180 - Fantomiald le retour",
      }),
    ).toBe(true);
    // Sans numéro dans le libellé, rien ne le contredit : on ouvre.
    expect(
      retailerListingHitWorthOpening({
        requestedName: "Super Picsou Géant 180",
        searchQuery: "Super Picsou Géant 180",
        listingLabel: "Super Picsou Géant - Walt Disney",
      }),
    ).toBe(true);
  });

  it("ouvre tout quand rien ne permet de juger", () => {
    expect(
      retailerListingHitWorthOpening({
        requestedName: zombie,
        searchQuery: zombie,
        listingLabel: null,
      }),
    ).toBe(true);
    expect(
      retailerListingHitWorthOpening({
        requestedName: "Alpha + Beta",
        searchQuery: "Ma Collection",
        shelfName: "Ma Collection",
        listingLabel: "Gamma",
      }),
    ).toBe(true);
  });
});
