/**
 * Corps acceptés par l'écriture d'un objet : création, modification et
 * modification groupée partagent les mêmes champs.
 *
 * Les valeurs de vocabulaire (état, présence, motif, note de gradation…)
 * restent du texte ici : leurs lecteurs (`parseItemCondition`,
 * `commitAbsenceWrite`, `mergeItemGrade`) en connaissent les anciennes formes.
 */
import { z } from "zod";

import { FACE_IMAGE_FIELDS } from "@/core/collect/itemFaces";
import { requiredText } from "@/lib/http/requestBody";

const text = z.string().nullish();
const flag = z.boolean().nullish();
/** Centimes, ou montant saisi (`"12.50"`). */
const price = z.union([z.number(), z.string()]).nullish();

const ABSENCE_FIELDS = {
  presence: text,
  absenceReason: text,
  absenceSince: text,
  absenceRecipient: text,
  absenceSource: text,
  absenceCarrier: text,
  absenceTracking: text,
  absenceOrderRef: text,
  absenceOrderUrl: text,
  absenceNote: text,
  absencePriceCents: price,
  absenceExpectedAt: text,
};

/** Champs d'absence qu'une modification groupée pose sur chaque objet. */
export const ABSENCE_OVERLAY_KEYS = Object.keys(
  ABSENCE_FIELDS,
) as (keyof typeof ABSENCE_FIELDS)[];

const PURCHASE_FIELDS = {
  purchasePriceCents: price,
  purchasedAt: z.union([z.string(), z.number()]).nullish(),
};

const ITEM_FIELDS = {
  name: text,
  description: text,
  imageUrl: text,
  backgroundImageUrl: text,
  [FACE_IMAGE_FIELDS.back]: text,
  [FACE_IMAGE_FIELDS.spine]: text,
  [FACE_IMAGE_FIELDS.top]: text,
  [FACE_IMAGE_FIELDS.end]: text,
  shinyEdition: flag,
  barcode: text,
  variant: text,
  condition: text,
  ...PURCHASE_FIELDS,
  ...ABSENCE_FIELDS,
  /** Ancien prêt, lu comme une absence. */
  loanedTo: text,
  loanedAt: text,
  gradeStatus: text,
  gradeHouse: text,
  gradeLabel: text,
  gradeCertNo: text,
  gradedAt: text,
};

export const createItemBody = z.object({
  ...ITEM_FIELDS,
  shelfId: requiredText("Shelf ID is required"),
  printKey: text,
  setCode: text,
  language: text,
  kind: text,
  skuKey: text,
  skuName: text,
  skuLanguage: text,
  catalogueKind: text,
  fetchMetadata: flag,
  /** Aperçu du scan, filtré par `asSeedableMetadataPreview`. */
  metadataPreview: z.unknown().optional(),
});

/** Un champ absent n'est pas touché. `id` peut aussi venir de l'adresse. */
export const updateItemBody = z.object({
  ...ITEM_FIELDS,
  id: text,
  shelfId: text,
  currentShelfId: text,
  coverMode: text,
  refreshMetadata: flag,
  lookupQuery: text,
});

/** Présence et achat seulement ; un champ absent n'est pas touché. */
export const itemLifecycleFields = z.object({
  ...ABSENCE_FIELDS,
  ...PURCHASE_FIELDS,
});
