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
import { catalogCoverAttachments } from "@/core/enrich/media/catalogCoverAttachments";
import { promoteRetailPriceEvidence } from "@/core/enrich/retailPriceEvidence";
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

/**
 * Lien vers la fiche et prix affiché, libellés au nom de la boutique
 * (« Prix … ») : plateformes qui servent plusieurs boutiques.
 */
export function shopPageFacts(
  source: string,
  shopLabel: string,
  url: string,
  priceCents: number | null | undefined,
  weights: { link: FactWeight; price: FactWeight },
): MetadataFact[] {
  const facts = [pageLinkFact(source, shopLabel, url, weights.link)];
  if (priceCents != null && Number.isFinite(priceCents)) {
    facts.push({
      kind: "price",
      label: `Prix ${shopLabel}`,
      value: euroFactText(priceCents),
      source,
      ...weights.price,
    });
  }
  return facts;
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

/**
 * Offre neuve tirée du prix d'une fiche ; avec `promote`, ce prix devient une
 * preuve durable que le prochain rafraîchissement relit sans HTTP.
 */
export async function newPriceOffers(
  priceSource: string,
  providerKey: string,
  input: {
    title?: string | null;
    priceCents: number;
    productUrl?: string | null;
    rawValue: unknown;
    promote?: boolean;
  },
) {
  const offers = pricedOffers(priceSource, [
    {
      condition: "new",
      priceCents: input.priceCents,
      rawValue: input.rawValue,
      extra: {
        productName: input.title ?? undefined,
        sourceUrl: input.productUrl ?? undefined,
        totalCents: input.priceCents,
      },
    },
  ]);
  if (input.promote && input.productUrl) {
    await promoteRetailPriceEvidence(providerKey, {
      priceCents: input.priceCents,
      condition: "new",
      productName: input.title ?? undefined,
      sourceUrl: input.productUrl,
    });
  }
  return offers;
}

/**
 * Fiche de livre d'une librairie française → résultat : titre français,
 * auteurs, éditeur, couverture, identifiant (l'EAN sous l'id de la source)
 * et observations de la fiche.
 */
export function bookshopMetadata(
  provider: { id: string; label: string },
  book: {
    title: string;
    authors: readonly string[];
    publisher?: string;
    pageCount?: number;
    description?: string;
    releaseDate?: string;
    coverUrl?: string;
    barcode?: string;
    productUrl: string;
  },
  facts: MetadataFact[],
): MetadataResult {
  const metadata: MetadataResult = {
    title: book.title,
    authors: book.authors.length
      ? book.authors.map((name) => ({ name }))
      : undefined,
    publishers: book.publisher ? [{ name: book.publisher }] : undefined,
    pageCount: book.pageCount,
    description: book.description,
    releaseDate: book.releaseDate,
    imageUrl: book.coverUrl,
    barcode: book.barcode,
    regionalTitles: [{ region: "fr", text: book.title }],
    attachments: catalogCoverAttachments(book.coverUrl, {
      title: book.title,
      role: "fr",
      source: provider.id,
      sourceUrl: book.productUrl,
    }),
    facts,
    externalIds: book.barcode ? { [provider.id]: book.barcode } : undefined,
  };

  return withRetailerObservations(metadata, {
    providerId: provider.id,
    providerLabel: provider.label,
    sourceUrl: book.productUrl,
    evidenceSignals: retailerEvidence(Boolean(book.barcode)),
  });
}

/** EAN normalisé d'un livre à rafraîchir ; `null` hors étagère livres. */
export function bookshopRefreshBarcode(
  ctx: BarcodePriceRefreshContext,
): string | null {
  if (ctx.shelfType !== "books") return null;
  return normalizeProductBarcode(ctx.cleanedBarcode) || null;
}
