/**
 * Sync item cover / barcode / hero / display name after metadata persist.
 */
import type { Type } from "@/generated/prisma/browser";
import { prisma } from "@/lib/db/prisma";
import { localMediaFilePath } from "@/lib/media/localMediaPath";
import {
  readFileImageMetrics,
  isCoverResolutionAcceptable,
} from "@/core/enrich/media/imageMetrics";
import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import {
  attachmentPerceptualHash,
  perceptualHashForAsset,
} from "@/core/enrich/media/imageAssets";
import { PERCEPTUAL_DUPLICATE_MAX_DISTANCE } from "@/core/enrich/media/coverConsensus";
import { pickVisuallyMatchingCatalogCoverUrl } from "@/core/enrich/media/croppedCoverSync";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { resolveMetadataDisplayTitle } from "@/core/enrich/titles/refineCatalogDisplayTitle";
import {
  adoptItemNameFromMetadataIfPlaceholder,
  syncPrintItemIdentityFromMetadata,
} from "@/core/collect/adoptMetadataTitle";
import type { AttachmentImageMetrics } from "@/core/enrich/media/attachmentDisplayScore";
import type {
  MetadataAttachment,
  MetadataResult,
} from "@/types/metadataProvider";
import type { StoreItemContext } from "@/core/enrich/media/prepareMetadataGallery";
import { coverModeIsPinned, parseCoverMode } from "@/core/collect/coverMode";

