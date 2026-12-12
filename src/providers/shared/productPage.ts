/**
 * Blocs communs aux sources qui publient une fiche (librairies, liseuses,
 * boutiques, sites de référence) : observations de la fiche, lien et prix neuf
 * en faits, offre de prix, filtre d’entrée du rafraîchissement par EAN.
 *
 * Seule la forme est partagée : confiances, priorités, libellés et règles de
 * rapprochement restent déclarés par chaque source.
 */

import type { PriceOfferInput } from "@/core/enrich/evidence";
import {
  METADATA_OBSERVATION_SCHEMA_VERSION,
  observationsFromMetadataResult,
} from "@/core/enrich/observations";
import { pricedOffers } from "@/core/catalog/priceOffers";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { euroFactText } from "@/lib/money/formatEuros";
import type { ObservationEvidenceSignal } from "@/types/metadataObservation";
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type { BarcodePriceRefreshContext } from "@/types/providerModule";

type FactWeight = { confidence: number; priority: number };

/**
 * Observations d'une fiche produit de détaillant en français : titre de
 * catalogue, couverture de face, faits structurés.
 */
export function withRetailerObservations(
  metadata: MetadataResult,
  opts: {
    providerId: string;
    providerLabel: string;
    sourceUrl: string | null | undefined;
    evidenceSignals: ObservationEvidenceSignal[];
  },
): MetadataResult {
  return {
    ...metadata,
    observations: observationsFromMetadataResult(metadata, {
      providerId: opts.providerId,
      providerLabel: opts.providerLabel,
      sourceDocumentRole: "catalog_product",
      sourceUrl: opts.sourceUrl,
      evidenceSignals: opts.evidenceSignals,
      titleRole: "catalog_title",
      aliasRole: "provider_grouped_alias",
      imageRole: "cover_front",
      factRole: "structured_fact",
      language: "fr",
    }),
    observationSchemaVersion: METADATA_OBSERVATION_SCHEMA_VERSION,
  };
}

/** Données structurées de la fiche, plus l'EAN quand la fiche le porte. */
export function retailerEvidence(
  barcodeOnPage: boolean,
  otherwise?: ObservationEvidenceSignal,
): ObservationEvidenceSignal[] {
  if (barcodeOnPage) return ["structured_data", "barcode_match"];
  return otherwise ? ["structured_data", otherwise] : ["structured_data"];
}

export function pageLinkFact(
  source: string,
  label: string,
  url: string,
  weight: FactWeight,
): MetadataFact {
  return {
    kind: "external-link",
    label,
    value: "Voir la fiche",
    url,
    source,
    ...weight,
  };
}

/** Prix neuf affiché sur la fiche, en fait ; liste vide sans prix. */
export function retailerNewPriceFacts(
  source: string,
  priceCents: number | null | undefined,
  weight: FactWeight,
): MetadataFact[] {
  if (!priceCents) return [];
  return [
    {
      kind: "price",
      label: "Neuf",
      value: euroFactText(priceCents),
      source,
      ...weight,
    },
  ];
}

/** Une offre (neuve par défaut) tirée de la fiche ; rien sans prix. */
export function retailerOffers(
  priceSource: string,
  product: { title?: string | null; priceCents?: number | null },
  opts: {
    sourceUrl: string | null | undefined;
    merchantName?: string;
    condition?: "new" | "used";
  },
): PriceOfferInput[] {
  return pricedOffers(priceSource, [
    {
      condition: opts.condition ?? "new",
      priceCents: product.priceCents,
      rawValue: product,
      extra: {
        productName: product.title,
        ...(opts.merchantName ? { merchantName: opts.merchantName } : {}),
        sourceUrl: opts.sourceUrl,
      },
    },
  ]);
}

/** EAN normalisé d'un livre à rafraîchir ; `null` hors étagère livres. */
export function bookshopRefreshBarcode(
  ctx: BarcodePriceRefreshContext,
): string | null {
  if (ctx.shelfType !== "books") return null;
  return normalizeProductBarcode(ctx.cleanedBarcode) || null;
}
