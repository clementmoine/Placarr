/**
 * Modification d'un objet (PATCH /api/items) : champs envoyés seulement,
 * images rapatriées, changement d'étagère (slug, métadonnées remises à
 * zéro), absence et cote avec leurs événements, puis enrichissement relancé
 * à la demande. Rend l'objet tel que la route le présente, ou la réponse
 * d'erreur (400, 403, 404).
 */
import type { z } from "zod";
import { Prisma } from "@/generated/prisma/browser";
import { prisma } from "@/lib/db/prisma";
import { NextResponse } from "next/server";
import { normalizeApostrophes } from "@/lib/text/fold";
import {
  downloadRemoteImage,
  syncCroppedCoverAttachment,
} from "@/core/enrich/storage";
import { resolveShelfId, resolveItemId } from "@/lib/routing/resolveIds";
import { allocateUniqueItemSlug } from "@/lib/routing/itemSlug";
import { resolveItemMetadataLookupQuery } from "@/core/collect/metadataLookupQuery";
import { parseItemCondition } from "@/core/collect/condition";
import {
  commitAbsenceWrite,
  parsePriceCents,
  type ItemAbsenceFields,
} from "@/core/collect/itemAbsence";
import { mergeItemGrade, type ItemGradeFields } from "@/core/collect/itemGrade";
import { updateItemBody } from "@/core/collect/itemWriteBody";
import {
  startItemMetadataRefresh,
  shelfMoveMetadataResetData,
} from "@/core/collect/jobs/scheduleMetadataRefresh";
import { editedItemFaces } from "@/lib/collect/editedItemFaces";
import type { ItemFaces } from "@/core/collect/itemFaces";
import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";
import { presenceEventRow } from "@/lib/collect/presenceEventRow";

type UpdateItemFields = Omit<
  z.infer<typeof updateItemBody>,
  "id" | "refreshMetadata" | "lookupQuery" | "currentShelfId"
>;

