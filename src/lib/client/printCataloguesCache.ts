import { queryOptions } from "@tanstack/react-query";

export type PrintCatalogueRow = {
  id: string;
  label: string;
  aliases?: { label: string; language?: string }[];
  defaultLanguage?: string | null;
  sets?: {
    id: string;
    label: string;
    group?: string;
    languages?: string[];
  }[];
  languages?: string[];
};

/** Shared by the shelf warmup and the picker, including language-specific cuts. */
export function printCatalogueQueryOptions(
  type: string,
  language?: string | null,
) {
  const lang = language?.trim().toLowerCase() || null;
  return queryOptions({
    queryKey: ["printCatalogues", type, lang] as const,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }): Promise<readonly PrintCatalogueRow[]> => {
      const params = new URLSearchParams({ type });
      if (lang) params.set("language", lang);
      const response = await fetch(`/api/prints?${params}`, { signal });
      if (!response.ok) throw new Error(String(response.status));
      const data = (await response.json()) as {
        catalogues?: PrintCatalogueRow[];
      };
      return data.catalogues ?? [];
    },
  });
}
