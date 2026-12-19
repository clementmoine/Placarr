import { createRetailerCatalogueResolver } from "@/core/commerce/retailer/catalogueResolver";
import { normalizeBoardGamePlayerCount } from "@/core/enrich/boardGame";
import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import type {
  MetadataObservation,
  ObservationEvidenceSignal,
} from "@/types/metadataObservation";

import { fetchMyLudoGame, searchMyLudoHits, type MyLudoGame } from "./fetch";
import { pageLinkFact } from "@/providers/shared/productPage";

const MYLUDO_REGION = "fr";

function buildMyLudoFacts(game: MyLudoGame): MetadataFact[] {
  const facts: MetadataFact[] = [
    pageLinkFact("myludo", "MyLudo", game.productUrl, {
      confidence: 0.72,
      priority: 40,
    }),
  ];

  if (game.players) {
    facts.push({
      kind: "players",
      label: "Joueurs",
      value: normalizeBoardGamePlayerCount(game.players),
      source: "myludo",
      confidence: 0.76,
      priority: 88,
    });
  }

  if (game.playtime) {
    facts.push({
      kind: "playtime",
      label: "Durée d'une partie",
      value: game.playtime,
      source: "myludo",
      confidence: 0.74,
      priority: 86,
    });
  }

  if (game.ageRating) {
    facts.push({
      kind: "age-rating",
      label: "Âge recommandé",
      value: game.ageRating,
      source: "myludo",
      confidence: 0.72,
      priority: 74,
    });
  }

  if (game.year) {
    facts.push({
      kind: "release-year",
      label: "Année",
      value: game.year,
      source: "myludo",
      confidence: 0.7,
      priority: 60,
    });
  }

  return facts;
}

function buildMyLudoAttachments(
  game: MyLudoGame,
): MetadataAttachment[] | undefined {
  const attachments: MetadataAttachment[] = [];

  if (game.imageUrl) {
    attachments.push({
      type: "cover",
      url: game.imageUrl,
      role: MYLUDO_REGION,
      source: "myludo",
    });
  }

  for (const url of game.mediaImages ?? []) {
    attachments.push({
      type: "image",
      url,
      role: MYLUDO_REGION,
      source: "myludo",
      coverProvenance: "user_photo",
    });
  }

  return attachments.length > 0 ? attachments : undefined;
}

function buildMyLudoObservations(
  game: MyLudoGame,
  metadata: MetadataResult,
): MetadataObservation[] {
  const evidenceSignals: ObservationEvidenceSignal[] = ["structured_data"];

  return observationsFromMetadataResult(metadata, {
    providerId: "myludo",
    providerLabel: "MyLudo",
    sourceDocumentRole: "catalog_product",
    sourceUrl: game.productUrl,
    evidenceSignals,
    titleRole: "catalog_title",
    aliasRole: "provider_grouped_alias",
    imageRole: "cover_front",
    factRole: "structured_fact",
    language: MYLUDO_REGION,
  });
}

export function mapMyLudoMetadata(game: MyLudoGame): MetadataResult {
  const metadata: MetadataResult = {
    title: game.title,
    description: game.description,
    imageUrl: game.imageUrl,
    releaseDate: game.year,
    regionalTitles: game.title
      ? [{ region: MYLUDO_REGION, text: game.title }]
      : undefined,
    attachments: buildMyLudoAttachments(game),
    facts: buildMyLudoFacts(game),
  };

  return {
    ...metadata,
    observations: buildMyLudoObservations(game, metadata),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

export function createMyLudoResolver() {
  return createRetailerCatalogueResolver<MyLudoGame>({
    id: "myludo",
    label: "MyLudo",
    search: (query, barcode, limit) => searchMyLudoHits(query, barcode, limit),
    fetchProduct: (url) => fetchMyLudoGame(url),
    useSearchResultTitle: true,
    // Les fiches n'affichent pas de code-barres ; la recherche par code-barres
    // de MyLudo ne rend que les jeux de ce code.
    barcodeSearchConfirms: true,
    map: mapMyLudoMetadata,
  });
}
