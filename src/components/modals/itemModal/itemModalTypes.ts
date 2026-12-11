"use client";

import { type ReceivableShelfItem } from "@/core/collect/receivableMatches";

import { type Prisma, type Item, type Shelf } from "@/generated/prisma/browser";
import { type CartridgeFaceFingerprint } from "@/core/enrich/media/resolveBoxFaces";
import type { MetadataResult } from "@/types/metadataProvider";

export type ItemModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (
    item: Prisma.ItemUpdateInput | Prisma.ItemCreateInput,
  ) => Promise<void>;
  itemId?: Item["id"];
  shelfId: Shelf["id"];
  shelfType?: Shelf["type"];
  defaultTab?: "general" | "poster" | "background" | "info";
  /** Absent copies — « tu l’attendais ? » before creating a duplicate. */
  receivableItems?: readonly ReceivableShelfItem[];
  /** Shelf copies used for ordered anti-doublon (owned twin warning). */
  identityPeerItems?: readonly ReceivableShelfItem[];
  /** Create path from the shelf add menu — shapes title/copy. */
  entryKind?: "free";
  cartridgeFaceFingerprint?: CartridgeFaceFingerprint | null;
  prefilledValues?: {
    name?: string;
    barcode?: string;
    imageUrl?: string | null;
    shelfId?: string;
    printKey?: string | null;
    /** Sealed catalogue skuKey (`packId::slug`) from scan / sealed picker. */
    skuKey?: string | null;
    language?: string | null;
    setCode?: string | null;
    variant?: string | null;
    /** When true, prefer / lock the prefilled shelfId as a sure guess. */
    shelfSure?: boolean;
    metadataPreview?: MetadataResult | null;
  };
};

/** Les props, valeurs par défaut appliquées, telles que les hooks les lisent. */
export type ItemModalBase = Omit<
  ItemModalProps,
  "receivableItems" | "identityPeerItems"
> & {
  receivableItems: readonly ReceivableShelfItem[];
  identityPeerItems: readonly ReceivableShelfItem[];
};
