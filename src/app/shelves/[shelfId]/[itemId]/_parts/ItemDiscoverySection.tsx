import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ItemCard } from "@/components/ItemCard";
import { type SealedContainmentSourceDto } from "@/lib/api/items";
import type { ShelfWithItems } from "@/types/shelves";
import type { ItemWithMetadata } from "@/types/items";
import { RemoteImage } from "@/components/RemoteImage";
import { getAspectRatio } from "@/lib/text/cardFormat";
import { itemPath, shelfPath } from "@/lib/routing/slugs";

/** Horizontal carousel of related items (series volumes / franchise siblings). */
function RelatedItemsRow({
  title,
  items,
  shelf,
  shelfId,
}: {
  title: string;
  items: ItemWithMetadata[];
  shelf: ShelfWithItems | undefined;
  shelfId: string;
}) {
  if (items.length === 0) return null;
  return (
    <div className="mt-8 flex flex-col gap-3">
      <h3 className="text-foreground dark:text-zinc-200 font-bold text-lg tracking-tight select-none">
        {title}
      </h3>
      <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-thin scrollbar-thumb-zinc-300 dark:scrollbar-thumb-zinc-800 scrollbar-track-transparent">
        {items.slice(0, 12).map((related) => (
          <div key={related.id} className="w-28 sm:w-32 shrink-0">
            <Link href={itemPath(shelf || { id: shelfId }, related)}>
              <ItemCard
                {...related}
                shelfType={shelf?.type}
                cardFormat={shelf?.cardFormat}
              />
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Packshots des produits scellés qui contiennent ce tirage. */
function IncludedInRow({
  title,
  sources,
  checklistHref,
}: {
  title: string;
  sources: SealedContainmentSourceDto[];
  checklistHref: string;
}) {
  if (sources.length === 0) return null;
  return (
    <div className="mt-8 flex flex-col gap-3">
      <h3 className="text-foreground dark:text-zinc-200 font-bold text-lg tracking-tight select-none">
        {title}
      </h3>
      <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-thin scrollbar-thumb-zinc-300 dark:scrollbar-thumb-zinc-800 scrollbar-track-transparent">
        {sources.slice(0, 12).map((source) => (
          <a
            key={source.slug}
            href={`${checklistHref}?product=${encodeURIComponent(source.slug)}`}
            className="group w-28 sm:w-32 shrink-0 flex flex-col gap-2"
          >
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-border/70 bg-card/50 shadow-sm transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-md">
              {source.imageUrl ? (
                <RemoteImage
                  src={source.imageUrl}
                  alt={source.name}
                  fill
                  sizes="128px"
                  className="object-contain p-1.5"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center px-2 text-center text-[10px] font-medium text-muted-foreground">
                  {source.kind}
                </div>
              )}
            </div>
            <span className="line-clamp-2 text-center text-[11px] font-medium leading-snug text-foreground/90 group-hover:text-primary">
              {source.name}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

export function ItemDiscoverySection({
  isPending,
  includedIn,
  seriesVolumes,
  franchiseName,
  franchiseItems,
  otherItems,
  shelf,
  shelfId,
  t,
}: {
  isPending: boolean;
  includedIn: SealedContainmentSourceDto[];
  seriesVolumes: ItemWithMetadata[];
  franchiseName: string | null;
  franchiseItems: ItemWithMetadata[];
  otherItems: ItemWithMetadata[];
  shelf: ShelfWithItems | undefined;
  shelfId: string;
  t: (key: string, values?: Record<string, string>) => string;
}) {
  if (isPending) return null;
  const hasIncluded = includedIn.length > 0;
  const hasSeries = seriesVolumes.length > 0;
  const hasFranchise = Boolean(franchiseName) && franchiseItems.length > 0;
  const hasOther = otherItems.length > 0;
  if (!hasIncluded && !hasSeries && !hasFranchise && !hasOther) return null;

  const checklistHref = `${shelfPath(shelf || { id: shelfId })}/checklist`;

  return (
    <div className="mt-8 flex flex-col gap-1 w-full">
      {hasIncluded && (
        <IncludedInRow
          title={t("items.includedIn")}
          sources={includedIn}
          checklistHref={checklistHref}
        />
      )}
      {hasSeries && (
        <RelatedItemsRow
          title={t("items.otherVolumes")}
          items={seriesVolumes}
          shelf={shelf}
          shelfId={shelfId}
        />
      )}
      {franchiseName && (
        <RelatedItemsRow
          title={t("items.moreFromFranchise", { name: franchiseName })}
          items={franchiseItems}
          shelf={shelf}
          shelfId={shelfId}
        />
      )}
      {hasOther && (
        <div className="mt-8 flex flex-col gap-3">
          <h3 className="text-foreground dark:text-zinc-200 font-bold text-lg tracking-tight select-none">
            {t("items.otherItems")}
          </h3>
          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-thin scrollbar-thumb-zinc-300 dark:scrollbar-thumb-zinc-800 scrollbar-track-transparent">
            {otherItems.slice(0, 10).map((otherItem) => (
              <div key={otherItem.id} className="w-28 sm:w-32 shrink-0">
                <Link href={itemPath(shelf || { id: shelfId }, otherItem)}>
                  <ItemCard
                    {...otherItem}
                    shelfType={shelf?.type}
                    cardFormat={shelf?.cardFormat}
                  />
                </Link>
              </div>
            ))}
            <div className="w-28 sm:w-32 shrink-0">
              <Link href={shelfPath(shelf || { id: shelfId })}>
                <div
                  className="group relative flex flex-col w-full h-full select-none overflow-hidden rounded-2xl border bg-card/45 border-dashed border-border/80 hover:border-zinc-350 dark:hover:border-zinc-700/50 shadow-sm hover:shadow-md hover:-translate-y-1 hover:scale-[1.02] active:scale-[0.99] transition-all duration-300 ease-out cursor-pointer items-center justify-center min-h-[150px] gap-2 p-4 text-center"
                  style={{
                    aspectRatio: getAspectRatio(shelf?.cardFormat, shelf?.type),
                  }}
                >
                  <ChevronLeft className="size-6 text-muted-foreground group-hover:text-primary group-hover:scale-110 transition-all duration-300 rotate-180" />
                  <span className="text-[10px] font-bold tracking-wider uppercase text-muted-foreground group-hover:text-primary transition-colors">
                    {t("items.viewAll")}
                  </span>
                </div>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
