/**
 * Preuve de recherche durable (ProviderEvidence, kind `search`) : un résultat
 * de recherche typé, écrit par le scan Next et relu par le worker pour ne pas
 * refaire le même GET. Un seul aller-retour pour toutes les sources — chacune
 * déclare l'URL de recherche qu'elle accepte et la forme de ce qu'elle stocke.
 */
import {
  getFreshProviderEvidence,
  putProviderEvidence,
  PROVIDER_EVIDENCE_SEARCH_KIND,
  PROVIDER_EVIDENCE_SEARCH_TTL_MS,
} from "@/core/enrich/providerEvidenceStore";

export type SearchEvidenceSpec<T> = {
  /** L'URL est bien une recherche de cette source (sinon rien n'est lu ni écrit). */
  isSearchUrl: (url: string) => boolean;
  /** Le contenu stocké a la forme attendue (sinon la preuve est ignorée). */
  isYield: (value: unknown) => value is T;
};

/** Lecture / écriture pour un connecteur partagé par plusieurs boutiques. */
export function createSearchEvidenceStore<T>(spec: SearchEvidenceSpec<T>): {
  read(providerId: string, searchUrl: string): Promise<T | null>;
  promote(providerId: string, searchUrl: string, value: T): Promise<void>;
} {
  return {
    async read(providerId, searchUrl) {
      try {
        if (!providerId.trim() || !spec.isSearchUrl(searchUrl)) return null;
        const row = await getFreshProviderEvidence(providerId, searchUrl);
        if (!row || row.kind !== PROVIDER_EVIDENCE_SEARCH_KIND) return null;
        return spec.isYield(row.yieldJson) ? row.yieldJson : null;
      } catch (error) {
        console.warn(
          `[${providerId}] Failed to read durable search evidence:`,
          error,
        );
        return null;
      }
    },
    async promote(providerId, searchUrl, value) {
      if (!providerId.trim() || !spec.isSearchUrl(searchUrl)) return;
      try {
        await putProviderEvidence({
          providerId,
          url: searchUrl,
          kind: PROVIDER_EVIDENCE_SEARCH_KIND,
          yieldJson: value,
          ttlMs: PROVIDER_EVIDENCE_SEARCH_TTL_MS,
        });
      } catch (error) {
        console.warn(
          `[${providerId}] Failed to promote durable search evidence:`,
          error,
        );
      }
    },
  };
}

/** Lecture / écriture pour une source unique. */
export function defineSearchEvidence<T>(
  spec: SearchEvidenceSpec<T> & { providerId: string },
): {
  read(searchUrl: string): Promise<T | null>;
  promote(searchUrl: string, value: T): Promise<void>;
} {
  const store = createSearchEvidenceStore(spec);
  return {
    read: (searchUrl) => store.read(spec.providerId, searchUrl),
    promote: (searchUrl, value) =>
      store.promote(spec.providerId, searchUrl, value),
  };
}
