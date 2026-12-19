"use client";

import Link from "next/link";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Plus, Search, Scan } from "lucide-react";
import { useCallback, useMemo, useState, Suspense } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { motion, LayoutGroup } from "framer-motion";

import { Form, FormField, FormItem, FormControl } from "@/components/ui/form";
import Header from "@/components/Header";
import { ShelfCard } from "@/components/ShelfCard";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import dynamic from "next/dynamic";
import { ScanFAB } from "@/components/ScanFAB";
import { ScannerButton } from "@/components/ScannerButton";
import { ManualBarcodeEntry } from "@/components/ManualBarcodeEntry";

const ShelfModal = dynamic(
  () => import("@/components/modals/ShelfModal").then((m) => m.ShelfModal),
  { ssr: false },
);
const QuickScanModal = dynamic(
  () =>
    import("@/components/modals/QuickScanModal").then((m) => m.QuickScanModal),
  { ssr: false },
);
const ItemModal = dynamic(
  () => import("@/components/modals/ItemModal").then((m) => m.ItemModal),
  { ssr: false },
);
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  BarcodeScannerView,
  type BarcodeScannerResult,
} from "@/components/BarcodeScannerView";

import { getShelves, saveShelf } from "@/lib/api/shelves";
import { getItems, saveItem } from "@/lib/api/items";
import { ItemCard } from "@/components/ItemCard";
import { useAccount } from "@/lib/client/hooks/useAccount";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { itemPath, shelfPath } from "@/lib/routing/slugs";
import { syncItemQueries, syncShelfQueries } from "@/core/collect/queryCache";
import { compareTitlesForSort } from "@/core/enrich/titles/sort";

import type { Shelf, Prisma } from "@/generated/prisma/browser";
import type { MetadataResult } from "@/types/metadataProvider";

import { createLog } from "@/lib/log";
import { ScannerViewfinder } from "@/components/ScannerViewfinder";
import { useUrlSearchQuery } from "@/lib/client/hooks/useUrlSearchQuery";

const shelvesLog = createLog("Shelves");
/** Tuiles « ajouts récents » : seules celles-là sont demandées au serveur. */
const RECENT_ITEMS_COUNT = 15;

