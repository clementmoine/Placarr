import type { ReactNode } from "react";

import { CataloguePacksAnnouncer } from "@/components/admin/CataloguePacksAnnouncer";
import { cataloguePacks } from "@/lib/admin/cataloguePacks";

/** Les écrans d'admin lisent le hub Catalogue : le serveur le leur fournit. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <CataloguePacksAnnouncer packs={cataloguePacks()}>
      {children}
    </CataloguePacksAnnouncer>
  );
}