export async function syncItemFieldsAfterMetadataStore(input: {
  itemId: string;
  item: StoreItemContext;
  metadata: MetadataResult;
  type: Type;
  name: string;
  croppedImageUrl: string | null;
  heroImageUrl: string | null;
  previousLocalCover: string | null;
  finalStorableAttachments: MetadataAttachment[];
  attachmentsForRanking: MetadataAttachment[];
  imageMetricsByUrl: Map<string, AttachmentImageMetrics | null>;
}): Promise<void> {
  const {
    itemId,
    item,
    metadata,
    type,
    name,
    croppedImageUrl,
    heroImageUrl,
    previousLocalCover,
    finalStorableAttachments,
    attachmentsForRanking,
    imageMetricsByUrl,
  } = input;

  if (item && croppedImageUrl && !coverModeIsPinned(item.coverMode)) {
    const previousMetadataImage = item.metadata?.imageUrl || null;
    const itemCoverStillInGallery = finalStorableAttachments.some(
      (attachment) => attachment.url === item.imageUrl,
    );
    const itemCoverMetrics = item.imageUrl?.startsWith("/uploads/")
      ? (imageMetricsByUrl.get(item.imageUrl) ??
        (await readFileImageMetrics(localMediaFilePath(item.imageUrl) ?? "")))
      : null;
    const itemCoverIsLowRes =
      Boolean(item.imageUrl) && !isCoverResolutionAcceptable(itemCoverMetrics);
    const userCoverSavedAfterEnrichment =
      item.updatedAt &&
      item.metadata?.lastFetched &&
      new Date(item.updatedAt).getTime() >
        new Date(item.metadata.lastFetched).getTime();
    const itemCoverIsUserAttachment = finalStorableAttachments.some(
      (attachment) =>
        attachment.source === "user" &&
        item.imageUrl &&
        urlsReferToSameLocalizedImage(attachment.url, item.imageUrl),
    );
    let visualCatalogMatchUrl: string | null = null;
    // Le jumeau visuel ramène un envoi de l'utilisateur sur l'image du
    // catalogue ; une couverture déjà choisie par le moteur suit son nouveau
    // choix (sinon elle se retrouve elle-même dans la galerie et y reste).
    // `auto` : l'Affiche suit le classement du moteur (`coverMode`).
    const engineOwnedCover = parseCoverMode(item.coverMode) === "auto";
    const itemCoverIsPreviousEngineChoice =
      engineOwnedCover ||
      (Boolean(item.imageUrl) && item.imageUrl === previousMetadataImage);
    if (
      item.imageUrl?.startsWith("/uploads/") &&
      !itemCoverIsPreviousEngineChoice
    ) {
      const pinHash = await perceptualHashForAsset(item.imageUrl);
      if (pinHash) {
        const candidates = await Promise.all(
          finalStorableAttachments.map(async (attachment) => ({
            url: attachment.url,
            type: attachment.type,
            source: attachment.source,
            hash: await attachmentPerceptualHash(attachment),
          })),
        );
        // Visual twin of catalog art — even a `source: user` UUID upload of the
        // same face (or a leftover bake of `/assets/…`) collapses onto the
        // catalog URL so refresh can keep upgrading pack faces.
        visualCatalogMatchUrl = pickVisuallyMatchingCatalogCoverUrl(
          pinHash,
          candidates,
          PERCEPTUAL_DUPLICATE_MAX_DISTANCE,
        );
      }
    }
    const shouldSyncItemCover =
      (!itemCoverIsUserAttachment || Boolean(visualCatalogMatchUrl)) &&
      (!item.imageUrl ||
        engineOwnedCover ||
        item.imageUrl === previousMetadataImage ||
        item.imageUrl === croppedImageUrl ||
        (itemCoverIsLowRes && !userCoverSavedAfterEnrichment) ||
        Boolean(visualCatalogMatchUrl) ||
        attachmentsForRanking.some(
          (attachment) =>
            attachment.source === "barcode" && attachment.url === item.imageUrl,
        ) ||
        (type === "musics" &&
          !itemCoverStillInGallery &&
          finalStorableAttachments.some(
            (attachment) => attachment.isCanonicalCoverSource,
          )));
    if (shouldSyncItemCover) {
      await prisma.item.update({
        where: { id: itemId },
        data: {
          imageUrl: visualCatalogMatchUrl ?? croppedImageUrl,
          // Écrite par le moteur : sans mode, l'horodatage la ferait passer
          // pour un choix de l'utilisateur (isHonoredUserCoverPin) et
          // bloquerait le classement (cartouche d'un jeu loose…).
          ...(parseCoverMode(item.coverMode) ? {} : { coverMode: "auto" }),
        },
      });
    }
  } else if (
    item?.imageUrl &&
    !croppedImageUrl &&
    parseCoverMode(item.coverMode) === "auto" &&
    !finalStorableAttachments.some(
      (attachment) => attachment.type === "cover" && !attachment.sharedWith,
    )
  ) {
    // Plus aucune couverture propre : l'Affiche du moteur ne garde pas une
    // image partagée par un autre numéro (ADR-042).
    await prisma.item.update({
      where: { id: itemId },
      data: { imageUrl: null },
    });
  } else if (item && previousLocalCover && !item.imageUrl) {
    await prisma.item.update({
      where: { id: itemId },
      data: { imageUrl: previousLocalCover },
    });
  }

  // Le code-barres de l'objet n'est jamais pris ici dans la fiche fusionnée :
  // un titre aligné n'atteste pas l'édition (ISBN allemand d'un manga cherché
  // par titre). Les codes des sources sont des candidats que
  // `core/collect/barcodeFill.ts` confirme ou non (ADR-032).
  const effectiveBarcode = normalizeProductBarcode(item?.barcode);

  if (item && heroImageUrl) {
    const previousHero = item.metadata?.heroImageUrl || null;
    const shouldSyncBackground =
      !item.backgroundImageUrl ||
      item.backgroundImageUrl === previousHero ||
      item.backgroundImageUrl === heroImageUrl;
    if (shouldSyncBackground) {
      await prisma.item.update({
        where: { id: itemId },
        data: { backgroundImageUrl: heroImageUrl },
      });
    }
  }

  // Fill item.name only when empty / barcode placeholder and a barcode is set.
  // Print shelves also adopt catalog title + printKey when the add was a code
  // (`TFC#001`) rather than a finished title.
  if (item) {
    const displayTitle = resolveMetadataDisplayTitle(
      metadata,
      effectiveBarcode,
    );
    await adoptItemNameFromMetadataIfPlaceholder({
      itemId,
      metadataTitle: displayTitle,
      itemName: item.name?.trim() || name.trim(),
      barcode: effectiveBarcode,
    });
    await syncPrintItemIdentityFromMetadata({
      itemId,
      shelfType: type,
      itemName: item.name?.trim() || name.trim(),
      metadataTitle: displayTitle,
      metadataPrintKey: metadata.externalIds?.printKey,
    });
  }
}
