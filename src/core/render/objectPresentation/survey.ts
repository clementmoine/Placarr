/**
 * Outils du relevé du moteur de présentation (ADR-048), partagés par la table
 * de tests et `scripts/surveyObjectPresentation.ts` : d'une ligne stockée
 * d'objet, ce que la miniature et la fiche en montrent (`describeObject`),
 * avec les données que chacune reçoit.
 */
import {
  itemListMetadataInclude,
  presentItemFromStorage,
} from "@/core/collect/present";
import { regionOrderForUiLocale } from "@/core/locale/preference";
import {
  describeObject,
  presentedSupport,
  tileView,
  type FailedRenders,
  type ObjectDescription,
  type ObjectInput,
} from "@/core/render/objectPresentation/describeObject";
import type { SupportKind } from "@/core/render/objectPresentation/supports";

export const SURVEY_UI_LOCALE = "fr" as const;

/** Ligne `Item` lue par Prisma, avec sa `metadata` incluse. */
export type StoredRow = Record<string, unknown> & {
  metadata?: Record<string, unknown> | null;
};

export type ShelfContext = {
  type: string;
  name: string;
  cardFormat: string | null;
};

/** Ce qu'un écran montre : le support et l'image de chaque face (`null` = dessinée ou absente). */
export type ShownObject = {
  support: SupportKind;
  front: string | null;
  back: string | null;
  spine: string | null;
  /** Tranche haute d'une cartouche (étiquette ou photo). */
  end: string | null;
};

export type SurveyedPair = { tile: ShownObject; fiche: ShownObject };

/** La miniature d'une description : sa face avant seule (ADR-033). */
export function shownOnTile(description: ObjectDescription): ShownObject {
  const tile = tileView(description);
  return { ...tile, back: null, spine: null, end: null };
}

/** La fiche d'une description, une fois les rendus tombés en erreur retirés. */
export function shownOnFiche(
  description: ObjectDescription,
  failed: FailedRenders = {},
): ShownObject {
  const support = presentedSupport(description, failed);
  const { faces } = description;
  if (support !== description.support)
    return support === "flat"
      ? { support, front: description.flat, back: null, spine: null, end: null }
      : { support, front: null, back: null, spine: null, end: null };
  return {
    support,
    front: support === "flat" ? description.flat : faces.front.url,
    back: faces.back?.url ?? null,
    spine: faces.spine?.url ?? null,
    end: faces.end?.url ?? null,
  };
}

const GRID_ATTACHMENTS = itemListMetadataInclude.select.attachments;
const GRID_ATTACHMENT_TYPES: readonly string[] = GRID_ATTACHMENTS.where.type.in;

function pick(
  source: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(
    keys.filter((key) => key in source).map((key) => [key, source[key]]),
  );
}

/**
 * La ligne que lit la grille (`itemListMetadataInclude`), tirée de celle de la
 * fiche : métadonnées réduites, pièces jointes de couverture seulement, dans
 * le même ordre.
 */
export function gridRowFromDetail(detailRow: StoredRow): StoredRow {
  const metadata = detailRow.metadata;
  if (!metadata) return detailRow;
  const metadataKeys = Object.keys(itemListMetadataInclude.select).filter(
    (key) => key !== "attachments",
  );
  const attachmentKeys = Object.keys(GRID_ATTACHMENTS.select);
  const attachments = (
    (metadata.attachments as Record<string, unknown>[] | undefined) ?? []
  )
    .filter((attachment) =>
      GRID_ATTACHMENT_TYPES.includes(String(attachment.type)),
    )
    .map((attachment) => pick(attachment, attachmentKeys));
  return {
    ...detailRow,
    metadata: { ...pick(metadata, metadataKeys), attachments },
  };
}

/** Les mêmes lignes, pièces jointes lues dans l'ordre inverse. */
export function reverseAttachments(row: StoredRow): StoredRow {
  const attachments = row.metadata?.attachments as unknown[] | undefined;
  if (!attachments) return row;
  return {
    ...row,
    metadata: { ...row.metadata, attachments: [...attachments].reverse() },
  };
}

type Presented = Record<string, unknown> & {
  imageUrl?: string | null;
  condition?: string | null;
  coverFaceFit?: "label" | "photo";
  coverCartridgeKey?: string | null;
  coverIsDisc?: boolean;
  metadata?: { platformKey?: string | null } | null;
};

function present(row: StoredRow, shelf: ShelfContext): Presented {
  return presentItemFromStorage(
    { ...row, shelf } as unknown as Parameters<
      typeof presentItemFromStorage
    >[0],
    { uiLocale: SURVEY_UI_LOCALE },
  ) as unknown as Presented;
}

/** Ce que montrent la miniature (ligne de grille) et la fiche (ligne de fiche). */
export function surveyObject(
  shelf: ShelfContext,
  gridRow: StoredRow,
  detailRow: StoredRow,
): SurveyedPair {
  const grid = present(gridRow, shelf);
  const detail = present(detailRow, shelf);
  const tile = describeObject({
    item: {
      condition: grid.condition,
      coverFaceFit: grid.coverFaceFit,
      coverCartridgeKey: grid.coverCartridgeKey,
      coverIsDisc: grid.coverIsDisc,
      metadata: { platformKey: grid.metadata?.platformKey },
    },
    shelf,
    coverImage: grid.imageUrl ?? null,
  });
  const fiche = describeObject({
    item: detail as ObjectInput["item"],
    shelf,
    coverImage: detail.imageUrl ?? null,
    preferredRegion: regionOrderForUiLocale(SURVEY_UI_LOCALE)[0] ?? null,
  });
  return { tile: shownOnTile(tile), fiche: shownOnFiche(fiche) };
}

/**
 * Écart entre la miniature et la fiche. Une miniature à plat d'un objet que la
 * fiche montre en 3D est la règle de l'ADR-033 (tuile = affiche, fiche = vue
 * 3D) tant que la face avant est la même image ; tout le reste est un écart.
 */
export function gapKind({ tile, fiche }: SurveyedPair): string | null {
  const sameFront = tile.front === fiche.front;
  if (tile.support === fiche.support)
    return sameFront
      ? null
      : `même support (${tile.support}), face avant différente`;
  const expected3d =
    tile.support === "flat" &&
    (fiche.support === "case" || fiche.support === "book");
  if (expected3d && sameFront) return null;
  return `support ${tile.support} → ${fiche.support}${sameFront ? "" : ", face avant différente"}`;
}

/** Les faces qui changent entre deux relevés du même objet. */
export function changedFaces(a: SurveyedPair, b: SurveyedPair): string[] {
  const changes: string[] = [];
  for (const screen of ["tile", "fiche"] as const)
    for (const key of ["support", "front", "back", "spine", "end"] as const)
      if (a[screen][key] !== b[screen][key])
        changes.push(`${screen === "tile" ? "miniature" : "fiche"}.${key}`);
  return changes;
}
