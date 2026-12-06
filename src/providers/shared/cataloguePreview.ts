import type {
  ProviderCatalogPreviewEntry,
  ProviderCatalogPreviewFilter,
  ProviderCatalogPreviewPage,
} from "@/types/providerModule";

export const CATALOGUE_PREVIEW_PAGE_SIZE = 24;

export function cataloguePreviewPage(
  entries: ProviderCatalogPreviewEntry[],
  total: number,
  page: number,
  limit = CATALOGUE_PREVIEW_PAGE_SIZE,
  filters: ProviderCatalogPreviewFilter[] = [],
): ProviderCatalogPreviewPage {
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), pages);
  return {
    entries,
    total,
    page: safePage,
    pages,
    limit,
    filters,
  };
}
