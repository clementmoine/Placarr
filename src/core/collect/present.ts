import type {
  Attachment,
  AttachmentType,
  Author,
  Metadata,
  PriceOffer,
  Publisher,
} from "@/generated/prisma/browser";

import {
  getCoverImage,
  isHonoredUserCoverPin,
  getGalleryImages,
  getHeroImage,
  filterMetadataForShelfPlatform,
} from "@/core/collect/media";
import {
  buildProfileProviderLinkFacts,
  purgeContradictedProviderExternalLinks,
  type ProviderPriceOfferLinkInput,
} from "@/core/enrich/providerExternalLinks";
import { metadataAliases } from "@/core/enrich/aliases";
import { resolveCatalogExternalLink } from "@/core/enrich/catalogLink";
import { formatMetadataFromStorage } from "@/core/enrich/dbMapping";
import type { FieldEvidenceInput } from "@/core/enrich/evidence";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import type { MetadataResult } from "@/types/metadataProvider";
import type { Locale } from "@/types/i18n";
import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import {
  isLooseDiscShelfPresentation,
  isLooseShellShelfPresentation,
} from "@/core/enrich/media/opticalDisc";
import { normalizeApostrophes } from "@/lib/text/fold";
import {
  cartridgeFaceFit,
  cartridgeRenderKey,
  resolveDisplayedShellFace,
  resolveDiscFace,
  type CartridgeFaceFit,
} from "@/core/enrich/media/resolveBoxFaces";

export interface PresentableItemInput {
  name: string;
  barcode?: string | null;
  imageUrl?: string | null;
  /** Politique d'affiche (`auto` | `pinned`) — tranche entre pin et heuristique. */
  coverMode?: string | null;
  condition?: string | null;
  /** Copy printing language — its faces rank first on the cover. */
  language?: string | null;
  updatedAt?: Date | string | null;
  metadata?: MetadataResult | null;
  shelf?: {
    type?: string | null;
    name?: string | null;
    /** Shelf card frame — required for cover aspect-fit ranking. */
    cardFormat?: string | null;
  } | null;
}

export type PresentedItem<T extends PresentableItemInput> = T & {
  /**
   * Copie loose sur cartouche : l'affiche est une étiquette seule (`label`)
   * ou la photo d'une cartouche entière (`photo`) — la tuile la cadre ainsi.
   */
  coverFaceFit?: CartridgeFaceFit;
  coverCartridgeKey?: string | null;
  coverIsDisc?: boolean;
  automaticCoverUrl?: string | null;
  /** User-entered name from storage when it differs from the canonical display title. */
  storedName?: string;
  /** External reference-catalog URL when a provider declares one for this item. */
  referenceCatalogLink?: {
    url: string;
    isDirect?: boolean;
    providerLabel?: string;
  } | null;
};

export type StoredItemMetadata = Metadata & {
  attachments?: Attachment[];
  authors?: Author[];
  publishers?: Publisher[];
  fieldEvidence?: Array<{
    field: string;
    source: string;
    value: string;
    sourceUrl?: string | null;
    priority?: number | null;
    confidence?: number | null;
  }>;
  priceOffers?: Array<
    Pick<PriceOffer, "source" | "sourceUrl" | "productName" | "rawValue">
  >;
};

const itemDetailMetadataInclude = {
  include: {
    attachments: true,
    authors: true,
    publishers: true,
    fieldEvidence: {
      select: {
        field: true,
        source: true,
        value: true,
        sourceUrl: true,
        priority: true,
        confidence: true,
      },
    },
    priceOffers: {
      select: {
        source: true,
        sourceUrl: true,
        productName: true,
        rawValue: true,
      },
    },
  },
} as const;

const itemWithMetadataInclude = {
  shelf: { select: { type: true, name: true } },
  metadata: {
    include: {
      attachments: true,
      authors: true,
      publishers: true,
    },
  },
} as const;

