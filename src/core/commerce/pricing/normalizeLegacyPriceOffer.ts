/**
 * Stable commerce entrypoint — implementation is provider-owned; wired via catalog.
 */
export {
  needsLegacyPriceOfferNormalization,
  normalizeLegacyPriceOffer,
} from "@/core/catalog/priceOffers";
