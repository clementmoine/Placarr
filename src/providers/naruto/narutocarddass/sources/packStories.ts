/**
 * Récits du pack Carddass pour l'onglet Récits de l'admin : le registre
 * éditorial, plus les faits de fouille sur des scellés qui attendent encore
 * leur texte. Déclaré au hub par `catalog.hubHooks.listStories` (ADR-050).
 */
import { sanitizePublicCitationUrl } from "@/core/enrich/citations/publicCitationUrl";
import { storyBodyPlainText } from "@/core/enrich/storytelling/mentions";
import type { PackStoryRow } from "@/types/cataloguePackHooks";

import {
  narutoSealedDistributionCitation,
  narutoStoryFactsForSealedSlug,
} from "./digCitations";
import {
  listNarutoStorytellingEntries,
  storytellingSearchBlob,
  type StorytellingEntry,
} from "./storytelling";

function fromLedger(packId: string, entry: StorytellingEntry): PackStoryRow {
  return {
    packId,
    id: entry.id,
    status: "editorial",
    bodyFr: entry.bodyFr,
    plainText: storyBodyPlainText(entry.bodyFr),
    targets: entry.targets,
    sources: entry.sources.map((s) => ({ claim: s.claim, url: s.url })),
  };
}

/** Dig sealed stories that are not yet covered by an editorial target. */
function carddassDraftRows(packId: string): PackStoryRow[] {
  const editorialSlugs = new Set(
    listNarutoStorytellingEntries().flatMap((e) => e.targets.sealed),
  );
  const candidates = [
    "pack-decouverte",
    "tin-box",
    "tin-box-hobby",
    "booster-s28",
    "booster-s28-en",
    "duopack-s28",
    "display-s28-fr",
    "starter-detruire-konoha",
    "starter-sceller-le-malefice",
    "starter-la-quete",
    "starter-un-nouveau-depart",
    "booster-s3-es",
    "starter-il-fascino-del-male",
    "booster-s6-it",
    "booster-s7-it",
    "booster-tp3",
    "booster-s5-en",
  ];
  const out: PackStoryRow[] = [];
  for (const slug of candidates) {
    if (editorialSlugs.has(slug)) continue;
    const dig = narutoStoryFactsForSealedSlug(slug)[0];
    const dist = narutoSealedDistributionCitation(slug);
    const url =
      sanitizePublicCitationUrl(dig?.url) ??
      sanitizePublicCitationUrl(dist?.url);
    const claim = dig?.value?.trim() || dist?.label?.trim() || "";
    if (!url || !claim) continue;
    // Skip if dig value already looks like a long editorial (shouldn't).
    out.push({
      packId,
      id: `draft-sealed-${slug}`,
      status: "draft",
      bodyFr: claim,
      plainText: claim,
      targets: { sealed: [slug], prints: [] },
      sources: [{ claim, url }],
    });
  }
  return out;
}

export function listCarddassPackStories(
  packId: string,
): Array<{ row: PackStoryRow; searchText?: string }> {
  return [
    ...listNarutoStorytellingEntries().map((entry) => ({
      row: fromLedger(packId, entry),
      searchText: storytellingSearchBlob(entry),
    })),
    ...carddassDraftRows(packId).map((row) => ({ row })),
  ];
}
