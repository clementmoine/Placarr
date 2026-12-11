import { z } from "zod";

import { ITEM_PRESENCES } from "@/core/collect/itemAbsence";
import { GRADE_STATUSES } from "@/core/collect/itemGrade";
import { Condition } from "@/generated/prisma/browser";
import { isServedLocalPath } from "@/lib/media/servedLocalPaths";
import { isUrl } from "@/lib/shared/isUrl";

type Translate = (key: string) => string;

/**
 * Une image du formulaire : un fichier choisi, une URL, un chemin que l'app
 * sert ou une image en ligne `data:`. Tous les chemins servis, pas seulement
 * `/uploads/` : une carte d'un pack local vit sous `/assets/`, et la refuser
 * faisait échouer tout le formulaire depuis un onglet caché — Enregistrer
 * semblait inerte.
 */
function imageField(t: Translate) {
  return z
    .any()
    .refine(
      (url) =>
        url == null ||
        url instanceof File ||
        (typeof url === "string" && isServedLocalPath(url)) ||
        isUrl(url) ||
        /^data:image\/[a-zA-Z+]+;base64,[^\s]+$/.test(url),
      t("items.invalidImage"),
    )
    .optional();
}

/** Le schéma du formulaire d'objet ; les messages passent par `t`. */
export function itemFormSchema(t: Translate) {
  return z.object({
    shelfId: z.string().trim().min(1, t("items.shelfIdRequired")),

    name: z
      .string()
      .trim()
      .min(1, t("items.nameRequired"))
      .refine((value) => value.trim().length > 0, t("items.nameNotEmpty")),

    barcode: z.string().trim().optional(),

    /** Free text: the vocabulary belongs to the provider, not to a local enum. */
    variant: z.string().nullable().optional(),

    description: z.string().trim().optional(),

    condition: z.nativeEnum(Condition),

    presence: z.enum(ITEM_PRESENCES),
    absenceReason: z.string().trim().optional(),
    absenceSince: z.string().trim().optional(),
    absenceRecipient: z.string().trim().optional(),
    absenceSource: z.string().trim().optional(),
    absenceCarrier: z.string().trim().optional(),
    absenceTracking: z.string().trim().optional(),
    absenceOrderRef: z.string().trim().optional(),
    absenceOrderUrl: z.string().trim().optional(),
    absenceNote: z.string().trim().optional(),
    absencePrice: z.string().trim().optional(),
    absenceExpectedAt: z.string().trim().optional(),
    purchasePrice: z.string().trim().optional(),
    purchasedAt: z.string().trim().optional(),
    gradeStatus: z.enum(GRADE_STATUSES),
    gradeHouse: z.string().trim().optional(),
    gradeLabel: z.string().trim().optional(),
    gradeCertNo: z.string().trim().optional(),
    gradedAt: z.string().trim().optional(),

    imageUrl: imageField(t),
    /** Affiche policy — `auto` tracks ranking; `pinned` keeps an explicit pick. */
    coverMode: z.enum(["auto", "pinned"]).nullable().optional(),
    backgroundImageUrl: imageField(t),
    /** Dos / tranche du boîtier 3D — null = automatique. */
    backImageUrl: imageField(t),
    spineImageUrl: imageField(t),
    topImageUrl: imageField(t),
    endImageUrl: imageField(t),
    /** Édition brillante : brillant maison sur la face avant (`Item.faces`). */
    shinyEdition: z.boolean().optional(),
  });
}

export type ItemFormValues = z.infer<ReturnType<typeof itemFormSchema>>;

/** Ce qu'un scan ou un sélecteur pré-remplit dans le formulaire. */
type ItemFormPrefill = {
  name?: string;
  barcode?: string;
  imageUrl?: string | null;
  shelfId?: string;
};

/** Valeurs de départ du formulaire : l'étagère courante, puis le pré-remplissage. */
export function itemFormDefaults(
  shelfId: string,
  prefilled?: ItemFormPrefill,
): ItemFormValues {
  return {
    shelfId: prefilled?.shelfId || shelfId || "",
    name: prefilled?.name || "",
    imageUrl: prefilled?.imageUrl || null,
    coverMode: null,
    backgroundImageUrl: null,
    backImageUrl: null,
    spineImageUrl: null,
    topImageUrl: null,
    endImageUrl: null,
    shinyEdition: false,
    description: "",
    barcode: prefilled?.barcode || "",
    variant: null,
    condition: "used",
    presence: "owned",
    absenceReason: "",
    absenceSince: "",
    absenceRecipient: "",
    absenceSource: "",
    absenceCarrier: "",
    absenceTracking: "",
    absenceOrderRef: "",
    absenceOrderUrl: "",
    absenceNote: "",
    absencePrice: "",
    absenceExpectedAt: "",
    purchasePrice: "",
    purchasedAt: "",
    gradeStatus: "raw",
    gradeHouse: "",
    gradeLabel: "",
    gradeCertNo: "",
    gradedAt: "",
  };
}
