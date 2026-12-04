import axios from "axios";

import type { Prisma, Shelf } from "@/generated/prisma/browser";
import type { ShelfWithItemCount, ShelfWithItems } from "@/types/shelves";
import type { PlatformArtSuggestion } from "@/types/providerModule";

export const getShelves = (
  search?: string | null,
  options?: { lite?: boolean },
): Promise<ShelfWithItemCount[]> => {
  const url = new URL("/api/shelves", window.location.origin);

  if (search && search.length >= 1) {
    url.searchParams.set("q", search);
  }
  // Skip bestItem enrichment — enough for shelf pickers in modals.
  if (options?.lite) {
    url.searchParams.set("lite", "1");
  }

  return axios.get(url.toString()).then((response) => response.data);
};

export const getShelf = (
  id?: Shelf["id"],
  search?: string | null,
): Promise<ShelfWithItems> => {
  if (id == null) {
    throw new Error("Id was not given to getShelf");
  }
  const url = new URL("/api/shelves", window.location.origin);

  if (search && search.length >= 1) {
    url.searchParams.set("q", search);
  }

  url.searchParams.set("id", id);

  return axios.get(url.toString()).then((response) => response.data);
};

export const saveShelf = (
  data: Prisma.ShelfCreateInput | Prisma.ShelfUpdateInput,
): Promise<ShelfWithItems> => {
  const url = new URL("/api/shelves", window.location.origin);
  let method: "POST" | "PATCH" = "POST";

  if ("id" in data && data.id) {
    url.searchParams.set("id", data.id.toString());
    method = "PATCH";
  }

  return axios({
    method,
    url: url.toString(),
    data,
  }).then((response) => response.data);
};

export const deleteShelf = (id: Shelf["id"]): Promise<void> => {
  if (id == null) {
    throw new Error("Id was not given to deleteShelf");
  }

  const url = new URL("/api/shelves", window.location.origin);
  url.searchParams.set("id", id.toString());

  return axios.delete(url.toString()).then(() => {});
};

export type ShelfPlatformArtResponse = {
  platformKey: string | null;
  suggestions: PlatformArtSuggestion[];
};

/** Logos proposés pour une étagère, d'après la plateforme que son nom désigne. */
export const getShelfPlatformArt = (
  name: string,
  type: string,
  signal?: AbortSignal,
): Promise<ShelfPlatformArtResponse> => {
  const url = new URL("/api/shelves/platform-art", window.location.origin);
  url.searchParams.set("name", name);
  url.searchParams.set("type", type);
  return axios
    .get(url.toString(), { signal })
    .then((response) => response.data);
};
