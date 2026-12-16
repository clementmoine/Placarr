/**
 * Magasin de preuves factice pour les tests de providers : la preuve passe par
 * la vraie `durableEvidence.ts` de la source (URL reconnue, forme des lignes,
 * résultat vide écarté) et seule la base est remplacée.
 *
 * ```ts
 * vi.mock("@/core/enrich/providerEvidenceStore", async () =>
 *   (
 *     await import("@/providers/shared/searchEvidenceStoreMock")
 *   ).searchEvidenceStoreMock({
 *     read: (url) => readEvidence(url),
 *     promote: (url, hits) => promoteEvidence(url, hits),
 *   }),
 * );
 * ```
 */
export function searchEvidenceStoreMock(handlers: {
  /** Contenu stocké pour cette URL ; `null` ou `undefined` : pas de preuve. */
  read: (url: string, providerId: string) => unknown;
  /** Appelé pour chaque preuve réellement écrite. */
  promote: (url: string, value: unknown, providerId: string) => unknown;
}) {
  return {
    PROVIDER_EVIDENCE_DETAIL_KIND: "detail",
    PROVIDER_EVIDENCE_SEARCH_KIND: "search",
    PROVIDER_EVIDENCE_DETAIL_TTL_MS: 24 * 60 * 60 * 1000,
    PROVIDER_EVIDENCE_SEARCH_TTL_MS: 30 * 60 * 1000,
    async getFreshProviderEvidence(providerId: string, url: string) {
      const yieldJson = await handlers.read(url, providerId);
      return yieldJson == null ? null : { kind: "search", yieldJson };
    },
    async putProviderEvidence(input: {
      providerId: string;
      url: string;
      yieldJson: unknown;
    }) {
      await handlers.promote(input.url, input.yieldJson, input.providerId);
    },
  };
}
