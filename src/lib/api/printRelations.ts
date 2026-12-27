import axios from "axios";

import type { PrintRelationsDto, RelationRef } from "@/types/cardRelations";

export type PrintRelationsQuery = {
  printKey: string;
  type: string;
  language?: string | null;
  /** Une seule rangée, en entier. */
  row?: string;
  /** Cartes qui ont toutes ces facettes. */
  facets?: readonly RelationRef[];
  /** Cartes de ce deck. */
  deck?: string;
  limit?: number;
};

export const getPrintRelations = (
  query: PrintRelationsQuery,
  signal?: AbortSignal,
): Promise<PrintRelationsDto> => {
  const params = new URLSearchParams({
    printKey: query.printKey,
    type: query.type,
  });
  if (query.language) params.set("language", query.language);
  if (query.row) params.set("row", query.row);
  if (query.deck) params.set("deck", query.deck);
  if (query.limit) params.set("limit", String(query.limit));
  for (const facet of query.facets ?? []) {
    params.append("facet", `${facet.kind}:${facet.key}`);
  }
  return axios
    .get<PrintRelationsDto>("/api/prints/relations", { params, signal })
    .then((response) => response.data);
};
