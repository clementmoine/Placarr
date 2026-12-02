"use client";

/**
 * Tuile d'objet d'une grille (étagère, page Objets) : la carte, un lien vers la
 * fiche ou un bouton de sélection, et la case à cocher. Une seule copie : les
 * deux pages en avaient chacune une qui dérivait (l'une avait perdu le rendu
 * différé des tuiles hors écran).
 */
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import Link from "next/link";
import { memo } from "react";

import { ItemCard } from "@/components/ItemCard";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { itemPath } from "@/lib/routing/slugs";
import { cn } from "@/lib/shared/utils";
import type { ItemWithMetadata } from "@/types/items";

type TileShelf = {
  id: string;
  slug?: string | null;
  type?: string | null;
  name?: string | null;
  cardFormat?: string | null;
};

export type SelectableItemTileProps = {
  item: ItemWithMetadata;
  /** Étagère de la tuile ; sinon celle portée par l'objet. */
  shelf?: TileShelf | null;
  /** Les premières tuiles chargent leur image en priorité. */
  priority: boolean;
  selectionMode: boolean;
  isSelected: boolean;
  canSelect: boolean;
  /** Exemplaires que la tuile représente (1 : elle-même). */
  copyCount?: number;
  onSelect: (itemId: string, options?: { shiftKey?: boolean }) => void;
};

export const SelectableItemTile = memo(function SelectableItemTile({
  item,
  shelf,
  priority,
  selectionMode,
  isSelected,
  canSelect,
  copyCount,
  onSelect,
}: SelectableItemTileProps) {
  const { t } = useLocale();
  const tileShelf = shelf ?? item.shelf ?? null;

  const card = (
    <ItemCard
      {...item}
      {...(copyCount != null ? { copyCount } : {})}
      shelfType={tileShelf?.type}
      shelfName={tileShelf?.name}
      cardFormat={tileShelf?.cardFormat}
      priority={priority}
    />
  );

  // Case cachée jusqu'au survol (pointeur), toujours visible au toucher et en
  // sélection. Un clic dessus démarre ou poursuit la sélection ; Maj+clic
  // sélectionne la plage depuis la dernière tuile cliquée.
  const checkbox = canSelect ? (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={
        isSelected
          ? t("items.bulkMove.clearSelection")
          : t("items.bulkMove.selectMode")
      }
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onSelect(item.id, { shiftKey: event.shiftKey });
      }}
      className={cn(
        "absolute top-2 left-2 z-30 flex size-6 items-center justify-center rounded-full border-2 shadow-md transition-all duration-200",
        isSelected
          ? "border-primary bg-primary text-primary-foreground scale-100"
          : "border-white/90 bg-black/45 text-transparent backdrop-blur-sm hover:bg-black/65",
        selectionMode || isSelected
          ? "opacity-100"
          : "opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
      )}
    >
      <Check className="size-3.5" strokeWidth={3} />
    </button>
  ) : null;

  // Une seule enveloppe dans les deux modes : entrer en sélection ne remonte
  // pas la grille (layout framer-motion + bascule Link→bouton remontait en haut).
  return (
    <motion.div
      layoutId={`item-card-${item.id}`}
      layout={!selectionMode}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className={cn(
        // Pas de mise en page ni de peinture pour les tuiles hors écran.
        "[content-visibility:auto] [contain-intrinsic-size:auto_220px]",
        "group relative block w-full rounded-2xl",
        isSelected &&
          "ring-2 ring-primary ring-offset-2 ring-offset-background",
      )}
    >
      {selectionMode ? (
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={(event) => onSelect(item.id, { shiftKey: event.shiftKey })}
          className="block w-full text-left"
        >
          {card}
        </button>
      ) : (
        <Link href={itemPath(tileShelf ?? { id: item.shelfId }, item)}>
          {card}
        </Link>
      )}
      {checkbox}
    </motion.div>
  );
});
