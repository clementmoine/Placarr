"use client";

import { useCollectionEventsConnected } from "@/core/collect/CollectionEventsProvider";
import { z } from "zod";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { LayoutGroup } from "framer-motion";
import { LayoutGrid, Search } from "lucide-react";

import Header from "@/components/Header";
import { ScanFAB } from "@/components/ScanFAB";
import { ItemCollectionSortSelect } from "@/components/ItemCollectionControls";
import {
  ItemBulkModals,
  ItemBulkSelectionBar,
} from "@/components/items/ItemBulkSelectionUi";
import { SelectableItemTile } from "@/components/items/SelectableItemTile";
import { useItemBulkSelection } from "@/lib/client/hooks/useItemBulkSelection";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Form, FormControl, FormField, FormItem } from "@/components/ui/form";
import { ShelfTypeIcon } from "@/components/ShelfTypeIcon";
import { cn } from "@/lib/shared/utils";
import { getItems } from "@/lib/api/items";
import { useAccount } from "@/lib/client/hooks/useAccount";
import { useDebounce } from "@/lib/client/hooks/useDebounce";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import {
  DEFAULT_ITEM_COLLECTION_FILTERS,
  parseItemCollectionSort,
  queryCollectionItems,
  summarizeCollectionEstimatedValue,
  type ItemCollectionSort,
} from "@/core/collect/collectionQuery";
import { metadataBusyRefetchInterval } from "@/core/collect/enrichment";
import { useRefetchCollectionItemsWhenMetadataIdle } from "@/core/collect/useRefetchItemWhenMetadataIdle";

import type { ItemWithMetadata } from "@/types/items";
import { formatEuroCents } from "@/lib/money/formatEuros";

const searchSchema = z.object({
  search: z.string(),
});

type FormValues = z.infer<typeof searchSchema>;

const COLLECTION_SHELF_TYPES = [
  "games",
  "movies",
  "musics",
  "books",
  "boardgames",
  "hardware",
  "tcg",
  "toys",
] as const;

type CollectionShelfType = (typeof COLLECTION_SHELF_TYPES)[number];

