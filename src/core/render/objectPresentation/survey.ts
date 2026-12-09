/**
 * Outils du relevé de l'étape 0 (ADR-048), partagés par la table de tests et
 * `scripts/surveyObjectPresentation.ts` : d'une ligne stockée d'objet, ce que
 * la miniature et la fiche en montrent, avec les données que chacune reçoit.
 */
import {
  itemListMetadataInclude,
  presentItemFromStorage,
} from "@/core/collect/present";
import { regionOrderForUiLocale } from "@/core/locale/preference";
import {
  decideFicheObject,
  decideTileObject,
  type ShownObject,
} from "@/core/render/objectPresentation/currentDecisions";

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

export type SurveyedPair = { tile: ShownObject; fiche: ShownObject };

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
  const tile = decideTileObject({
    imageUrl: grid.imageUrl ?? null,
    condition: grid.condition,
    shelfType: shelf.type,
    shelfName: shelf.name,
    platformKey: grid.metadata?.platformKey,
    coverFaceFit: grid.coverFaceFit,
    coverCartridgeKey: grid.coverCartridgeKey,
    coverIsDisc: grid.coverIsDisc,
  });
  const fiche = decideFicheObject({
    item: detail as Parameters<typeof decideFicheObject>[0]["item"],
    shelf,
    coverImage: detail.imageUrl ?? null,
    preferredRegion: regionOrderForUiLocale(SURVEY_UI_LOCALE)[0] ?? null,
    foilMasked: false,
  });
  return { tile: tile.shown, fiche: fiche.shown };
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
