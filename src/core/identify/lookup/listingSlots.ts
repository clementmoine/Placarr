/**
 * Slots du payload code-barres : ceux que le core possède, et la lecture par
 * leur forme des slots d'annonces déclarés par les providers.
 *
 * Module pur (aucun import du registre) : le signal de type et le mapping le
 * lisent sans créer de cycle avec le catalogue.
 */
import type { NamedListing } from "@/core/identify/gameLookup";
import type {
  BarcodeLookupPayload,
  BarcodeLookupSlotDefaults,
} from "@/core/identify/lookup/payload";

/**
 * Slots core owns across providers: the retailer aggregate and the media-typed
 * fan-out of the single `cal` task. Everything provider-specific is declared by
 * the provider module itself (`barcodeLookupSlots` + `declare module`).
 */
export const CORE_BARCODE_LOOKUP_SLOT_DEFAULTS = {
  ol: () => null,
  mb: () => null,
  ss: () => null,
  pc: () => null,
  sd: () => null,
  retailers: () => [],
  amc: () => [],
  calFr: () => [],
  calDvd: () => [],
  calMusic: () => [],
  calToys: () => [],
  calJeuxVideo: () => [],
  calGeneric: () => [],
  leDenicheur: () => null,
  ice: () => null,
} satisfies Partial<BarcodeLookupSlotDefaults>;

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function asNamedListings(value: unknown): NamedListing[] {
  return asArray<NamedListing>(value).filter(
    (listing) => typeof listing?.name === "string" && listing.name.trim(),
  );
}

/**
 * Slots d'annonces qu'un provider a déclarés lui-même : ceux dont la valeur
 * vide est une liste et que le core ne possède pas. Le core les reconnaît à
 * leur forme, sans savoir quelle source a déclaré lequel.
 */
export function providerListingSlotKeys(
  defaults: Readonly<Record<string, () => unknown>>,
): string[] {
  return Object.keys(defaults).filter(
    (key) =>
      !(key in CORE_BARCODE_LOOKUP_SLOT_DEFAULTS) &&
      Array.isArray(defaults[key]!()),
  );
}

/** Annonces des slots déclarés par les providers, un groupe par slot non vide. */
export function providerNamedListingGroups(
  payload: BarcodeLookupPayload,
): NamedListing[][] {
  return Object.entries(payload)
    .filter(
      ([key, slot]) =>
        !(key in CORE_BARCODE_LOOKUP_SLOT_DEFAULTS) && Array.isArray(slot),
    )
    .map(([, slot]) => asNamedListings(slot))
    .filter((group) => group.length > 0);
}