function ItemsPageComponent() {
  const { t, locale } = useLocale();
  const { isGuest, isAuthenticated, hasPermission } = useAccount();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const debounce = useDebounce();

  const q = searchParams.get("q") || "";
  const typeParam = searchParams.get("type") || "all";
  const sortParam = searchParams.get("sort") || "name_asc";

  const [searchQuery, setSearchQuery] = useState(q);
  const [typeFilter, setTypeFilter] = useState(typeParam);
  const [sortBy, setSortBy] = useState<ItemCollectionSort>(
    parseItemCollectionSort(sortParam),
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(searchSchema),
    defaultValues: { search: q },
  });

  const collectionEventsConnected = useCollectionEventsConnected();
  const { data: items, isLoading } = useQuery({
    queryKey: ["collectionItems", searchQuery, typeFilter],
    queryFn: () =>
      getItems(searchQuery || null, null, {
        shelfTypes:
          typeFilter !== "all" &&
          COLLECTION_SHELF_TYPES.includes(typeFilter as CollectionShelfType)
            ? [typeFilter]
            : undefined,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      metadataBusyRefetchInterval(
        query.state.data as ItemWithMetadata[],
        collectionEventsConnected,
      ),
    refetchIntervalInBackground: true,
  });

  useRefetchCollectionItemsWhenMetadataIdle(queryClient, items);

  const sortedItems = useMemo(() => {
    if (!items?.length) return [] as ItemWithMetadata[];

    return queryCollectionItems(items, {
      sortBy,
      filters: DEFAULT_ITEM_COLLECTION_FILTERS,
    });
  }, [items, sortBy]);

  const totalValue = useMemo(() => {
    if (!items?.length) return { total: 0, includesEstimates: false };
    return summarizeCollectionEstimatedValue(
      queryCollectionItems(items, {
        sortBy: "name_asc",
        filters: DEFAULT_ITEM_COLLECTION_FILTERS,
      }),
    );
  }, [items]);

  const canSelectItems = Boolean(isAuthenticated && !isGuest);

  const selectableItems = useMemo(
    () =>
      sortedItems.filter(
        (item) => item.id && hasPermission(item.userId ?? item.shelf?.userId),
      ),
    [sortedItems, hasPermission],
  );

  const visibleItemIds = useMemo(
    () => selectableItems.map((item) => item.id).filter(Boolean) as string[],
    [selectableItems],
  );

  const selection = useItemBulkSelection({
    items: sortedItems,
    visibleItemIds,
  });
  const { selectionMode, selectedItemIds, beginSelection } = selection;

  const replaceParams = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const handleSearch = (values: FormValues) => {
    setSearchQuery(values.search);
    replaceParams({ q: values.search || null });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    form.setValue("search", value);
    debounce(() => {
      setSearchQuery(value);
      replaceParams({ q: value || null });
    });
  };

  // L'état local suit le paramètre d'URL : ajusté pendant le render (pattern
  // « adjust state when props change ») ; seule l'écriture du store externe
  // react-hook-form reste dans un effect.
  const paramsKey = searchParams.toString();
  const [prevParamsKey, setPrevParamsKey] = useState(paramsKey);
  if (prevParamsKey !== paramsKey) {
    setPrevParamsKey(paramsKey);
    setSearchQuery(q);
    setTypeFilter(typeParam);
    setSortBy(parseItemCollectionSort(sortParam));
  }
  useEffect(() => {
    form.setValue("search", q);
  }, [q, form]);

  return (
    <div className="relative flex flex-col h-dvh overflow-hidden bg-background text-foreground z-0">
      <Header />

      {canSelectItems && <ItemBulkModals selection={selection} />}

      <div
        className={cn(
          "flex-1 overflow-y-auto p-4 md:p-6",
          selectionMode ? "pb-28" : "pb-24 md:pb-6",
        )}
      >
        <div className="max-w-7xl w-full mx-auto flex flex-col gap-6 animate-fade-in duration-300">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <LayoutGrid className="size-6 text-primary" />
              <h1 className="text-xl md:text-2xl font-black tracking-tight">
                {t("items.title")}
              </h1>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-2xl">
              {t("items.collection.subtitle")}
            </p>
          </div>

          <div className="flex flex-col md:flex-row gap-3 md:items-center">
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(handleSearch)}
                className="flex-1"
              >
                <FormField
                  control={form.control}
                  name="search"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <div className="relative w-full flex items-center">
                          <Search className="pointer-events-none absolute left-3.5 z-10 size-4 text-muted-foreground" />
                          <Input
                            type="search"
                            placeholder={t("common.search")}
                            className="h-11 w-full rounded-2xl border border-border/80 bg-zinc-50/5 pl-10 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/20"
                            {...field}
                            onChange={(e) => {
                              field.onChange(e);
                              handleSearchChange(e);
                            }}
                          />
                        </div>
                      </FormControl>
                    </FormItem>
                  )}
                />
              </form>
            </Form>

            <ItemCollectionSortSelect
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value);
                replaceParams({ sort: value });
              }}
              className="w-full md:w-52 rounded-2xl h-11"
              placeholderKey="items.collection.sortBy"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setTypeFilter("all");
                replaceParams({ type: null });
              }}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider border transition-colors",
                typeFilter === "all"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-zinc-50/5 dark:bg-zinc-950/20 border-border/80 text-muted-foreground hover:text-foreground",
              )}
            >
              {t("items.collection.filters.all")}
            </button>
            {COLLECTION_SHELF_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setTypeFilter(type);
                  replaceParams({ type });
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider border transition-colors",
                  typeFilter === type
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-zinc-50/5 dark:bg-zinc-950/20 border-border/80 text-muted-foreground hover:text-foreground",
                )}
              >
                <ShelfTypeIcon type={type} className="size-3.5" />
                {t(`shelf.type.${type}`)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            <span>
              {sortedItems.length}{" "}
              {sortedItems.length === 1 ? t("common.item") : t("common.items")}
            </span>
            {totalValue.total > 0 && (
              <span className="text-emerald-500">
                {t("items.collection.estimatedValue")}:{" "}
                {totalValue.includesEstimates ? "~" : ""}
                {formatEuroCents(Math.round(totalValue.total * 100), locale)}
              </span>
            )}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4">
              {Array.from({ length: 16 }).map((_, idx) => (
                <Skeleton
                  key={idx}
                  className="rounded-2xl w-full"
                  style={{ aspectRatio: "1 / 1.4" }}
                />
              ))}
            </div>
          ) : sortedItems.length > 0 ? (
            <LayoutGroup id="collection-grid">
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4">
                {sortedItems.map((item, index) =>
                  !item.id ? (
                    <Skeleton
                      key={`skeleton-${index}`}
                      className="rounded-2xl w-full"
                      style={{ aspectRatio: "1 / 1.4" }}
                    />
                  ) : (
                    <SelectableItemTile
                      key={item.id}
                      item={item}
                      priority={index < 16}
                      selectionMode={selectionMode}
                      isSelected={selectedItemIds.has(item.id)}
                      canSelect={
                        canSelectItems &&
                        hasPermission(item.userId ?? item.shelf?.userId)
                      }
                      onSelect={beginSelection}
                    />
                  ),
                )}
              </div>
            </LayoutGroup>
          ) : (
            <div className="text-sm text-muted-foreground py-16 text-center bg-zinc-50/10 dark:bg-zinc-950/20 border border-dashed border-border rounded-3xl">
              {t("items.collection.noItems")}
            </div>
          )}
        </div>
      </div>

      {canSelectItems && <ItemBulkSelectionBar selection={selection} />}

      {!selectionMode && <ScanFAB />}
    </div>
  );
}

export default function ItemsPage() {
  const { t } = useLocale();

  return (
    <Suspense
      fallback={<div className="p-6 text-sm">{t("common.loading")}</div>}
    >
      <ItemsPageComponent />
    </Suspense>
  );
}
