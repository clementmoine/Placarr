"use client";

import type { ItemPrices } from "@/lib/api/items";
import type { DetailFact } from "@/core/enrich/facts/playerFacts";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

import { DetailInfoItem } from "./itemDetailFacts";

/** Le bandeau sous les actions : la puce de prix et les faits principaux. */
export function ItemInfoStrip({
  primaryInfoFacts,
  prices,
  formattedCopyValue,
  catalogEstimateDisplay,
}: {
  primaryInfoFacts: DetailFact[];
  prices: ItemPrices | null;
  formattedCopyValue: string | null;
  catalogEstimateDisplay: string | null;
}) {
  const { t } = useLocale();
  const showInfoStrip =
    primaryInfoFacts.length > 0 ||
    Boolean(prices && !formattedCopyValue && !catalogEstimateDisplay);

  if (!showInfoStrip) return null;
  return (
    <div className="max-w-3xl w-full border-y border-border/60 dark:border-zinc-800/50 py-3 mt-1 space-y-3">
      {primaryInfoFacts.length > 0 && (
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5">
          {primaryInfoFacts.map((fact) => (
            <DetailInfoItem
              key={`${fact.kind}-${fact.label}-${fact.value}`}
              fact={fact}
            />
          ))}
        </div>
      )}

      {prices && !formattedCopyValue && !catalogEstimateDisplay && (
        <span className="text-xs text-zinc-500 italic">
          {t("items.noPricesFound")}
        </span>
      )}
    </div>
  );
}
