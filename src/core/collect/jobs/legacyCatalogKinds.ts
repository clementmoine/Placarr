/**
 * Sortes de job historiques d'une Sync catalogue.
 *
 * Chaque index local avait la sienne avant `catalogProviderSync`. Plus rien ne
 * les enfile, mais `kind` est un format stocké : une ligne ancienne doit
 * encore pouvoir être prise, affichée, annulée et finie. La file ne nomme
 * aucune de ces sortes — le provider déclare la sienne
 * (`catalog.legacyWorkKind`) et elle vaut ici une Sync de ce provider.
 *
 * Module à part : `workQueue.ts` ne peut pas lire le registre, dont certains
 * providers importent la file.
 */
import {
  catalogLegacyWorkKinds,
  catalogModuleForLegacyWorkKind,
} from "@/core/catalog/catalog";
import { BACKGROUND_WORK_KIND } from "@/core/collect/jobs/workQueue";

function payloadRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

/**
 * Payload `catalogProviderSync` d'une ligne, ou `null` si ce n'est pas une
 * Sync catalogue. Une ligne historique ne portait pas son provider, et seul un
 * clic admin (`source: "admin"`) y demandait une reconstruction complète.
 */
export function catalogSyncPayloadOf(job: {
  kind: string;
  payload: unknown;
}): Record<string, unknown> | null {
  const payload = payloadRecord(job.payload);
  if (job.kind === BACKGROUND_WORK_KIND.catalogProviderSync) return payload;
  const legacy = catalogModuleForLegacyWorkKind(job.kind);
  if (!legacy) return null;
  return {
    ...payload,
    providerId: legacy.info.id,
    auto: payload.source !== "admin",
  };
}

/** Sortes stockées qui désignent une Sync catalogue, l'actuelle d'abord. */
export function catalogSyncKinds(): string[] {
  return [
    BACKGROUND_WORK_KIND.catalogProviderSync,
    ...catalogLegacyWorkKinds(),
  ];
}

/**
 * Sortes qu'un worker réclame : qui prend les Sync catalogue prend aussi leurs
 * lignes historiques, sinon elles attendraient pour toujours. `null` (toutes
 * les sortes) les couvre déjà.
 */
export function withLegacyCatalogKinds(
  kinds: readonly string[] | null,
): readonly string[] | null {
  if (!kinds?.includes(BACKGROUND_WORK_KIND.catalogProviderSync)) return kinds;
  return [...new Set([...kinds, ...catalogLegacyWorkKinds()])];
}
