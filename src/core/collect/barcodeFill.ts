/**
 * Remplit le code-barres d'un objet qui n'en a pas, après enrichissement.
 *
 * Les sources proposent des codes candidats d'après le titre (faits
 * `barcode-candidate`, avec leur lien). Un même jeu a plusieurs codes (pays,
 * rééditions) et les bases communautaires contiennent des codes mal saisis :
 * un candidat n'est posé que s'il est le **seul** à être à la fois
 * - valide (chiffre de contrôle GS1),
 * - confirmé : l'identification par code-barres, faite sans indice de
 *   plateforme, le rattache au même jeu, sur la même plateforme attestée,
 *   avec l'accord d'au moins deux sources,
 * - vendu sur le marché de l'utilisateur : une source qui cote des produits
 *   (capacité `price`) dans sa langue a trouvé ce code. Une base mondiale
 *   (titres régionaux d'un jeu) n'atteste pas l'édition d'une boîte.
 * Sinon rien : un objet sans code-barres vaut mieux qu'un faux.
 */
import { getProviderModule } from "@/core/catalog/catalog";
import { metadataAliases } from "@/core/enrich/aliases";
import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import {
  METADATA_TITLE_ALIGN_FLOOR,
  isMetadataTitleAligned,
} from "@/core/enrich/titleMatching";
import {
  barcodeMatchKey,
  normalizeProductBarcode,
} from "@/core/identify/normalize";
import type { BarcodeResolveResult } from "@/core/identify/resolver";
import { LOCALE_LANGUAGE_ORDER } from "@/core/locale/preference";
import { prisma } from "@/lib/db/prisma";
import { isAbortError, throwIfAborted } from "@/lib/http/abort";
import type { MetadataResult } from "@/types/metadataProvider";
import { gs1CheckDigitValid } from "@/providers/shared/sealedProducts/barcodes";

import { BARCODE_CANDIDATE_FACT_KIND } from "./barcodeCandidates";
import { createLog } from "@/lib/log";

const barcodeFillLog = createLog("BarcodeFill");

const MAX_CANDIDATES = 4;
const MIN_AGREEING_SOURCES = 2;

type ResolveBarcode = (
  barcode: string,
  type: string | null,
  opts: { platformHint?: string | null },
) => Promise<BarcodeResolveResult>;

export type BarcodeFillDecision = {
  barcode: string | null;
  /** Même jeu, même plateforme. */
  confirmed: string[];
  /** Confirmés et attestés pour la région de l'utilisateur. */
  attested: string[];
  reason: string;
};

/** Le code identifie-t-il bien ce jeu, sur cette plateforme ? */
export function barcodeConfirmsItem(
  resolved: BarcodeResolveResult,
  names: string[],
  platformKey: string | null | undefined,
  shelfType: string,
): boolean {
  const top = resolved.matches[0];
  if (!top) return false;
  if (barcodeMatchSources(resolved).size < MIN_AGREEING_SOURCES) return false;
  // La plateforme doit être attestée et identique : un code dont
  // l'identification ne dit pas la plateforme (le même titre sur PC) ne
  // confirme rien.
  const resolvedPlatform = top.platformKey ?? resolved.platformKey ?? null;
  if (platformKey && resolvedPlatform !== platformKey) return false;
  return isMetadataTitleAligned(
    { title: top.name, aliases: top.suggestions },
    names,
    METADATA_TITLE_ALIGN_FLOOR,
    { shelfType },
  );
}

/**
 * Sources qui ont trouvé ce code (observations « barcode_match » ; une
 * identification en cache garde ses sources ici, pas dans `evidence`).
 */
function barcodeMatchSources(resolved: BarcodeResolveResult): Set<string> {
  const sources = new Set<string>();
  for (const observation of resolved.observations ?? []) {
    if (observation.provenance.evidenceSignals.includes("barcode_match")) {
      sources.add(observation.provenance.providerId);
    }
  }
  return sources;
}

/**
 * Le code est-il vendu sur le marché de l'utilisateur ? Une source qui cote
 * des produits dans sa langue l'a trouvé.
 */
export function barcodeAttestedForRegion(
  resolved: BarcodeResolveResult,
  language: string = LOCALE_LANGUAGE_ORDER[0],
): boolean {
  for (const providerId of barcodeMatchSources(resolved)) {
    const info = getProviderModule(providerId)?.info;
    if (
      info?.defaultLanguage === language &&
      info.capabilities.includes("price")
    ) {
      return true;
    }
  }
  return false;
}

