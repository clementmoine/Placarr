/**
 * Ce que chaque opération Leclerc annonce au hub Catalogue (ADR-050) :
 * données seules, lisibles côté client. Branché sur le module de l'opération
 * par `catalog.hubPacks`.
 */
import {
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  type CataloguePackInfo,
} from "@/types/cataloguePack";

import {
  LECLERC_ACTIVE_OPS,
  leclercFamilyMeta,
  type LeclercOpSpec,
} from "./pack";
import { leclercSetLabel } from "./printKey";

/** Rang du premier pack Leclerc dans le hub ; les opérations se suivent. */
const LECLERC_HUB_ORDER = 1700;

/**
 * Anciens slugs encore demandés, en plus de l'id provider de l'opération :
 * « leclerc » seul et la famille visent leur opération de référence, les ids
 * TCDB « Sticker Backs » leur campagne.
 */
const EXTRA_ALIASES: Readonly<Record<string, readonly string[]>> = {
  marvel21: ["leclerc", "leclercmarvel"],
  sw19: ["leclercsw19sb"],
  marvel20: ["leclercmarvel20sb"],
  disney25: ["leclercdisney"],
};

export function leclercHubPack(op: LeclercOpSpec): CataloguePackInfo {
  const family = leclercFamilyMeta(op.family);
  const label = leclercSetLabel(op.setCode);
  return {
    id: op.packId,
    hubOrder: LECLERC_HUB_ORDER + LECLERC_ACTIVE_OPS.indexOf(op),
    aliases: [op.providerId, ...(EXTRA_ALIASES[op.setCode] ?? [])],
    franchiseId: "leclerc",
    franchiseLabelFr: "Leclerc",
    franchiseLabelEn: "Leclerc",
    lineLabelFr: label,
    lineLabelEn: label,
    lineFamily: {
      id: family.id,
      labelFr: family.labelFr,
      labelEn: family.labelEn,
    },
    labelFr: label,
    labelEn: label,
    hasFoilEffects: false,
    /**
     * Seed album + pochette + display pour toute op (overlay curated
     * packshots / prix quand attesté — Paninimania, Cartes & Stickers…).
     */
    hasSealedProducts: true,
    defaultScope: "all",
    /** E.Leclerc FR ops. */
    catalogueLocales: ["fr"],
    extractTarget: op.extractTarget,
    catalogueOnly: true,
    extractMarkers: ["catalog.sqlite", "cards", "cards/back.webp"],
    emptyUnless: ["catalog.sqlite"],
    extract: {
      prelude: [
        `Leclerc: seed checklist curated → data/${op.packId}`,
        `Set ${op.setCode}`,
      ],
      timeoutMs: CATALOGUE_EXTRACT_TIMEOUT_MS,
    },
    blurbFr: `Opération collector E.Leclerc — ${label}.`,
    blurbEn: `E.Leclerc collector op — ${label}.`,
  };
}
