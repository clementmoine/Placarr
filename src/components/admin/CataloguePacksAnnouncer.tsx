"use client";

import type { ReactNode } from "react";

import { announceCataloguePacks } from "@/core/catalog/cataloguePackStore";
import type { CataloguePackInfo } from "@/types/cataloguePack";

/**
 * Remet au navigateur les packs du hub que le serveur a lus dans le registre
 * (ADR-050). Posé pendant le rendu, avant les enfants : ils lisent le hub de
 * façon synchrone.
 */
export function CataloguePacksAnnouncer({
  packs,
  children,
}: {
  packs: readonly CataloguePackInfo[];
  children: ReactNode;
}) {
  announceCataloguePacks(packs);
  return <>{children}</>;
}