export async function updateItemFromBody(input: {
  requestId: string | null | undefined;
  sourceShelfId: string | null | undefined;
  raw: UpdateItemFields;
  refreshMetadata: boolean | null | undefined;
  lookupQuery: string | null | undefined;
  user: { id: string; role?: string | null };
}) {
  const { requestId, sourceShelfId, raw, refreshMetadata, lookupQuery, user } =
    input;
  if (!requestId) {
    return NextResponse.json({ error: "Item ID is required" }, { status: 400 });
  }

  const data: {
    name?: string;
    description?: string | null;
    imageUrl?: string | null;
    coverMode?: string | null;
    backgroundImageUrl?: string | null;
    faces?: ItemFaces;
    barcode?: string | null;
    variant?: string | null;
    condition?: NonNullable<ReturnType<typeof parseItemCondition>>;
    shelfId?: string;
    slug?: string;
    metadataId?: null;
    purchasePriceCents?: number | null;
    purchasedAt?: Date | null;
  } & Partial<ItemAbsenceFields> &
    Partial<ItemGradeFields> = {};

  if (typeof raw.name === "string") data.name = normalizeApostrophes(raw.name);
  if ("variant" in raw) {
    data.variant = raw.variant?.trim() || null;
  }
  if (raw.description !== undefined) data.description = raw.description;
  if (raw.imageUrl !== undefined) data.imageUrl = raw.imageUrl;
  if ("coverMode" in raw) {
    const mode = raw.coverMode?.trim().toLowerCase();
    if (mode === "auto" || mode === "pinned") {
      data.coverMode = mode;
    } else if (raw.coverMode === null) {
      data.coverMode = null;
    }
  }
  if (raw.backgroundImageUrl !== undefined) {
    data.backgroundImageUrl = raw.backgroundImageUrl;
  }
  if (raw.barcode !== undefined) data.barcode = raw.barcode;
  if ("condition" in raw) {
    const resolvedCondition = parseItemCondition(raw.condition);
    if (resolvedCondition == null) {
      return NextResponse.json(
        { error: "Invalid item condition" },
        { status: 400 },
      );
    }
    data.condition = resolvedCondition;
  }
  if ("purchasePriceCents" in raw) {
    data.purchasePriceCents = parsePriceCents(raw.purchasePriceCents);
  }
  if ("purchasedAt" in raw) {
    if (raw.purchasedAt == null || raw.purchasedAt === "") {
      data.purchasedAt = null;
    } else {
      const d = new Date(raw.purchasedAt);
      data.purchasedAt = Number.isNaN(d.getTime()) ? null : d;
    }
  }
  // Grade patch applied after load (needs current fields) — see below.
  if (typeof raw.shelfId === "string") {
    data.shelfId = await resolveShelfId(raw.shelfId, user.id);
  }

  const resolvedId = await resolveItemId(requestId, sourceShelfId, user.id);

  // Check if item exists and user has permission to update it
  const item = await prisma.item.findUnique({
    where: { id: resolvedId },
    select: {
      userId: true,
      faces: true,
      presence: true,
      absenceReason: true,
      absenceSince: true,
      absenceRecipient: true,
      absenceSource: true,
      absenceCarrier: true,
      absenceTracking: true,
      absenceOrderRef: true,
      absenceOrderUrl: true,
      absenceNote: true,
      absencePriceCents: true,
      absenceExpectedAt: true,
      gradeStatus: true,
      gradeHouse: true,
      gradeLabel: true,
      gradeCertNo: true,
      gradedAt: true,
      shelfId: true,
      metadataId: true,
      name: true,
      printKey: true,
      variant: true,
      language: true,
      setCode: true,
      barcode: true,
      imageUrl: true,
      backgroundImageUrl: true,
      shelf: { select: { type: true, name: true } },
    },
  });

  if (!item) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }

  // Only allow if user is admin or the item owner
  if (!canWriteOwnedRow(user, item.userId)) {
    return NextResponse.json(
      { error: "You don't have permission to update this item" },
      { status: 403 },
    );
  }

  const shelfChanged =
    typeof data.shelfId === "string" && data.shelfId !== item.shelfId;
  // The modal always sends the name back: only a real rename moves the
  // slug, or every save rewrote the URL under the open page.
  const nameChanged = typeof data.name === "string" && data.name !== item.name;

  if (nameChanged || shelfChanged) {
    data.slug = await allocateUniqueItemSlug(
      typeof data.shelfId === "string" ? data.shelfId : item.shelfId,
      typeof data.name === "string" ? data.name : item.name,
      {
        excludeItemId: resolvedId,
        // Same identity as on create: a print keeps its print slug.
        print: {
          printKey: item.printKey,
          variant:
            "variant" in data ? (data.variant as string | null) : item.variant,
          language: item.language,
          setCode: item.setCode,
        },
      },
    );
  }

  if (shelfChanged) {
    Object.assign(data, shelfMoveMetadataResetData(item, data));
  }

  if (data.imageUrl) {
    const previousImageUrl = item.imageUrl;
    const selectedImageUrl =
      typeof data.imageUrl === "string" ? data.imageUrl : null;
    // Affiche Enregistrer: don't block the modal on stacked Flare unlocks.
    data.imageUrl = await downloadRemoteImage(data.imageUrl, {
      budgetMs: 8_000,
    });
    // Always sync — even when the URL is unchanged — so a source=user pin
    // realigns to the cover the collector just confirmed (e.g. re-selecting
    // the stored marketplace pin while display was stuck on another image).
    if (data.imageUrl && item.metadataId) {
      const synced = await syncCroppedCoverAttachment(
        item.metadataId,
        data.imageUrl,
        previousImageUrl,
        selectedImageUrl,
      );
      if (synced.preferredImageUrl) {
        data.imageUrl = synced.preferredImageUrl;
      }
    }
  }
  if (data.backgroundImageUrl) {
    data.backgroundImageUrl = await downloadRemoteImage(
      data.backgroundImageUrl,
      { budgetMs: 8_000 },
    );
  }
  // Faces posées dans l'édition : null = retour au choix automatique.
  const editedFaces = await editedItemFaces(item.faces, raw);
  if (editedFaces) data.faces = editedFaces;

  const gradePatch = mergeItemGrade(item, {
    gradeStatus: raw.gradeStatus,
    gradeHouse: raw.gradeHouse,
    gradeLabel: raw.gradeLabel,
    gradeCertNo: raw.gradeCertNo,
    gradedAt: raw.gradedAt,
  });
  if (gradePatch) {
    Object.assign(data, gradePatch);
  }

  const absenceWrite = commitAbsenceWrite(item, raw);
  if (absenceWrite) {
    Object.assign(data, absenceWrite.fields);
  }
  const presenceEvent = absenceWrite?.event ?? null;

  const gradeChanged =
    gradePatch != null &&
    (gradePatch.gradeStatus !== item.gradeStatus ||
      gradePatch.gradeHouse !== item.gradeHouse ||
      gradePatch.gradeLabel !== item.gradeLabel ||
      gradePatch.gradeCertNo !== item.gradeCertNo);

  const updatedItem = await prisma.item.update({
    where: { id: resolvedId },
    data,
    include: {
      shelf: true,
      metadata: {
        include: {
          attachments: true,
          authors: true,
          publishers: true,
        },
      },
    },
  });

  if (presenceEvent) {
    await prisma.itemPresenceEvent.create({
      data: presenceEventRow(updatedItem.id, presenceEvent),
    });
  }

  if (gradeChanged && gradePatch) {
    await prisma.itemPresenceEvent.create({
      data: {
        itemId: updatedItem.id,
        at: gradePatch.gradedAt ?? new Date(),
        fromPresence: updatedItem.presence,
        toPresence: updatedItem.presence,
        reason: null,
        kind:
          gradePatch.gradeStatus === "submitted"
            ? "grade_submitted"
            : "grade_updated",
        snapshot: {
          gradeStatus: gradePatch.gradeStatus,
          gradeHouse: gradePatch.gradeHouse,
          gradeLabel: gradePatch.gradeLabel,
          gradeCertNo: gradePatch.gradeCertNo,
          gradedAt: gradePatch.gradedAt?.toISOString() ?? null,
        } as Prisma.InputJsonValue,
      },
    });
  }

  if (typeof data.name === "string" && updatedItem.metadataId) {
    await prisma.metadata.update({
      where: { id: updatedItem.metadataId },
      data: { title: data.name },
    });
    if (updatedItem.metadata) {
      updatedItem.metadata.title = data.name;
    }
  }

  if (refreshMetadata || shelfChanged) {
    const metadataLookupQuery = resolveItemMetadataLookupQuery({
      name: updatedItem.name,
      barcode: updatedItem.barcode,
      metadataTitle: updatedItem.metadata?.title,
      explicitQuery: lookupQuery?.trim(),
    });

    const metadataRefreshStartedAt = (
      await startItemMetadataRefresh({
        itemId: updatedItem.id,
        lookupQuery: metadataLookupQuery,
        shelfType: updatedItem.shelf.type,
        barcode: shelfChanged
          ? updatedItem.barcode || undefined
          : lookupQuery
            ? undefined
            : updatedItem.barcode || undefined,
        shelfName: updatedItem.shelf.name,
        clearRemoteCover: Boolean(
          updatedItem.imageUrl && updatedItem.imageUrl.startsWith("http"),
        ),
      })
    ).startedAt;

    const itemWithRefreshFlag = await prisma.item.findUnique({
      where: { id: updatedItem.id },
      include: {
        shelf: true,
        metadata: {
          include: {
            attachments: true,
            authors: true,
            publishers: true,
          },
        },
      },
    });

    return {
      ...(itemWithRefreshFlag || updatedItem),
      metadataRefreshStartedAt,
    };
  }

  return updatedItem;
}
