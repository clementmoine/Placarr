/**
 * Création d'un objet (POST /api/items) : nom, clé de tirage, langue, scellé,
 * achat, absence et cote déduits du corps ; étagère vérifiée ; images
 * rapatriées ; événements de présence écrits ; aperçu du scan semé puis
 * enrichissement lancé. Rend l'objet tel que la route le présente, ou la
 * réponse d'erreur (400, 403, 404).
 */
import type { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { NextResponse } from "next/server";
import { normalizeApostrophes } from "@/lib/text/fold";
import { downloadRemoteImage, storeMetadata } from "@/core/enrich/storage";
import { itemDetailMetadataInclude } from "@/core/collect/present";
import { asSeedableMetadataPreview } from "@/core/collect/seedMetadataPreview";
import { allocateUniqueItemSlug } from "@/lib/routing/itemSlug";
import { buildBarcodePlaceholderItemName } from "@/core/collect/placeholderName";
import { resolveItemMetadataLookupQuery } from "@/core/collect/metadataLookupQuery";
import {
  catalogueSetFromPrintKey,
  isPrintKey,
  parsePrintKey,
} from "@/core/identify/printKey";
import {
  lookupPrintCandidate,
  supportsPrintSearch,
} from "@/core/identify/printSearch";
import { isPrintKeyPlaceholderItemName } from "@/core/collect/adoptMetadataTitle";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { parseItemCondition } from "@/core/collect/condition";
import {
  buildPresenceEvent,
  commitAbsenceWrite,
  ownedAbsenceState,
  type ItemAbsenceFields,
} from "@/core/collect/itemAbsence";
import {
  mergeItemGrade,
  rawGradeState,
  type ItemGradeFields,
} from "@/core/collect/itemGrade";
import {
  defaultItemKind,
  isItemKind,
  sealedAcquisitionSnapshot,
  type ItemKind,
} from "@/core/collect/itemKind";
import { createItemBody } from "@/core/collect/itemWriteBody";
import { startItemMetadataRefresh } from "@/core/collect/jobs/scheduleMetadataRefresh";
import { createLog } from "@/lib/log";
import { loadShelfForNewItems } from "@/lib/collect/shelfForNewItems";
import { presenceEventRow } from "@/lib/collect/presenceEventRow";
import { editedItemFaces } from "@/lib/collect/editedItemFaces";

const itemsLog = createLog("Items");

type CreateItemBody = z.infer<typeof createItemBody>;

export async function createItemFromBody(
  body: CreateItemBody,
  user: { id: string; role?: string | null },
) {
  const {
    shelfId,
    name,
    description,
    imageUrl,
    backgroundImageUrl,
    barcode,
    printKey: rawPrintKey,
    setCode: rawSetCode,
    variant: rawVariant,
    language: rawLanguage,
    condition,
    fetchMetadata = true,
    metadataPreview,
    kind: rawKind,
    skuKey: rawSkuKey,
    skuName: rawSkuName,
    skuLanguage: rawSkuLanguage,
    purchasePriceCents: rawPurchasePriceCents,
    purchasedAt: rawPurchasedAt,
    catalogueKind: rawCatalogueKind,
    loanedTo: rawLoanedTo,
    loanedAt: rawLoanedAt,
    presence: rawPresence,
    absenceReason: rawAbsenceReason,
    absenceSince: rawAbsenceSince,
    absenceRecipient: rawAbsenceRecipient,
    absenceSource: rawAbsenceSource,
    absenceCarrier: rawAbsenceCarrier,
    absenceTracking: rawAbsenceTracking,
    absenceOrderRef: rawAbsenceOrderRef,
    absenceOrderUrl: rawAbsenceOrderUrl,
    absenceNote: rawAbsenceNote,
    absencePriceCents: rawAbsencePriceCents,
    absenceExpectedAt: rawAbsenceExpectedAt,
    gradeStatus: rawGradeStatus,
    gradeHouse: rawGradeHouse,
    gradeLabel: rawGradeLabel,
    gradeCertNo: rawGradeCertNo,
    gradedAt: rawGradedAt,
  } = body;

  const resolvedCondition = parseItemCondition(condition, "used");
  if (resolvedCondition == null) {
    return NextResponse.json(
      { error: "Invalid item condition" },
      { status: 400 },
    );
  }

  const normalizedBarcode = normalizeProductBarcode(barcode ?? null);
  // Cards are anchored by their printing rather than a barcode. Store only
  // a key that parses: an unusable one would never resolve again, and would
  // be indistinguishable from a real anchor at read time.
  let printKey =
    rawPrintKey && parsePrintKey(rawPrintKey)
      ? rawPrintKey.trim().toLowerCase()
      : null;
  // Free text on purpose: the vocabulary is the provider's, not ours. It is
  // validated against the metadata's declared options at read time, so an
  // unknown value degrades to "no variant" rather than being rejected here.
  const variant = rawVariant?.trim() || null;
  /*
    La langue de **cet exemplaire**, pas du tirage : une clé vaut pour
    toutes les localisations d'une carte, et sans cette colonne l'Inari
    française et l'イナリ japonaise étaient le même objet. Code court en
    minuscules, comme les sources le donnent ; absent = inconnu, jamais
    « la langue par défaut ».
  */
  const language = rawLanguage?.trim().toLowerCase() || null;
  const skuName = rawSkuName?.trim() || null;
  const skuKey = rawSkuKey?.trim() || null;
  let resolvedName = name?.trim() ?? "";
  if (!resolvedName) {
    if (normalizedBarcode) {
      resolvedName = buildBarcodePlaceholderItemName(normalizedBarcode);
    } else if (skuName || skuKey) {
      resolvedName = skuName || skuKey!;
    } else {
      return NextResponse.json(
        { error: "Name, barcode, or sealed SKU is required" },
        { status: 400 },
      );
    }
  }
  // Scan used to send only `name: "naruto:ns-0003"` — recover the key so
  // local catalogue enrich can resolve (adapters are printKey-gated).
  if (!printKey && isPrintKey(resolvedName)) {
    printKey = resolvedName.trim().toLowerCase();
  }

  const shelf = await loadShelfForNewItems(shelfId, user);
  if (shelf instanceof NextResponse) return shelf;
  const resolvedShelfId = shelf.id;

  // Catalogue title immediately when the body still carries the printKey
  // as a placeholder name (scan tray) — same as batch resolve / PrintPicker.
  if (printKey && supportsPrintSearch(shelf.type)) {
    try {
      const hit = await lookupPrintCandidate(printKey, shelf.type, {
        language: language ?? undefined,
      });
      const title = hit?.title?.trim();
      if (title && isPrintKeyPlaceholderItemName(resolvedName, printKey)) {
        resolvedName = title;
      }
    } catch (error) {
      itemsLog.warn(`print title lookup failed for ${printKey}:`, error);
    }
  }

  /*
    Extension checklist. Prefer body; else the set segment of a set-scoped
    printKey (`naruto:s3-ta0074`, `lorcana:1-106`). Legacy family-as-set
    keys (`naruto:ni-0049`) yield null — set is not the series.
  */
  const setCode =
    rawSetCode?.trim().toLowerCase() || catalogueSetFromPrintKey(printKey);

  const skuLanguage = rawSkuLanguage?.trim().toLowerCase() || language;
  const catalogueKind = rawCatalogueKind?.trim() || null;
  const purchasePriceCents = (() => {
    if (
      typeof rawPurchasePriceCents === "number" &&
      Number.isFinite(rawPurchasePriceCents) &&
      rawPurchasePriceCents >= 0
    ) {
      return Math.round(rawPurchasePriceCents);
    }
    if (typeof rawPurchasePriceCents === "string") {
      const n = Number(rawPurchasePriceCents.trim());
      if (Number.isFinite(n) && n >= 0) return Math.round(n);
    }
    return null;
  })();
  const purchasedAt = (() => {
    if (rawPurchasedAt == null || rawPurchasedAt === "") return null;
    const d = new Date(rawPurchasedAt);
    return Number.isNaN(d.getTime()) ? null : d;
  })();
  const kind: ItemKind = defaultItemKind({
    printKey,
    skuKey,
    kind: isItemKind(rawKind) ? rawKind : null,
  });
  resolvedName = normalizeApostrophes(resolvedName);

  let localImageUrl = imageUrl;
  let localBackgroundImageUrl = backgroundImageUrl;

  // No automatic crop: it rewrote the stored URL to a derived `_edited` file,
  // which detached the cover from its gallery attachment (losing source and
  // region) and could never be undone. Framing is the collector's call.
  if (imageUrl) {
    localImageUrl = await downloadRemoteImage(imageUrl, {
      budgetMs: 8_000,
    });
  }
  if (backgroundImageUrl) {
    localBackgroundImageUrl = await downloadRemoteImage(backgroundImageUrl, {
      budgetMs: 8_000,
    });
  }

  const faces = (await editedItemFaces({}, body)) ?? {};

  const itemSlug = await allocateUniqueItemSlug(resolvedShelfId, resolvedName, {
    print: { printKey, variant, language, setCode },
  });

  const committed = commitAbsenceWrite(null, {
    loanedTo: rawLoanedTo,
    loanedAt: rawLoanedAt,
    presence: rawPresence,
    absenceReason: rawAbsenceReason,
    absenceSince: rawAbsenceSince,
    absenceRecipient: rawAbsenceRecipient,
    absenceSource: rawAbsenceSource,
    absenceCarrier: rawAbsenceCarrier,
    absenceTracking: rawAbsenceTracking,
    absenceOrderRef: rawAbsenceOrderRef,
    absenceOrderUrl: rawAbsenceOrderUrl,
    absenceNote: rawAbsenceNote,
    absencePriceCents: rawAbsencePriceCents,
    absenceExpectedAt: rawAbsenceExpectedAt,
  }) ?? { fields: ownedAbsenceState(), event: null };
  const absence: ItemAbsenceFields = committed.fields;

  const grade: ItemGradeFields =
    mergeItemGrade(null, {
      gradeStatus: rawGradeStatus,
      gradeHouse: rawGradeHouse,
      gradeLabel: rawGradeLabel,
      gradeCertNo: rawGradeCertNo,
      gradedAt: rawGradedAt,
    }) ?? rawGradeState();

  const sealedSnapshot = skuKey
    ? sealedAcquisitionSnapshot({
        skuKey,
        skuName: skuName || resolvedName,
        skuLanguage,
        purchasePriceCents,
        purchasedAt,
        imageUrl: localImageUrl ?? null,
        catalogueKind,
      })
    : null;

  const acquiredEvent = buildPresenceEvent({
    from: "owned",
    to: "owned",
    kind: "acquired",
    at: purchasedAt ?? undefined,
    extraSnapshot: sealedSnapshot,
  });

  const departedEvent = committed.event;

  const item = await prisma.item.create({
    data: {
      shelfId: resolvedShelfId,
      name: resolvedName,
      slug: itemSlug,
      description,
      imageUrl: localImageUrl,
      backgroundImageUrl: localBackgroundImageUrl,
      faces,
      barcode: normalizedBarcode ?? barcode,
      printKey,
      setCode,
      variant,
      language,
      condition: resolvedCondition,
      kind,
      skuKey,
      skuName: skuName || (skuKey ? resolvedName : null),
      skuLanguage: skuKey ? skuLanguage : null,
      purchasePriceCents,
      purchasedAt,
      ...absence,
      ...grade,
      userId: user.id,
    },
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

  const writePresenceEvent = async (
    event: NonNullable<typeof acquiredEvent>,
  ) => {
    await prisma.itemPresenceEvent.create({
      data: presenceEventRow(item.id, event),
    });
  };

  await writePresenceEvent(acquiredEvent);
  if (departedEvent) await writePresenceEvent(departedEvent);
  if (grade.gradeStatus !== "raw") {
    await writePresenceEvent(
      buildPresenceEvent({
        from: absence.presence,
        to: absence.presence,
        kind:
          grade.gradeStatus === "submitted"
            ? "grade_submitted"
            : "grade_updated",
        at: grade.gradedAt ?? undefined,
        extraSnapshot: {
          gradeStatus: grade.gradeStatus,
          gradeHouse: grade.gradeHouse,
          gradeLabel: grade.gradeLabel,
          gradeCertNo: grade.gradeCertNo,
          gradedAt: grade.gradedAt?.toISOString() ?? null,
        },
      }),
    );
  }

  // Scan/modal already fetched a rich preview — seed it so the item page
  // is not empty while the background worker deepens enrichment.
  const seedPreview = asSeedableMetadataPreview(metadataPreview);
  if (seedPreview) {
    try {
      await storeMetadata(item.id, seedPreview, shelf.type, resolvedName, {
        deferImageLocalization: true,
        skipDeferredLocalizationSchedule: true,
      });
    } catch (error) {
      itemsLog.error(`Failed to seed metadata preview for ${item.id}:`, error);
    }
  }

  if (fetchMetadata) {
    await startItemMetadataRefresh({
      itemId: item.id,
      lookupQuery: resolveItemMetadataLookupQuery({
        name: resolvedName,
        barcode: normalizedBarcode ?? barcode,
      }),
      shelfType: shelf.type,
      barcode: normalizedBarcode ?? barcode,
      shelfName: shelf.name,
      bypassMetadataCache: false,
      forceRefresh: true,
    });
  }

  const itemForResponse = seedPreview
    ? await prisma.item.findUnique({
        where: { id: item.id },
        include: {
          shelf: true,
          metadata: itemDetailMetadataInclude,
        },
      })
    : item;

  return itemForResponse ?? item;
}