/** Cover rows only — enough for list/detail cover parity without full galleries. */
const itemListCoverAttachmentInclude = {
  select: {
    id: true,
    type: true,
    url: true,
    title: true,
    source: true,
    role: true,
    duration: true,
    coverProvenance: true,
    platformKey: true,
    width: true,
    height: true,
    meanLuminance: true,
    darkPixelRatio: true,
    sourceUrl: true,
    artKind: true,
    watermarked: true,
    perceptualHash: true,
    sharedWith: true,
  },
  where: {
    type: { in: ["cover", "artwork", "image"] as AttachmentType[] },
  },
};

/** Lightweight metadata for shelf/collection grids — cover attachments only. */
export const itemListMetadataInclude = {
  select: {
    id: true,
    title: true,
    aliases: true,
    releaseDate: true,
    imageUrl: true,
    heroImageUrl: true,
    lastFetched: true,
    sourceType: true,
    sourceQuery: true,
    duration: true,
    pageCount: true,
    tracksCount: true,
    // Cover ranking uses platform and edition signals from the same facts as detail.
    facts: true,
    attachments: itemListCoverAttachmentInclude,
    // Marketplace covers are persisted as Attachment rows at price-offer write
    // time — list grids must not load priceOffers.rawValue JSON.
  },
} as const;

function isStoredMetadata(
  metadata: StoredItemMetadata | MetadataResult,
): metadata is StoredItemMetadata {
  return "sourceType" in metadata && "sourceQuery" in metadata;
}

function mapStoredFieldEvidence(
  rows?: StoredItemMetadata["fieldEvidence"],
): FieldEvidenceInput[] | undefined {
  if (!rows?.length) return undefined;
  return rows.map((row) => ({
    field: row.field,
    source: row.source,
    value: row.value,
    sourceUrl: row.sourceUrl,
    priority: row.priority ?? undefined,
    confidence: row.confidence ?? undefined,
  }));
}

function mapStoredPriceOffers(
  rows?: StoredItemMetadata["priceOffers"],
): ProviderPriceOfferLinkInput[] | undefined {
  if (!rows?.length) return undefined;
  return rows.map((row) => ({
    source: row.source,
    sourceUrl: row.sourceUrl,
    productName: row.productName,
    rawValue: row.rawValue,
    productBarcode: undefined,
  }));
}

function enrichMetadataProviderLinks(
  metadata: MetadataResult,
  input: {
    fieldEvidence?: FieldEvidenceInput[];
    priceOffers?: ProviderPriceOfferLinkInput[];
    itemBarcode?: string | null;
    itemTitle?: string | null;
    itemTitles?: readonly string[] | null;
    shelfType?: string | null;
    platformKey?: string | null;
    catalogLink?: { url: string; providerLabel?: string } | null;
  },
): MetadataResult {
  const nonLinkFacts = (metadata.facts ?? []).filter(
    (fact) => fact.kind !== "external-link",
  );
  const linkFacts = buildProfileProviderLinkFacts({
    facts: metadata.facts,
    fieldEvidence: input.fieldEvidence,
    attachments: metadata.attachments,
    priceOffers: input.priceOffers,
    itemBarcode: input.itemBarcode,
    itemTitle: input.itemTitle,
    itemTitles: input.itemTitles,
    shelfType: input.shelfType,
    platformKey: input.platformKey ?? metadata.platformKey,
    catalogLink: input.catalogLink,
  });
  const facts = purgeContradictedProviderExternalLinks(
    [...nonLinkFacts, ...linkFacts],
    input.itemBarcode,
    input.itemTitle,
    input.shelfType,
    input.itemTitles,
  );

  // Marketplace covers persist as Attachment rows at price-offer write time —
  // do not re-inject from priceOffers.rawValue on present (list or detail).
  if (!facts.length) {
    const { facts: _facts, ...rest } = metadata;
    return rest;
  }
  return { ...metadata, facts };
}

