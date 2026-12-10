/**
 * Relevé des images de couverture / galerie dont la nature reste inconnue,
 * par source : ce que la source dit peut-être (rôle, titre) sans qu'on le
 * lise. Lu par `pnpm images:audit` (lecture seule) après la première Sync
 * d'une source — voir le skill `add-provider` et `docs/image_roles.md`.
 */
import {
  resolveAttachmentDisplayKind,
  type AttachmentLabelInput,
} from "@/core/enrich/media/attachmentDisplayLabels";

export interface ImageRoleAuditRow {
  source: string;
  total: number;
  unknown: number;
  /** Rôle et titre (chiffres masqués) des images inconnues, les plus fréquents d'abord. */
  labels: { label: string; count: number }[];
}

export function auditImageRoles(
  attachments: readonly AttachmentLabelInput[],
  maxLabels = 8,
): ImageRoleAuditRow[] {
  const bySource = new Map<
    string,
    { total: number; unknown: number; labels: Map<string, number> }
  >();
  for (const attachment of attachments) {
    const source = attachment.source ?? "∅";
    const row = bySource.get(source) ?? {
      total: 0,
      unknown: 0,
      labels: new Map<string, number>(),
    };
    row.total += 1;
    if (resolveAttachmentDisplayKind(attachment) === "image") {
      row.unknown += 1;
      const title = (attachment.title ?? "∅").replace(/\d+/g, "#").slice(0, 60);
      const label = `${attachment.role ?? "∅"} :: ${title}`;
      row.labels.set(label, (row.labels.get(label) ?? 0) + 1);
    }
    bySource.set(source, row);
  }
  return [...bySource]
    .filter(([, row]) => row.unknown > 0)
    .map(([source, row]) => ({
      source,
      total: row.total,
      unknown: row.unknown,
      labels: [...row.labels]
        .sort((a, b) => b[1] - a[1])
        .slice(0, maxLabels)
        .map(([label, count]) => ({ label, count })),
    }))
    .sort((a, b) => b.unknown - a.unknown || a.source.localeCompare(b.source));
}
