"use client";

import { useMemo } from "react";
import { displayAliasesForItem } from "@/core/enrich/aliases";
import type { ItemWithMetadata } from "@/types/items";
import type { ShelfWithItems } from "@/types/shelves";

import { Link2, ListMusic } from "lucide-react";

import { Badge } from "@/components/ui/badge";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { itemsBarcodeLabelKey } from "@/core/identify/shelfLabels";

import {
  displayFactCitationUrl,
  splitTagValues,
} from "@/core/enrich/facts/displayFacts";
import { StoryBodyWithMentions } from "@/components/storytelling/StoryBodyWithMentions";
import { ProviderLinksBar } from "@/components/ProviderLinksBar";
import type { useItemDetailFacts } from "./useItemDetailFacts";
import {
  FactSourceFooter,
  formatDurationSeconds,
  isTagLikeDetailFact,
} from "./itemDetailFacts";
type Facts = ReturnType<typeof useItemDetailFacts>;

/**
 * Le tableau des faits de la fiche : autres titres, auteurs, éditeurs, liens,
 * « le saviez-vous », faits détaillés, dates, code-barres et pistes audio.
 */
export function ItemDetailsGrid({
  item,
  shelf,
  providerLinkFacts,
  storyFacts,
  detailTableFacts,
  audioTracks,
}: ItemDetailsGridProps) {
  const { t, locale } = useLocale();
  const itemDisplayName = item?.name;
  const displayAliases = useMemo(() => {
    return displayAliasesForItem({
      name: itemDisplayName,
      metadataTitle: item?.metadata?.title,
      aliases: item?.metadata?.aliases,
      attachments: item?.metadata?.attachments,
    });
  }, [
    item?.metadata?.aliases,
    item?.metadata?.attachments,
    item?.metadata?.title,
    itemDisplayName,
  ]);

  return (
    <>
      {/* Key Details Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 max-w-3xl bg-zinc-50/40 dark:bg-zinc-950/10 backdrop-blur-sm border border-border dark:border-zinc-800/40 p-5 rounded-2xl shadow-sm mt-3">
        {displayAliases.length > 0 && (
          <div className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:col-span-2 sm:border-b-0 sm:pb-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
              {t("items.info.alsoKnownAs")}
            </span>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {displayAliases.map((alias) => (
                <Badge
                  key={alias}
                  variant="secondary"
                  className="rounded-md border border-border/60 bg-background/70 px-2 py-0.5 text-[11px] font-semibold text-zinc-650 shadow-none dark:border-zinc-800/70 dark:bg-zinc-950/30 dark:text-zinc-300"
                >
                  {alias}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {item?.storedName && (
          <div className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:border-b-0 sm:pb-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
              {t("items.originalTitle")}
            </span>
            <span className="text-sm font-medium text-foreground dark:text-zinc-200">
              {item.storedName}
            </span>
          </div>
        )}

        {item?.metadata?.authors && item.metadata.authors.length > 0 && (
          <div className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:border-b-0 sm:pb-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
              {t("items.authors")}
            </span>
            <span className="text-sm font-medium text-foreground dark:text-zinc-200">
              {item.metadata.authors.map((a) => a.name).join(", ")}
            </span>
          </div>
        )}

        {item?.metadata?.publishers && item.metadata.publishers.length > 0 && (
          <div className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:border-b-0 sm:pb-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
              {t("items.publishers")}
            </span>
            <span className="text-sm font-medium text-foreground dark:text-zinc-200">
              {item.metadata.publishers.map((p) => p.name).join(", ")}
            </span>
          </div>
        )}

        {providerLinkFacts.length > 0 && (
          <ProviderLinksBar
            facts={providerLinkFacts}
            title={t("items.providerLinks")}
          />
        )}

        {storyFacts.length > 0 && (
          <div className="sm:col-span-2 space-y-3 border-y border-border/60 py-3 dark:border-zinc-800/50">
            {storyFacts.map((fact) => {
              const proofUrl = displayFactCitationUrl(fact.url);
              return (
                <div
                  key={`${fact.kind}-${fact.label}-${fact.value}`}
                  className="space-y-1.5"
                >
                  <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
                    {t("items.didYouKnow")}
                  </span>
                  <StoryBodyWithMentions
                    body={fact.value}
                    className="text-foreground dark:text-zinc-200"
                  />
                  {proofUrl ? (
                    <a
                      href={proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 underline decoration-dotted underline-offset-2 hover:text-zinc-700 dark:hover:text-zinc-300"
                    >
                      <span>{t("items.didYouKnowSource")}</span>
                      <Link2 className="size-3 shrink-0" />
                    </a>
                  ) : null}
                  <FactSourceFooter fact={fact} />
                </div>
              );
            })}
          </div>
        )}

        {detailTableFacts.map((fact) => {
          const proofUrl = displayFactCitationUrl(fact.url);
          const valueNode =
            isTagLikeDetailFact(fact) && !proofUrl ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {splitTagValues(fact.value).map((tag) => (
                  <Badge
                    key={tag}
                    variant="secondary"
                    className="rounded-md border border-border/60 bg-background/70 px-2 py-0.5 text-[11px] font-semibold text-zinc-650 shadow-none dark:border-zinc-800/70 dark:bg-zinc-950/30 dark:text-zinc-300"
                  >
                    {tag}
                  </Badge>
                ))}
              </div>
            ) : proofUrl ? (
              <a
                href={proofUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline decoration-dotted underline-offset-2 hover:text-zinc-700 dark:text-zinc-200 dark:hover:text-zinc-50"
              >
                <span>{fact.value}</span>
                <Link2 className="size-3 shrink-0 text-zinc-400" />
              </a>
            ) : (
              <span className="text-sm font-medium text-foreground dark:text-zinc-200">
                {fact.value}
              </span>
            );
          return (
            <div
              key={`${fact.kind}-${fact.label}-${fact.value}`}
              className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:col-span-2 sm:border-b-0 sm:pb-0"
            >
              <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
                {fact.label}
              </span>
              {valueNode}
              <FactSourceFooter fact={fact} />
            </div>
          );
        })}

        {item?.metadata?.releaseDate &&
          !isNaN(new Date(item.metadata.releaseDate).getTime()) && (
            <div className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:border-b-0 sm:pb-0">
              <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
                {t("items.releaseDate")}
              </span>
              <span className="text-sm font-medium text-foreground dark:text-zinc-200">
                {new Date(item.metadata.releaseDate).toLocaleDateString(
                  locale,
                  {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  },
                )}
              </span>
            </div>
          )}

        {item?.barcode && (
          <div className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:border-b-0 sm:pb-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
              {t(itemsBarcodeLabelKey(shelf?.type))}
            </span>
            <span className="text-sm font-medium text-foreground dark:text-zinc-200 font-mono">
              {item.barcode}
            </span>
          </div>
        )}

        {item?.createdAt && !isNaN(new Date(item.createdAt).getTime()) && (
          <div className="flex flex-col gap-0.5 border-b border-border/60 dark:border-zinc-800/40 pb-2 sm:border-b-0 sm:pb-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
              {t("items.addedDate")}
            </span>
            <span className="text-sm font-medium text-foreground dark:text-zinc-200">
              {new Date(item.createdAt).toLocaleDateString(locale, {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </span>
          </div>
        )}

        {item?.updatedAt && !isNaN(new Date(item.updatedAt).getTime()) && (
          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 select-none">
              {t("items.lastUpdate")}
            </span>
            <span className="text-sm font-medium text-foreground dark:text-zinc-200">
              {new Date(item.updatedAt).toLocaleDateString(locale, {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </span>
          </div>
        )}
      </div>

      {audioTracks.length > 0 && (
        <div className="max-w-3xl w-full border-t border-border/60 dark:border-zinc-800/50 pt-4 mt-1">
          <div className="flex items-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider text-zinc-500 select-none">
            <ListMusic className="size-4 text-amber-600 dark:text-amber-400" />
            <span>Tracklist</span>
          </div>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-1.5">
            {audioTracks.map((track, index) => (
              <li
                key={`${track.title}-${index}`}
                className="min-w-0 flex items-baseline gap-2 text-sm text-foreground dark:text-zinc-200"
              >
                <span className="w-5 shrink-0 text-[10px] font-black text-zinc-400 tabular-nums">
                  {index + 1}
                </span>
                <span className="truncate font-medium">{track.title}</span>
                {track.duration && (
                  <span className="ml-auto shrink-0 text-[10px] font-semibold text-zinc-500">
                    {formatDurationSeconds(track.duration)}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  );
}

type ItemDetailsGridProps = {
  item: ItemWithMetadata | undefined;
  shelf: ShelfWithItems | undefined;
} & Pick<
  Facts,
  "providerLinkFacts" | "storyFacts" | "detailTableFacts" | "audioTracks"
>;
