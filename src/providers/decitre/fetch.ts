import {
  captionedAttributeValue,
  createBookshopStorefront,
  type BookshopProduct,
} from "@/providers/shared/bookshopStorefront";
import { firstSchemaStringValue } from "@/providers/shared/jsonLdHtml";

import {
  promoteDecitreSearchEvidence,
  readDecitreSearchEvidence,
} from "./durableEvidence";

type DecitreFields = {
  isbn?: string;
  translators: string[];
  bookFormat?: string;
};

export type DecitreProduct = BookshopProduct & DecitreFields;

const storefront = createBookshopStorefront<DecitreFields>({
  logScope: "Decitre",
  baseUrl: "https://www.decitre.fr",
  search: { path: "/search", param: "search" },
  productSections: ["livres", "ebooks"],
  editionSuffix: "\\d+",
  titleSuffix: "Decitre",
  coverImageBase: "https://products-images.di-static.com/image/",
  extraFields: ({ schema, attribute, isbn }) => {
    const translator = attribute("Traducteur");
    return {
      isbn: isbn || undefined,
      translators: translator ? [translator] : [],
      bookFormat:
        firstSchemaStringValue(schema?.bookFormat) || attribute("Format"),
    };
  },
  evidence: {
    read: readDecitreSearchEvidence,
    promote: promoteDecitreSearchEvidence,
  },
});

export const decitreAttributeValue = captionedAttributeValue;
export const decitreSearchUrl = storefront.searchUrl;
export const parseDecitreSearchHits = storefront.parseSearchHits;
export const parseDecitreProductPage = storefront.parseProductPage;
export const fetchDecitreProduct = storefront.fetchProduct;
export const searchDecitreHits = storefront.searchHits;
export const fetchDecitreByBarcode = storefront.fetchByBarcode;
export const resolveDecitreMetadata = storefront.resolveMetadata;
