"use client";

import { useMemo } from "react";
import type { ItemWithMetadata } from "@/types/items";
import type { ShelfWithItems } from "@/types/shelves";

import { Loader2, Sparkles, HandHelping, Award } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { ConditionIcon } from "@/components/ConditionIcon";

import { formatGradeBadge } from "@/core/collect/itemGrade";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import { localizeFinishLabel } from "@/lib/text/finishLabel";
import { shelfShowsItemCondition } from "@/core/collect/condition";
import { formatAbsenceBadge } from "@/core/collect/itemAbsence";

import type { useItemObjectPresentation } from "./useItemObjectPresentation";
import { formatAppDate } from "@/core/locale/intl";
type Presentation = ReturnType<typeof useItemObjectPresentation>;

/**
 * Les badges sous le titre : chargement, fiche inconnue, année, état,
 * finition, absence, note de gradation, type d'étagère.
 */
export function ItemTitleBadges({
  item,
  shelf,
  isMetadataBusy,
  hasNoMetadata,
  resolvedVariant,
  tradeCounterpartName,
}: ItemTitleBadgesProps) {
  const { t, locale } = useLocale();
  const year = useMemo(() => {
    if (!item?.metadata?.releaseDate) return undefined;
    const date = new Date(item?.metadata?.releaseDate);
    if (isNaN(date.getTime())) {
      return undefined;
    }
    return date.getFullYear();
  }, [item?.metadata?.releaseDate]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        {isMetadataBusy && (
          <Badge
            variant="secondary"
            className="flex items-center gap-1.5 bg-sky-500/10 text-sky-600 dark:text-sky-300 border border-sky-400/20 font-bold px-2.5 py-0.5"
          >
            <Loader2 className="size-3 animate-spin" />
            {t("items.fetching")}
          </Badge>
        )}
        {hasNoMetadata && (
          <Badge
            variant="outline"
            className="border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-300 font-semibold px-2.5 py-0.5"
          >
            {t("items.unknownBarcodeMetadata")}
          </Badge>
        )}
        {year && (
          <Badge
            variant="secondary"
            className="bg-zinc-200 dark:bg-zinc-800/80 hover:bg-zinc-300 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-none font-bold px-2.5 py-0.5"
          >
            {year}
          </Badge>
        )}
        {item?.condition && shelfShowsItemCondition(shelf?.type) && (
          <Badge
            variant="outline"
            className="border-border dark:border-zinc-800 text-zinc-650 dark:text-zinc-400 font-semibold px-2 py-0.5 flex gap-1 items-center bg-zinc-100/50 dark:bg-zinc-900/30"
          >
            <ConditionIcon condition={item.condition} />
            {t(`items.conditions.${item.condition}`)}
          </Badge>
        )}
        {/* Finish is the TCG copy axis (foil vs plain); condition is
                        hidden for cards — see shelfShowsItemCondition. */}
        {resolvedVariant && (
          <Badge
            variant="outline"
            className="border-border dark:border-zinc-800 text-zinc-650 dark:text-zinc-400 font-semibold px-2 py-0.5 flex gap-1 items-center bg-zinc-100/50 dark:bg-zinc-900/30"
          >
            <Sparkles className="size-3" />
            {localizeFinishLabel(resolvedVariant, t)}
          </Badge>
        )}
        {(() => {
          const absence = formatAbsenceBadge(
            { ...(item ?? {}), tradeCounterpartName },
            { locale },
          );
          if (!absence) return null;
          const label = t(`items.absence.badge.${absence.labelKey}`, {
            ...(absence.name ? { name: absence.name } : {}),
            ...(absence.detail ? { detail: absence.detail } : {}),
            ...(absence.price ? { price: absence.price } : {}),
            ...(absence.days ? { days: absence.days } : {}),
          });
          const dated =
            absence.labelKey === "loaned_to" && item?.absenceSince
              ? t("items.loan.badgeWithDate", {
                  name: absence.name ?? "",
                  date:
                    formatAppDate(item.absenceSince, locale, {
                      day: "numeric",
                      month: "numeric",
                      year: "numeric",
                    }) ?? "",
                })
              : label;
          const toneClass =
            absence.tone === "away"
              ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
              : "border-zinc-500/30 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300";
          return (
            <Badge
              variant="outline"
              className={cn(
                "font-semibold px-2 py-0.5 flex gap-1 items-center",
                toneClass,
              )}
            >
              <HandHelping className="size-3" />
              {dated}
            </Badge>
          );
        })()}
        {formatGradeBadge(item) ? (
          <Badge
            variant="outline"
            className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold px-2 py-0.5 flex gap-1 items-center"
          >
            <Award className="size-3" />
            {formatGradeBadge(item)}
          </Badge>
        ) : null}
        {shelf?.type && (
          <Badge className="bg-amber-550/10 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 hover:bg-amber-500/20 px-2 py-0.5 text-xs font-semibold">
            {t(`shelf.type.${shelf.type}`)}
          </Badge>
        )}
      </div>
    </>
  );
}

type ItemTitleBadgesProps = {
  item: ItemWithMetadata | undefined;
  shelf: ShelfWithItems | undefined;
  isMetadataBusy: boolean;
  hasNoMetadata: boolean;
  resolvedVariant: Presentation["resolvedVariant"];
  tradeCounterpartName: string | null;
};