function formatItemMetadata(
  metadata?: StoredItemMetadata | MetadataResult | null,
  item?: {
    name?: string;
    barcode?: string | null;
    shelfName?: string | null;
    shelfType?: string | null;
    catalogLink?: { url: string; providerLabel?: string } | null;
  },
): MetadataResult | undefined {
  if (!metadata) return undefined;
  const formatted = isStoredMetadata(metadata)
    ? formatMetadataFromStorage(metadata)
    : metadata;

  const shelfPlatformKey =
    item?.shelfType === "games"
      ? detectVideoGamePlatformKey(item.shelfName)
      : null;

  // enrichMetadataProviderLinks already purges contradicted external links —
  // do not re-run the same residual gate here (list + detail paid ×2).
  return isStoredMetadata(metadata)
    ? enrichMetadataProviderLinks(formatted, {
        fieldEvidence: mapStoredFieldEvidence(metadata.fieldEvidence),
        priceOffers: mapStoredPriceOffers(metadata.priceOffers),
        itemBarcode: item?.barcode,
        itemTitle: item?.name,
        itemTitles: [
          item?.name,
          formatted?.title,
          ...(metadataAliases(formatted?.aliases ?? metadata.aliases) ?? []),
        ].filter((value): value is string => Boolean(value?.trim())),
        shelfType: item?.shelfType,
        platformKey: formatted?.platformKey ?? shelfPlatformKey,
        catalogLink: item?.catalogLink,
      })
    : formatted;
}

function mediaInput(item: PresentableItemInput) {
  return {
    imageUrl: item.imageUrl,
    coverMode: item.coverMode,
    condition: item.condition,
    language: item.language,
    updatedAt: "updatedAt" in item ? item.updatedAt : undefined,
    metadata: item.metadata,
    shelf: item.shelf,
  };
}

function metadataHasAttachmentUrl(
  metadata: MetadataResult | undefined,
  url?: string | null,
): boolean {
  if (!metadata || !url) return false;
  return Boolean(
    metadata.attachments?.some(
      (attachment) =>
        attachment.url && urlsReferToSameLocalizedImage(attachment.url, url),
    ),
  );
}

function itemImageUrlAfterMetadataFilter(
  itemImageUrl: string | null | undefined,
  originalMetadata: MetadataResult | undefined,
  filteredMetadata: MetadataResult | undefined,
): string | null | undefined {
  if (!itemImageUrl || !originalMetadata || !filteredMetadata) {
    return itemImageUrl;
  }

  const cameFromMetadata = metadataHasAttachmentUrl(
    originalMetadata,
    itemImageUrl,
  );
  const stillAllowed = metadataHasAttachmentUrl(filteredMetadata, itemImageUrl);
  if (!cameFromMetadata || stillAllowed) return itemImageUrl;

  return filteredMetadata.imageUrl ?? null;
}

/**
 * Display title is the collector's stored name. Catalog titles stay on
 * `metadata.title` / aliases for search — enrichment never rewrites `item.name`.
 */
export function getDisplayTitle(item: PresentableItemInput): string {
  return normalizeApostrophes(
    item.name?.trim() || item.metadata?.title?.trim() || "",
  );
}

export type PresentOptions = {
  uiLocale?: Locale | null;
};

/**
 * Le rendu du support suit l’affiche choisie : l’image affichée d’une copie
 * loose est-elle la face de son support (étiquette de cartouche, face de
 * disque) ? Un film ou un album loose suit la règle des jeux disque.
 */
function looseGameCoverPresentation(
  item: PresentableItemInput,
  imageUrl: string | null,
): Pick<
  PresentedItem<PresentableItemInput>,
  "coverFaceFit" | "coverCartridgeKey" | "coverIsDisc"
> {
  if (!imageUrl || item.condition !== "loose" || !item.shelf?.type) return {};
  const platformKey =
    item.metadata?.platformKey ??
    (item.shelf.type === "games"
      ? detectVideoGamePlatformKey(item.shelf.name)
      : null) ??
    null;
  const attachments = item.metadata?.attachments ?? [];
  const options = { preferredPlatformKey: platformKey, preferredUrl: imageUrl };
  if (
    isLooseShellShelfPresentation(item.condition, item.shelf.type, platformKey)
  ) {
    if (!resolveDisplayedShellFace(attachments, imageUrl, platformKey))
      return {};
    return {
      coverFaceFit: cartridgeFaceFit(attachments, imageUrl),
      coverCartridgeKey: cartridgeRenderKey(platformKey, attachments, imageUrl),
    };
  }
  if (
    isLooseDiscShelfPresentation(item.condition, item.shelf.type, platformKey)
  ) {
    const face = resolveDiscFace(attachments, options);
    if (face && urlsReferToSameLocalizedImage(face, imageUrl))
      return { coverIsDisc: true };
  }
  return {};
}

