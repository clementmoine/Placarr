/**
 * Hub Catalogue côté navigateur, hors admin : la liste est demandée une fois
 * au serveur puis lue comme partout ailleurs (`cataloguePackQueries`).
 */
import axios from "axios";

import {
  announceCataloguePacks,
  hasAnnouncedCataloguePacks,
} from "@/core/catalog/cataloguePackStore";
import type { CataloguePackInfo } from "@/types/cataloguePack";

let pending: Promise<void> | null = null;

/** Résout quand le hub est lisible. Un échec réseau laisse le hub vide. */
export function ensureCataloguePacks(): Promise<void> {
  if (hasAnnouncedCataloguePacks()) return Promise.resolve();
  pending ??= axios
    .get<CataloguePackInfo[]>("/api/catalogue/packs")
    .then((response) => announceCataloguePacks(response.data))
    .catch(() => {
      pending = null;
    });
  return pending;
}