function ShelvesComponent() {
  const { form, searchQuery, handleSearch, handleSearchChange } =
    useUrlSearchQuery();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isGuest, isAuthenticated } = useAccount();
  const { t } = useLocale();

  const [editingShelfId, setEditingShelfId] = useState<Shelf["id"]>();
  const [modalVisible, setModalVisible] = useState<boolean>(false);

  // Hero scanner states
  const [heroScannerOpen, setHeroScannerOpen] = useState(false);
  const [scannedBarcode, setScannedBarcode] = useState<string>("");
  const [manualBarcode, setManualBarcode] = useState<string>("");
  const [quickScanOpen, setQuickScanOpen] = useState<boolean>(false);

  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [prefilledItemValues, setPrefilledItemValues] = useState<
    | {
        name: string;
        imageUrl: string | null;
        barcode: string;
        shelfId?: string;
        metadataPreview?: MetadataResult | null;
      }
    | undefined
  >(undefined);

  const { data: shelves, isLoading } = useQuery({
    queryKey: ["shelves", searchQuery],
    queryFn: () => getShelves(searchQuery),
    placeholderData: keepPreviousData,
  });

  const { data: recentItems, isFetching: isFetchingRecent } = useQuery({
    queryKey: ["recentItems"],
    queryFn: () => getItems(null, null, { limit: RECENT_ITEMS_COUNT }),
  });

  // Search items across all shelves
  const { data: searchItems, isLoading: isLoadingSearchItems } = useQuery({
    queryKey: ["searchItems", searchQuery],
    queryFn: () => getItems(searchQuery),
    enabled: !!searchQuery,
    placeholderData: keepPreviousData,
  });

  const { mutate } = useMutation<
    Shelf,
    Error,
    Prisma.ShelfCreateInput | Prisma.ShelfUpdateInput
  >({
    mutationFn: saveShelf,
    onSuccess: (updatedShelf: Shelf) => {
      void syncShelfQueries(queryClient, updatedShelf);
    },
    onError: () => {
      toast.error(t("shelves.createUpdateError"));
    },
  });

  const sortedShelves = useMemo(
    () => shelves?.sort((a, b) => compareTitlesForSort(a.name, b.name)) || [],
    [shelves],
  );

  const handleModalClose = useCallback(() => {
    setModalVisible(false);
    setEditingShelfId(undefined);
  }, []);

  const handleModalSubmit = useCallback(
    async (shelf: Prisma.ShelfCreateInput | Prisma.ShelfUpdateInput) => {
      return new Promise<void>((resolve, reject) => {
        mutate(shelf, {
          onSuccess: () => resolve(),
          onError: (error) => reject(error),
        });
      });
    },
    [mutate],
  );

  const handleModalOpen = useCallback((id?: Shelf["id"]) => {
    setModalVisible(true);
    if (id !== null) {
      setEditingShelfId(id);
    }
  }, []);

  const handleHeroScan = (detectedCodes: BarcodeScannerResult) => {
    if (detectedCodes && detectedCodes.length > 0) {
      const barcode = detectedCodes[0].rawValue;
      setHeroScannerOpen(false);
      toast.success(
        t("scanner.scannedSuccessfully") || "Scanned successfully!",
      );
      setScannedBarcode(barcode);
      setQuickScanOpen(true);
    }
  };

  const handleHeroScannerError = (error: unknown) => {
    shelvesLog.error("Scanner error:", error);
    toast.error(t("scanner.error") || "Error scanning");
  };

  const handleManualBarcodeSubmit = (barcode: string) => {
    setManualBarcode("");
    setHeroScannerOpen(false);
    setScannedBarcode(barcode);
    setQuickScanOpen(true);
  };

  const handleSelectProduct = (product: {
    name: string;
    imageUrl: string | null;
    barcode: string;
    shelfId?: string;
    metadataPreview?: MetadataResult | null;
  }) => {
    setQuickScanOpen(false);
    setPrefilledItemValues(product);
    setIsItemModalOpen(true);
  };

  const handleItemModalSubmit = async (
    itemData: Prisma.ItemCreateInput | Prisma.ItemUpdateInput,
  ) => {
    try {
      const newItem = await saveItem({
        ...itemData,
        refreshMetadata: true,
      });

      await syncItemQueries(queryClient, newItem, [newItem.shelfId], {
        isCreate: true,
      });

      toast.success(t("common.success"));
      router.push(itemPath(newItem.shelf || { id: newItem.shelfId }, newItem));
    } catch (error) {
      shelvesLog.error("Failed to save scanned item:", error);
      toast.error(t("items.saveFailed"));
      throw error;
    }
  };

  return (
    <div className="relative flex flex-col h-[100dvh] overflow-hidden bg-background text-foreground z-0">
      {/* Header */}
      <Header />

      {/* Modals */}
      {isAuthenticated && !isGuest && (
        <ShelfModal
          shelfId={editingShelfId}
          isOpen={modalVisible}
          onClose={handleModalClose}
          onSubmit={handleModalSubmit}
        />
      )}

      {/* Hero Scanner Dialog */}
      <Dialog
        open={heroScannerOpen}
        onOpenChange={(open) => {
          setHeroScannerOpen(open);
          if (!open) setManualBarcode("");
        }}
      >
        <DialogContent className="flex flex-col p-0 overflow-hidden bg-background text-foreground gap-0 max-h-[90vh] w-[95vw] sm:max-w-md rounded-2xl border border-border dark:border-zinc-800 shadow-2xl">
          <DialogHeader className="p-5 border-b shrink-0 flex flex-col gap-1">
            <DialogTitle className="text-lg font-bold flex items-center gap-2 text-foreground">
              <Scan className="size-5 text-primary" />
              {t("scanner.title")}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-xs leading-relaxed">
              {t("scanner.description")}
            </DialogDescription>
          </DialogHeader>

          <div className="relative overflow-hidden aspect-square bg-zinc-950">
            {heroScannerOpen && (
              <BarcodeScannerView
                onScan={handleHeroScan}
                onError={handleHeroScannerError}
              />
            )}

            <ScannerViewfinder />
          </div>

          <div className="border-t border-border/60 p-4">
            <ManualBarcodeEntry
              value={manualBarcode}
              onValueChange={setManualBarcode}
              onSubmit={handleManualBarcodeSubmit}
            />
          </div>
        </DialogContent>
      </Dialog>

      <QuickScanModal
        isOpen={quickScanOpen}
        onClose={() => setQuickScanOpen(false)}
        barcode={scannedBarcode}
        onSelectProduct={handleSelectProduct}
      />

      {isItemModalOpen && prefilledItemValues && (
        <ItemModal
          isOpen={isItemModalOpen}
          onClose={() => {
            setIsItemModalOpen(false);
            setPrefilledItemValues(undefined);
          }}
          onSubmit={handleItemModalSubmit}
          shelfId={prefilledItemValues.shelfId || ""}
          prefilledValues={prefilledItemValues}
        />
      )}

      {/* Content */}
      <div className=" overflow-y-auto">
        <div className="flex-1 p-4 md:p-6 pb-24 md:pb-6 flex flex-col gap-6 max-w-7xl w-full mx-auto animate-fade-in duration-300">
          <LayoutGroup>
            {/* Always visible single Search Bar */}
            <div className="w-full">
              <Form {...form}>
                <form onSubmit={form.handleSubmit(handleSearch)}>
                  <FormField
                    control={form.control}
                    name="search"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <div className="relative w-full flex items-center">
                            <Search className="absolute left-3.5 size-4 text-muted-foreground pointer-events-none z-10" />
                            <Input
                              type="search"
                              autoFocus
                              className="w-full pr-10 pl-10 bg-zinc-50/5 dark:bg-zinc-950/20 backdrop-blur-md border border-border/80 dark:border-zinc-800/80 rounded-2xl h-11 focus:ring-2 focus:ring-primary/20 transition-all duration-300"
                              placeholder={t("common.search")}
                              {...field}
                              onChange={(e) => {
                                field.onChange(e);
                                handleSearchChange(e);
                              }}
                            />
                            <ScannerButton
                              className="absolute right-1 rounded-xl"
                              onScan={(barcode) => {
                                handleSearch({ search: barcode });
                              }}
                            />
                          </div>
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </form>
              </Form>
            </div>

            {/* Search Header (only if searching) */}
            {searchQuery && (
              <div className="flex flex-col gap-1 border-b border-border/60 pb-4 mt-2">
                <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
                  <Search className="size-6 text-primary" />
                  {t("items.searchResults")}
                </h1>
                <p className="text-xs text-muted-foreground">
                  Showing results for &ldquo;{searchQuery}&rdquo;
                </p>
              </div>
            )}

            {/* SHELVES (COLLECTIONS) GRID - RENDERED ONCE AND ANIMATED */}
            <div className="flex flex-col gap-3">
              <h2 className="text-lg font-bold tracking-tight text-foreground dark:text-zinc-200">
                {searchQuery
                  ? t("common.collections")
                  : t("navigation.shelves")}
              </h2>

              {isLoading ? (
                <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <Skeleton
                      key={idx}
                      className="rounded-2xl aspect-[3/2] md:aspect-[1.618/1] w-full"
                    />
                  ))}
                </div>
              ) : sortedShelves.length > 0 ? (
                <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                  {sortedShelves.map((shelf) => (
                    <motion.div
                      key={shelf.id}
                      layoutId={`shelf-card-${shelf.id}`}
                      layout
                      transition={{
                        type: "spring",
                        stiffness: 300,
                        damping: 30,
                      }}
                    >
                      <Link href={shelfPath(shelf)}>
                        <ShelfCard {...shelf} />
                      </Link>
                    </motion.div>
                  ))}

                  {/* Plus Create New Shelf Card inside the grid */}
                  {!searchQuery && isAuthenticated && !isGuest && (
                    <motion.button
                      layout
                      layoutId="add-shelf-btn"
                      onClick={() => handleModalOpen()}
                      className="w-full flex flex-col items-center justify-center border border-dashed border-border/80 dark:border-zinc-800/80 rounded-2xl bg-zinc-50/5 hover:bg-zinc-100/10 dark:bg-zinc-950/5 dark:hover:bg-zinc-900/10 transition-all duration-300 gap-2 text-muted-foreground hover:text-foreground cursor-pointer text-sm font-bold shadow-sm select-none aspect-[3/2] md:aspect-[1.618/1]"
                    >
                      <Plus className="size-5 text-primary" />
                      <span>{t("shelves.addShelf")}</span>
                    </motion.button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                  {/* Plus Create New Shelf Card when no shelves exist */}
                  {!searchQuery && isAuthenticated && !isGuest && (
                    <motion.button
                      layout
                      layoutId="add-shelf-btn"
                      onClick={() => handleModalOpen()}
                      className="w-full flex flex-col items-center justify-center border border-dashed border-border/80 dark:border-zinc-800/80 rounded-2xl bg-zinc-50/5 hover:bg-zinc-100/10 dark:bg-zinc-950/5 dark:hover:bg-zinc-900/10 transition-all duration-300 gap-2 text-muted-foreground hover:text-foreground cursor-pointer text-sm font-bold shadow-sm select-none aspect-[3/2] md:aspect-[1.618/1]"
                    >
                      <Plus className="size-5 text-primary" />
                      <span>{t("shelves.addShelf")}</span>
                    </motion.button>
                  )}
                  {!searchQuery && (!isAuthenticated || isGuest) && (
                    <div className="col-span-full text-xs text-muted-foreground italic py-6 select-none">
                      {t("shelves.noShelves")}
                    </div>
                  )}
                  {searchQuery && (
                    <p className="text-xs text-muted-foreground italic col-span-full">
                      {t("common.noResults")}
                    </p>
                  )}
                </div>
              )}
            </div>

            {searchQuery ? (
              /* Search Results Additional Sections */
              <>
                {/* Matching Items Grid */}
                <div className="flex flex-col gap-3 mt-2">
                  <h2 className="text-lg font-bold tracking-tight text-foreground dark:text-zinc-200">
                    {t("items.title")}
                  </h2>
                  {isLoadingSearchItems ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4">
                      {Array.from({ length: 8 }).map((_, idx) => (
                        <Skeleton
                          key={idx}
                          className="rounded-2xl aspect-[1/1.4] w-full"
                        />
                      ))}
                    </div>
                  ) : searchItems && searchItems.length > 0 ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4">
                      {searchItems.map((item) => (
                        <Link
                          key={item.id}
                          href={itemPath(
                            item.shelf || { id: item.shelfId },
                            item,
                          )}
                        >
                          <ItemCard
                            {...item}
                            shelfType={item.shelf?.type}
                            cardFormat={item.shelf?.cardFormat}
                          />
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      {t("common.noResults")}
                    </p>
                  )}
                </div>
              </>
            ) : (
              /* Landing State Additional Sections */
              <>
                {/* Horizontal Recent Additions Row */}
                {recentItems && recentItems.length > 0 && (
                  <div className="flex flex-col gap-3 mt-2 w-full animate-fade-in duration-300">
                    <h2 className="text-lg font-black tracking-tight text-foreground dark:text-zinc-200 select-none">
                      {t("home.recentAdditions")}
                    </h2>
                    <div className="flex gap-4 overflow-x-auto pb-3 scrollbar-thin scrollbar-thumb-zinc-200 dark:scrollbar-thumb-zinc-800 scrollbar-track-transparent">
                      {recentItems.slice(0, RECENT_ITEMS_COUNT).map((item) => (
                        <div key={item.id} className="w-28 sm:w-32 shrink-0">
                          <Link
                            href={itemPath(
                              item.shelf || { id: item.shelfId },
                              item,
                            )}
                          >
                            <ItemCard
                              {...item}
                              shelfType={item.shelf?.type}
                              cardFormat={item.shelf?.cardFormat}
                            />
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {isFetchingRecent && (
                  <div className="flex flex-col gap-3 mt-2 w-full">
                    <Skeleton className="h-5 w-32 rounded-md" />
                    <div className="flex gap-4 overflow-x-auto pb-3">
                      {Array.from({ length: 6 }).map((_, idx) => (
                        <Skeleton
                          key={idx}
                          className="w-28 sm:w-32 rounded-2xl shrink-0"
                          style={{ aspectRatio: "1 / 1.4" }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </LayoutGroup>
        </div>
      </div>

      <ScanFAB />
    </div>
  );
}

export default function ShelvesPage() {
  const { t } = useLocale();
  return (
    <Suspense
      fallback={<div className="p-6 text-sm">{t("common.loading")}</div>}
    >
      <ShelvesComponent />
    </Suspense>
  );
}