/** Apply canonical title + cover to any item payload returned by the API. */
export function presentItem<T extends PresentableItemInput>(
  item: T,
  options?: PresentOptions,
): PresentedItem<T> {
  const storedName = item.name;
  const displayName = getDisplayTitle(item);
  const input = mediaInput(item);
  const referenceCatalogLink = item.shelf?.type
    ? resolveCatalogExternalLink(
        {
          mediaType: item.shelf.type,
          title: item.metadata?.title,
          fallbackTitle: storedName,
          shelfName: item.shelf?.name,
          barcode: item.barcode,
          aliases: metadataAliases(item.metadata?.aliases),
        },
        item.metadata?.facts,
      )
    : null;
  const imageUrl = getCoverImage(input, options?.uiLocale);
  const coverPresentation = looseGameCoverPresentation(item, imageUrl);
  const gameCover =
    item.shelf?.type === "games"
      ? {
          automaticCoverUrl: isHonoredUserCoverPin(input)
            ? getCoverImage({ ...input, coverMode: "auto" }, options?.uiLocale)
            : imageUrl,
        }
      : {};
  return {
    ...item,
    ...(displayName !== storedName ? { storedName } : {}),
    name: displayName,
    imageUrl,
    ...gameCover,
    ...coverPresentation,
    ...(referenceCatalogLink ? { referenceCatalogLink } : {}),
  };
}

/** Format Prisma metadata then apply canonical presentation fields. */
export function presentItemFromStorage<
  T extends Omit<PresentableItemInput, "metadata"> & {
    metadata?: StoredItemMetadata | MetadataResult | null;
    shelf?: PresentableItemInput["shelf"];
  },
>(item: T, options?: PresentOptions): T {
  const referenceCatalogLink = item.shelf?.type
    ? resolveCatalogExternalLink(
        {
          mediaType: item.shelf.type,
          title: item.metadata?.title,
          fallbackTitle: item.name,
          shelfName: item.shelf?.name,
          barcode: item.barcode,
          aliases: metadataAliases(item.metadata?.aliases),
        },
        item.metadata?.facts,
      )
    : null;
  const formatted = formatItemMetadata(item.metadata, {
    name: item.name,
    barcode: item.barcode,
    shelfName: item.shelf?.name,
    shelfType: item.shelf?.type,
    catalogLink: referenceCatalogLink,
  });
  // Prefer the user-stored title when filtering covers so grid cards match the
  // item the collector actually owns (catalog metadata title can be a sibling).
  const catalogTitle = formatted?.title;
  const metadataForShelfFilter =
    formatted && item.name?.trim()
      ? { ...formatted, title: item.name.trim() }
      : formatted;
  const filteredMetadata =
    metadataForShelfFilter && item.shelf
      ? filterMetadataForShelfPlatform(metadataForShelfFilter, item.shelf)
      : metadataForShelfFilter;
  // Restore the catalog title after filtering — the item.name override is only
  // for cover ranking, not for "Aussi connu sous" / metadata.title display.
  const metadataForPresent =
    filteredMetadata && catalogTitle != null
      ? { ...filteredMetadata, title: catalogTitle }
      : filteredMetadata;
  const imageUrl = itemImageUrlAfterMetadataFilter(
    item.imageUrl,
    formatted,
    filteredMetadata,
  );

  return presentItem(
    {
      ...(item as PresentableItemInput),
      imageUrl,
      metadata: metadataForPresent ?? null,
    },
    options,
  ) as T;
}

export function presentItemWithMedia<T extends PresentableItemInput>(
  item: T,
  options?: PresentOptions,
): T & {
  heroImageUrl: string | null;
  galleryImages: ReturnType<typeof getGalleryImages>;
} {
  const input = mediaInput(item);
  const presented = presentItem(item, options);
  return {
    ...presented,
    heroImageUrl: getHeroImage(input, options?.uiLocale),
    galleryImages: getGalleryImages(input, undefined, options?.uiLocale),
  };
}

export { itemWithMetadataInclude, itemDetailMetadataInclude };