/** Codes distincts, `0045…` et `045…` étant le même code. */
function distinctBarcodes(codes: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const code of codes) {
    const key = barcodeMatchKey(code);
    if (key && !byKey.has(key)) byKey.set(key, code);
  }
  return [...byKey.values()];
}

export async function decideItemBarcode(
  input: {
    names: string[];
    shelfType: string;
    shelfName?: string | null;
    candidates: string[];
    signal?: AbortSignal;
  },
  resolveBarcode: ResolveBarcode,
): Promise<BarcodeFillDecision> {
  const candidates = distinctBarcodes(
    input.candidates
      .map((code) => normalizeProductBarcode(code))
      .filter((code): code is string => Boolean(code))
      .filter((code) => gs1CheckDigitValid(code)),
  ).slice(0, MAX_CANDIDATES);
  if (candidates.length === 0) {
    return {
      barcode: null,
      confirmed: [],
      attested: [],
      reason: "aucun candidat valide",
    };
  }
  const platformKey =
    resolveGameMetadataPlatform(undefined, input.shelfName, input.shelfType) ??
    null;
  const confirmed: string[] = [];
  const attested: string[] = [];
  for (const code of candidates) {
    throwIfAborted(input.signal);
    // Deux codes attestés : plus d'issue unique, inutile d'aller plus loin.
    if (distinctBarcodes(attested).length >= 2) break;
    try {
      // Sans indice de plateforme : elle doit venir des sources, pas de
      // l'étagère, sinon la confirmation tourne en rond.
      const resolved = await resolveBarcode(code, input.shelfType, {});
      if (
        !barcodeConfirmsItem(
          resolved,
          input.names,
          platformKey,
          input.shelfType,
        )
      ) {
        continue;
      }
      confirmed.push(code);
      if (barcodeAttestedForRegion(resolved)) attested.push(code);
    } catch (error) {
      if (isAbortError(error)) throw error;
      barcodeFillLog.warn(`${code} non résolu`, error);
    }
  }
  const unique = distinctBarcodes(attested);
  const barcode = unique.length === 1 ? unique[0] : null;
  return {
    barcode,
    confirmed,
    attested,
    reason: barcode
      ? "confirmé et attesté pour la région"
      : unique.length > 1
        ? "plusieurs éditions de la région"
        : confirmed.length > 0
          ? "aucune édition attestée pour la région"
          : "aucun candidat confirmé",
  };
}

/** Pose le code-barres confirmé d'un objet qui n'en a pas. */
export async function fillItemBarcodeFromCandidates(
  itemId: string,
  resolveBarcode?: ResolveBarcode,
  refresh?: {
    metadata: MetadataResult;
    generation: number;
    signal: AbortSignal;
  },
): Promise<string | null> {
  throwIfAborted(refresh?.signal);
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      name: true,
      barcode: true,
      metadataRefreshGeneration: true,
      shelf: { select: { type: true, name: true } },
      metadata: { select: { title: true, aliases: true, facts: true } },
    },
  });
  if (!item || normalizeProductBarcode(item.barcode)) return null;
  if (refresh && item.metadataRefreshGeneration !== refresh.generation)
    return null;
  const facts = refresh
    ? (refresh.metadata.facts ?? [])
    : parseMetadataFactsJson(item.metadata?.facts);
  const candidates = facts
    .filter((fact) => fact.kind === BARCODE_CANDIDATE_FACT_KIND)
    .map((fact) => fact.value);
  if (candidates.length === 0) return null;

  const resolve =
    resolveBarcode ?? (await import("@/core/identify/resolver")).resolveBarcode;
  const decision = await decideItemBarcode(
    {
      names: [
        item.name,
        refresh ? (refresh.metadata.title ?? "") : (item.metadata?.title ?? ""),
        ...(refresh
          ? (refresh.metadata.aliases ?? [])
          : (metadataAliases(item.metadata?.aliases) ?? [])),
      ].filter(Boolean),
      shelfType: item.shelf.type,
      shelfName: item.shelf.name,
      candidates,
      signal: refresh?.signal,
    },
    resolve,
  );
  if (!decision.barcode) {
    barcodeFillLog.info(`${item.name} : pas de code posé (${decision.reason})`);
    return null;
  }
  // A stale generation must not fill a barcode on a superseding refresh.
  throwIfAborted(refresh?.signal);
  const updated = await prisma.item.updateMany({
    where: {
      id: item.id,
      metadataRefreshGeneration: refresh?.generation,
      OR: [{ barcode: null }, { barcode: "" }],
    },
    data: { barcode: decision.barcode },
  });
  if (updated.count === 0) return null;
  barcodeFillLog.info(`${item.name} → ${decision.barcode}`);
  return decision.barcode;
}
