/**
 * Admin enumerator for pack storytelling ledgers (+ dig drafts without prose).
 * Les récits viennent du pack, qui les déclare (`catalog.hubHooks.listStories`,
 * ADR-050) ; ici, seulement le filtre de recherche.
 */
import "server-only";

import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import type { CataloguePackId } from "@/lib/admin/cataloguePackQueries";
import type { PackStoryRow } from "@/types/cataloguePackHooks";

export type { PackStoryRow, PackStorySource } from "@/types/cataloguePackHooks";

export function listPackStorytelling(
  packId: CataloguePackId | string,
  opts?: { q?: string | null },
): PackStoryRow[] {
  const pack = packId.trim();
  if (!pack) return [];

  const stories = cataloguePackServerHooks(pack).listStories?.() ?? [];
  const q = opts?.q?.trim().toLowerCase() || "";
  if (!q) return stories.map((story) => story.row);

  return stories
    .filter(({ row, searchText }) => {
      if (searchText?.includes(q)) return true;
      return (
        row.plainText.toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q) ||
        row.targets.sealed.some((s) => s.includes(q)) ||
        row.targets.prints.some((s) => s.toLowerCase().includes(q)) ||
        row.sources.some(
          (s) =>
            s.claim.toLowerCase().includes(q) ||
            s.url.toLowerCase().includes(q),
        )
      );
    })
    .map((story) => story.row);
}
