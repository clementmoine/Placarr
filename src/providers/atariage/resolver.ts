/**
 * AtariAge → `MetadataResult` : pour chaque variante d'étiquette retenue, la
 * photo de la cartouche (`cart-<région>`) et son étiquette de tranche
 * (`cart-end-<région>`), sous le même titre pour que la tranche suive la face
 * affichée (`resolveCartridgeEnd`).
 *
 * Droits : usage personnel non commercial ; les images sont copiées
 * localement à l'enrichissement (jamais servies depuis le site), et
 * chaque image renvoie à sa fiche (`sourceUrl`).
 */
import { normalizeVideoGamePlatformKey } from "@/core/enrich/media/platformKeyStamp";
import { titleComparisonKey } from "@/lib/text/fold";
import type {
  MetadataAttachment,
  MetadataResult,
} from "@/types/metadataProvider";

import {
  ATARIAGE_ORIGIN,
  atariAgeSoftwareUrl,
  atariAgeSystem,
  fetchAtariAgeCartScans,
  searchAtariAge,
  type AtariAgeCartScans,
  type AtariAgeListRow,
} from "./fetch";

export const ATARIAGE_ID = "atariage";

/** Variantes dont on lit les scans (une page chacune, à la suite). */
const MAX_VARIANTS = 4;

/** Régions du site rendues par un code de région de l'app ; les autres n'en ont pas. */
const REGION_CODE: Record<string, string> = {
  "North America": "us",
  Europe: "eu",
};

function regionRank(row: AtariAgeListRow): number {
  return row.region && REGION_CODE[row.region] ? 0 : 1;
}

/** Variantes du même titre, avec scan, les plus courantes d'abord. */
export function pickAtariAgeVariants(
  rows: readonly AtariAgeListRow[],
  title: string,
): AtariAgeListRow[] {
  const key = titleComparisonKey(title);
  if (!key) return [];
  return rows
    .filter((row) => row.hasCartScan && titleComparisonKey(row.title) === key)
    .sort(
      (a, b) =>
        regionRank(a) - regionRank(b) ||
        (a.rarity ?? Infinity) - (b.rarity ?? Infinity),
    )
    .slice(0, MAX_VARIANTS);
}

/** Titre partagé par la face et la tranche d'une variante. */
function variantTitle(row: AtariAgeListRow): string {
  return [row.title, [row.company, row.label].filter(Boolean).join(" · ")]
    .filter(Boolean)
    .join(" — ");
}

export function atariAgeVariantAttachments(
  row: AtariAgeListRow,
  scans: AtariAgeCartScans,
  platformKey: string,
): MetadataAttachment[] {
  const region = row.region ? REGION_CODE[row.region] : undefined;
  const common = {
    type: "image" as const,
    title: variantTitle(row),
    source: ATARIAGE_ID,
    sourceUrl: atariAgeSoftwareUrl(row.softwareLabelId),
    platformKey,
  };
  const role = (kind: string) => (region ? `${kind}-${region}` : kind);
  return [
    ...(scans.front
      ? [{ ...common, url: ATARIAGE_ORIGIN + scans.front, role: role("cart") }]
      : []),
    ...(scans.end
      ? [
          {
            ...common,
            url: ATARIAGE_ORIGIN + scans.end,
            role: role("cart-end"),
          },
        ]
      : []),
  ];
}

export async function fetchFromAtariAge(
  names: readonly string[],
  platform?: string | null,
): Promise<MetadataResult | null> {
  const platformKey = normalizeVideoGamePlatformKey(platform);
  const system = atariAgeSystem(platformKey);
  if (!system || !platformKey) return null;
  for (const name of names) {
    const query = name.trim();
    if (!query) continue;
    const rows = await searchAtariAge(system, query);
    let variants = pickAtariAgeVariants(rows, query);
    if (variants.length === 0) {
      // AtariAge peut indexer séparément un sigle et sa graphie ponctuée.
      // Ne retenter que si le site a lui-même renvoyé le titre en capitales.
      const acronym = rows.find(
        (row) =>
          /^[A-Z]{3,6}$/.test(row.title) &&
          row.title.toLowerCase() === query.toLowerCase(),
      )?.title;
      if (acronym) {
        const dotted = `${[...acronym].join(".")}.`;
        variants = pickAtariAgeVariants(
          await searchAtariAge(system, dotted),
          dotted,
        );
      }
    }
    if (variants.length === 0) continue;
    const attachments: MetadataAttachment[] = [];
    // À la suite, une page à la fois : le site est petit et bénévole.
    for (const row of variants) {
      const scans = await fetchAtariAgeCartScans(row.softwareLabelId);
      if (scans)
        attachments.push(
          ...atariAgeVariantAttachments(row, scans, platformKey),
        );
    }
    if (attachments.length === 0) return null;
    return {
      title: variants[0].title,
      platformKey,
      attachments,
      externalIds: { [ATARIAGE_ID]: variants[0].softwareLabelId },
    };
  }
  return null;
}
