import { useQuery } from "@tanstack/react-query";

import type {
  CatalogueBrowseScope,
  CataloguePackId,
} from "@/lib/admin/cataloguePackQueries";

type CatalogueCounts = Record<Exclude<CatalogueBrowseScope, "foils">, number>;

/** Nombre d'éléments de chaque onglet du catalogue, pour le jeu affiché. */
export function useCatalogueCounts(
  packId: CataloguePackId,
  locale: string,
): Partial<CatalogueCounts> {
  const { data } = useQuery({
    queryKey: ["catalogueCounts", packId, locale],
    queryFn: async ({ signal }): Promise<CatalogueCounts> => {
      const params = new URLSearchParams({ pack: packId, lang: locale });
      const response = await fetch(`/api/admin/catalogue-counts?${params}`, {
        signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    },
    staleTime: 60_000,
  });
  return data ?? {};
}
