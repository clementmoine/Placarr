/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { toast } from "sonner";
import { fetchBarcodeProgressive } from "@/lib/client/scan/barcodeStream";
import {
  Search,
  Barcode,
  ExternalLink,
  Plus,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { useRouter } from "next/navigation";
import axios from "axios";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  cleanManualBarcode,
  ManualBarcodeEntry,
} from "@/components/ManualBarcodeEntry";
import { itemMatchesBarcodeQuery } from "@/core/collect/search";
import {
  isReceivablePresence,
  pickPreferredReceivableMatch,
  type ReceivableShelfItem,
} from "@/core/collect/receivableMatches";
import { isMetadataTitleAligned } from "@/core/enrich/titleMatching";

import { BaseModal } from "@/components/modals/BaseModal";
import { getMetadataPreview } from "@/lib/api/metadata";
import { runWithConcurrency } from "@/lib/async";
import { getShelves } from "@/lib/api/shelves";
import { getCoverImage } from "@/core/collect/media";
import { RemoteImage } from "@/components/RemoteImage";
import { ShelfTypeIcon } from "@/components/ShelfTypeIcon";
import {
  guessShelfFromBarcodeLookup,
  shelfSearchHintsFromBarcodePayload,
} from "@/core/identify/query";
import { buildBarcodePlaceholderItemName } from "@/core/collect/placeholderName";
import { saveItem } from "@/lib/api/items";
import { syncItemQueries } from "@/core/collect/queryCache";
import { cn } from "@/lib/shared/utils";
import { findShelfByRouteKey, itemPath } from "@/lib/routing/slugs";
import type { MetadataResult } from "@/types/metadataProvider";

function resolveQuickScanCustomTitle(
  customName: string,
  barcode: string,
): string | null {
  const trimmed = customName.trim();
  if (trimmed) return trimmed;

  const cleaned = cleanManualBarcode(barcode);
  if (cleaned.replace(/\D/g, "").length >= 8) {
    return buildBarcodePlaceholderItemName(cleaned);
  }

  return null;
}

type QuickScanResult = {
  id: string;
  title: string;
  imageUrl: string | null;
  placeholderImageUrl?: string | null;
  imageSource: "barcode" | "metadata" | "none";
  shelfType?: string | null;
  isHydrating: boolean;
  metadataPreview?: MetadataResult | null;
};

type ExistingQuickItem = {
  id: string;
  name: string;
  shelfId: string;
  condition: string;
  barcode?: string | null;
  printKey?: string | null;
  presence?: string | null;
  absenceReason?: string | null;
  metadataId?: string | null;
  imageUrl?: string | null;
  shelf?: {
    id: string;
    name: string;
  } | null;
};

function isOwnedItemCompletable(
  item: ExistingQuickItem,
  scannedBarcode: string,
): boolean {
  return (
    !isReceivablePresence(item.presence) &&
    Boolean(scannedBarcode.trim()) &&
    !item.barcode?.trim()
  );
}

function asReceivable(item: ExistingQuickItem): ReceivableShelfItem {
  return {
    id: item.id,
    name: item.name,
    barcode: item.barcode,
    printKey: item.printKey,
    presence: item.presence,
    absenceReason: item.absenceReason,
  };
}

const MIN_BACKGROUND_LOADING_MS = 250;

export function QuickScanModal({
  isOpen,
  onClose,
  barcode,
  defaultShelfId,
  onSelectProduct,
}: {
  isOpen: boolean;
  onClose: () => void;
  barcode: string;
  defaultShelfId?: string;
  onSelectProduct: (product: {
    name: string;
    imageUrl: string | null;
    barcode: string;
    shelfId?: string;
    metadataPreview?: MetadataResult | null;
  }) => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [selectedShelfId, setSelectedShelfId] = useState<string>("");
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isRevalidating, setIsRevalidating] = useState<boolean>(false);
  const [completingItemId, setCompletingItemId] = useState<string | null>(null);
  const [results, setResults] = useState<QuickScanResult[]>([]);
  const [customName, setCustomName] = useState<string>("");
  const [guessedShelfId, setGuessedShelfId] = useState<string | null>(null);
  const [estimatedPrices, setEstimatedPrices] = useState<{
    priceNew: number | null;
    priceUsed: number | null;
    priceUsedCIB: number | null;
  } | null>(null);
  const [activeBarcode, setActiveBarcode] = useState<string>("");
  const [barcodeInput, setBarcodeInput] = useState<string>("");
  const activeLookupKeyRef = useRef<string>("");
  const skipNextLookupForAutoShelfRef = useRef(false);

  // Get user's shelves (lite — picker doesn't need bestItem covers)
  const { data: shelves } = useQuery({
    queryKey: ["shelves", "picker"],
    queryFn: () => getShelves(null, { lite: true }),
    enabled: isOpen,
  });

  // Query if the user already owns an item with this barcode
  const { data: existingItems } = useQuery<ExistingQuickItem[]>({
    queryKey: ["existingItems", activeBarcode],
    queryFn: async () => {
      const { data } = await axios.get("/api/items", {
        params: {
          q: activeBarcode,
          barcodeExact: "true",
          includeMetadata: "false",
        },
      });
      return data as ExistingQuickItem[];
    },
    enabled: isOpen && !!activeBarcode,
  });

  // Items possédés retrouvés par le TITRE résolu du scan : couvre les ajouts
  // faits SANS code-barres, invisibles au match barcodeExact ci-dessus. La
  // recherche `q=` du serveur matche nom + aliases + titre metadata.
  const primaryResultTitle = results[0]?.title?.trim() || null;
  const { data: titleMatchedItems } = useQuery<ExistingQuickItem[]>({
    queryKey: ["existingItemsByTitle", primaryResultTitle],
    queryFn: async () => {
      const { data } = await axios.get("/api/items", {
        params: {
          q: primaryResultTitle,
          includeMetadata: "false",
        },
      });
      return data as ExistingQuickItem[];
    },
    enabled: isOpen && !!primaryResultTitle,
  });

  const ownedCandidates = useMemo(() => {
    const byId = new Map<string, ExistingQuickItem>();
    for (const item of existingItems ?? []) {
      byId.set(item.id, item);
    }
    for (const item of titleMatchedItems ?? []) {
      // Seuls les items SANS code-barres sont candidats via le titre : un item
      // avec un autre code-barres est un autre exemplaire/édition.
      if (!item.barcode?.trim() && !byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }
    return [...byId.values()];
  }, [existingItems, titleMatchedItems]);

  const defaultShelf = defaultShelfId
    ? findShelfByRouteKey(shelves, defaultShelfId)
    : undefined;

  // Automatically select the current shelf when the quick scan starts from one
  // — ajusté pendant le render (pattern « adjust state when props change »).
  const shelfSyncKey = isOpen ? defaultShelf?.id || "" : null;
  const [prevShelfSyncKey, setPrevShelfSyncKey] = useState(shelfSyncKey);
  if (prevShelfSyncKey !== shelfSyncKey) {
    setPrevShelfSyncKey(shelfSyncKey);
    if (shelfSyncKey !== null) setSelectedShelfId(shelfSyncKey);
  }

  const activeShelf = shelves?.find((s) => s.id === selectedShelfId);
  const shelfType = activeShelf?.type;
  const isResolvingShelves = isOpen && !shelves;
  const isResolvingDefaultShelf = !!defaultShelfId && !shelves;
  const platformContext = activeShelf?.name || null;

  const barcodeSyncKey = isOpen ? barcode : null;
  const [prevBarcodeSyncKey, setPrevBarcodeSyncKey] = useState(barcodeSyncKey);
  if (prevBarcodeSyncKey !== barcodeSyncKey) {
    setPrevBarcodeSyncKey(barcodeSyncKey);
    if (barcodeSyncKey !== null) {
      const cleanedBarcode = cleanManualBarcode(barcodeSyncKey);
      setActiveBarcode(cleanedBarcode);
      setBarcodeInput(cleanedBarcode);
    }
  }

  const hydrateResultImages = useCallback(
    async (
      lookupKey: string,
      code: string,
      type: string,
      platform: string | null,
      shelfName: string | null,
      initialResults: QuickScanResult[],
    ) => {
      const toHydrate = initialResults;
      await runWithConcurrency(toHydrate, 2, async (result) => {
        try {
          const metadata = await getMetadataPreview(
            result.title,
            type,
            code,
            platform,
            shelfName,
          );
          if (activeLookupKeyRef.current !== lookupKey) return;
          const hydratedImageUrl = metadata
            ? getCoverImage({ metadata })
            : null;
          setResults((prev) =>
            prev.map((entry) => {
              if (entry.id !== result.id) return entry;
              if (hydratedImageUrl) {
                return {
                  ...entry,
                  imageUrl: hydratedImageUrl,
                  imageSource: "metadata",
                  isHydrating: false,
                  metadataPreview: metadata || null,
                };
              }
              return {
                ...entry,
                isHydrating: false,
                metadataPreview: metadata || null,
              };
            }),
          );
        } catch (error) {
          if (activeLookupKeyRef.current !== lookupKey) return;
          console.warn(
            `[QuickScan] Metadata preview failed for "${result.title}"`,
            error,
          );
          setResults((prev) =>
            prev.map((entry) =>
              entry.id === result.id ? { ...entry, isHydrating: false } : entry,
            ),
          );
        }
      });
    },
    [],
  );

  const applyLookupResponse = useCallback(
    (
      payload: any,
      lookupKey: string,
      code: string,
      requestedType?: string,
      options: {
        suppressNoMatchToast?: boolean;
        keepPreviousResultsOnNoMatches?: boolean;
      } = {},
    ) => {
      if (activeLookupKeyRef.current !== lookupKey) {
        return { hasMatches: false, usedCache: false };
      }

      const matches = payload?.matches || [];
      const suggestions = payload?.suggestions || [];
      const cleanName = payload?.cleanName;
      const rawNames = payload?.rawNames || [];
      const resolvedShelfType = payload?.shelfType as string | undefined;
      const platformKey = payload?.platformKey;
      const metadataType = requestedType || resolvedShelfType;
      const usedCache =
        typeof payload?.provider === "string" &&
        /canonical-v\d+/i.test(payload.provider);

      if (matches.length === 0) {
        if (!options.suppressNoMatchToast) {
          toast.info(t("scanner.noMatches"));
        }
        if (!options.keepPreviousResultsOnNoMatches) {
          setResults([]);
          setGuessedShelfId(null);
        }
        return { hasMatches: false, usedCache };
      }

      const resolvedList: QuickScanResult[] = matches.map(
        (m: any, index: number) => {
          const shouldHideBarcodeImage = metadataType === "games";
          return {
            id: `${index}:${m.name || "match"}`,
            title: m.name,
            imageUrl: shouldHideBarcodeImage ? null : m.coverUrl || null,
            placeholderImageUrl: shouldHideBarcodeImage
              ? m.coverUrl || null
              : null,
            imageSource:
              m.coverUrl && !shouldHideBarcodeImage ? "barcode" : "none",
            shelfType: metadataType || resolvedShelfType || null,
            isHydrating: Boolean(metadataType),
            metadataPreview: null,
          };
        },
      );
      setResults((previousResults) => {
        const previousByTitle = new Map(
          previousResults.map((entry) => [
            entry.title.toLowerCase().trim(),
            entry,
          ]),
        );
        return resolvedList.map((entry) => {
          const previous = previousByTitle.get(
            entry.title.toLowerCase().trim(),
          );
          if (!previous?.metadataPreview) return entry;
          return {
            ...entry,
            imageUrl: previous.imageUrl || entry.imageUrl,
            imageSource:
              previous.imageSource === "metadata"
                ? previous.imageSource
                : entry.imageSource,
            isHydrating: false,
            metadataPreview: previous.metadataPreview,
          };
        });
      });
      // Try to guess shelf from rawNames, cleanName, suggestions. The backend
      // surfaces the physical-format clue ("LaserDisc"/"VHS"…) as a separate
      // cached `mediaFormat` field (NOT in rawNames, so it never shows as a
      // candidate item); brand/category facts (Disney Junior, DVD) join it so a
      // matching format shelf is recommended over a generic same-type one.
      const shelfHints = shelfSearchHintsFromBarcodePayload(payload || {});
      const allSearchNames = Array.from(
        new Set([
          ...shelfHints,
          ...(cleanName ? [cleanName] : []),
          ...rawNames,
          ...suggestions,
          ...matches.map((m: any) => m.name),
        ]),
      ).filter(Boolean) as string[];
      let guessedId: string | null = null;
      let guessedPlatformContext = platformContext;
      if (shelves && shelves.length > 0) {
        const fallbackShelfId = selectedShelfId || defaultShelf?.id || null;
        const shelfGuess = guessShelfFromBarcodeLookup({
          shelfType: metadataType || resolvedShelfType || null,
          platformKey,
          searchNames: allSearchNames,
          shelves,
          preferredShelfId: fallbackShelfId,
        });
        guessedId = shelfGuess?.shelfId ?? fallbackShelfId;
        guessedPlatformContext =
          shelves.find((s) => s.id === guessedId)?.name ||
          guessedPlatformContext;
      }

      setGuessedShelfId(guessedId);
      setEstimatedPrices({
        priceNew: payload?.priceNew ?? null,
        priceUsed: payload?.priceUsed ?? null,
        priceUsedCIB: payload?.priceUsedCIB ?? null,
      });
      if (guessedId && guessedId !== selectedShelfId) {
        skipNextLookupForAutoShelfRef.current = true;
        setSelectedShelfId(guessedId);
      }
      if (metadataType) {
        void hydrateResultImages(
          lookupKey,
          code,
          metadataType,
          platformKey || null,
          guessedPlatformContext || null,
          resolvedList,
        );
      }
      return { hasMatches: true, usedCache };
    },
    [
      t,
      shelves,
      selectedShelfId,
      defaultShelf?.id,
      hydrateResultImages,
      platformContext,
    ],
  );

  const performBarcodeLookup = useCallback(
    async (code: string, type?: string) => {
      if (!code) return;
      const lookupKey = `${code}|${type || "generic"}|${Date.now()}`;
      activeLookupKeyRef.current = lookupKey;
      setIsSearching(true);
      setIsRevalidating(false);
      setResults([]);
      setCustomName("");
      setGuessedShelfId(null);
      setEstimatedPrices(null);

      try {
        const params = new URLSearchParams({ q: code });
        if (type) params.set("type", type);
        // Scan progressif : chaque vague de réponses s'affiche tout de suite,
        // en état de chargement ; le résultat final, complet et trié, la
        // remplace.
        const data = await fetchBarcodeProgressive(params, (partial) => {
          if (activeLookupKeyRef.current !== lookupKey) return;
          applyLookupResponse(partial, lookupKey, code, type, {
            suppressNoMatchToast: true,
            keepPreviousResultsOnNoMatches: true,
          });
          setIsSearching(false);
          setIsRevalidating(true);
        });
        if (activeLookupKeyRef.current !== lookupKey) return;

        setIsRevalidating(false);
        const initial = applyLookupResponse(data, lookupKey, code, type);
        if (activeLookupKeyRef.current !== lookupKey) return;
        setIsSearching(false);

        // Stale-while-revalidate: if response likely comes from cache, refresh silently.
        if (initial.hasMatches && initial.usedCache) {
          setIsRevalidating(true);
          const refreshStartedAt = Date.now();
          try {
            const refreshParams = new URLSearchParams({
              q: code,
              refresh: "1",
            });
            if (type) refreshParams.set("type", type);
            const refreshRes = await axios.get(
              `/api/barcode?${refreshParams.toString()}`,
            );
            if (activeLookupKeyRef.current !== lookupKey) return;

            applyLookupResponse(refreshRes.data, lookupKey, code, type, {
              suppressNoMatchToast: true,
              keepPreviousResultsOnNoMatches: true,
            });
          } catch (refreshError) {
            if (activeLookupKeyRef.current !== lookupKey) return;
            console.warn(
              "[QuickScan] Background refresh failed:",
              refreshError,
            );
          } finally {
            const elapsed = Date.now() - refreshStartedAt;
            if (elapsed < MIN_BACKGROUND_LOADING_MS) {
              await new Promise((resolve) =>
                setTimeout(resolve, MIN_BACKGROUND_LOADING_MS - elapsed),
              );
            }
            if (activeLookupKeyRef.current === lookupKey) {
              setIsRevalidating(false);
            }
          }
        }
      } catch (error) {
        if (activeLookupKeyRef.current !== lookupKey) return;
        console.error("Barcode lookup failed:", error);
        toast.error(t("scanner.error"));
        setGuessedShelfId(null);
      } finally {
        if (activeLookupKeyRef.current === lookupKey) {
          setIsSearching(false);
          setIsRevalidating(false);
        }
      }
    },
    [t, applyLookupResponse],
  );

  // Trigger lookup when modal opens or shelf category changes
  useEffect(() => {
    if (
      isOpen &&
      activeBarcode &&
      !isResolvingShelves &&
      !isResolvingDefaultShelf
    ) {
      if (skipNextLookupForAutoShelfRef.current) {
        skipNextLookupForAutoShelfRef.current = false;
        return;
      }
      performBarcodeLookup(activeBarcode, shelfType);
    }
  }, [
    isOpen,
    activeBarcode,
    shelfType,
    isResolvingShelves,
    isResolvingDefaultShelf,
    performBarcodeLookup,
  ]);

  const handleManualBarcodeSubmit = useCallback(
    (code: string) => {
      setBarcodeInput(code);
      if (code === activeBarcode) {
        performBarcodeLookup(code, shelfType);
        return;
      }
      setActiveBarcode(code);
    },
    [activeBarcode, performBarcodeLookup, shelfType],
  );

  const handleClose = useCallback(() => {
    activeLookupKeyRef.current = "";
    skipNextLookupForAutoShelfRef.current = false;
    setIsSearching(false);
    setIsRevalidating(false);
    setCustomName("");
    setGuessedShelfId(null);
    setEstimatedPrices(null);
    setActiveBarcode("");
    setBarcodeInput("");
    setSelectedShelfId("");
    setCompletingItemId(null);
    onClose();
  }, [onClose]);

  const handleSelectProduct = useCallback(
    (product: {
      title: string;
      imageUrl: string | null;
      imageSource?: QuickScanResult["imageSource"];
      shelfType?: string | null;
      metadataPreview?: MetadataResult | null;
    }) => {
      const shelfGuess =
        guessedShelfId ||
        guessShelfFromBarcodeLookup({
          searchNames: [product.title],
          shelves: shelves || [],
          preferredShelfId: selectedShelfId || defaultShelf?.id || null,
        })?.shelfId ||
        selectedShelfId ||
        defaultShelf?.id ||
        "";
      const productShelfType =
        product.shelfType ||
        shelves?.find((s) => s.id === shelfGuess)?.type ||
        activeShelf?.type ||
        null;
      const shouldLetMetadataOwnImage = productShelfType === "games";

      onSelectProduct({
        name: product.title,
        imageUrl: shouldLetMetadataOwnImage ? null : product.imageUrl,
        barcode: activeBarcode,
        shelfId: shelfGuess || undefined,
        metadataPreview: product.metadataPreview || null,
      });
    },
    [
      activeBarcode,
      selectedShelfId,
      defaultShelf?.id,
      shelves,
      guessedShelfId,
      activeShelf?.type,
      onSelectProduct,
    ],
  );

  const submitCustomItem = useCallback(
    (customNameValue: string) => {
      const title = resolveQuickScanCustomTitle(customNameValue, activeBarcode);
      if (!title) return;
      handleSelectProduct({ title, imageUrl: null });
    },
    [activeBarcode, handleSelectProduct],
  );

  const canAddCustomItem = useMemo(
    () => resolveQuickScanCustomTitle(customName, activeBarcode) !== null,
    [customName, activeBarcode],
  );

  const canAddBarcodeOnly = useMemo(
    () => resolveQuickScanCustomTitle("", activeBarcode) !== null,
    [activeBarcode],
  );

  const handleCompleteOwnedItem = useCallback(
    async (ownedItem: ExistingQuickItem) => {
      if (!activeBarcode.trim()) return;

      setCompletingItemId(ownedItem.id);
      try {
        const updated = await saveItem({
          id: ownedItem.id,
          barcode: activeBarcode,
          currentShelfId: ownedItem.shelfId,
          refreshMetadata: true,
        });

        await syncItemQueries(queryClient, updated, [ownedItem.shelfId]);
        toast.success(t("scanner.completeSuccess"));
        handleClose();
        router.push(
          itemPath(ownedItem.shelf || { id: ownedItem.shelfId }, updated),
        );
      } catch (error) {
        console.error("Failed to complete owned item:", error);
        toast.error(t("scanner.completeFailed"));
      } finally {
        setCompletingItemId(null);
      }
    },
    [activeBarcode, handleClose, queryClient, router, t],
  );

  const handleReceiveAwaitedItem = useCallback(
    async (item: ExistingQuickItem) => {
      setCompletingItemId(item.id);
      try {
        const updated = await saveItem({
          id: item.id,
          presence: "owned",
          ...(activeBarcode.trim() && !item.barcode?.trim()
            ? { barcode: activeBarcode }
            : {}),
          currentShelfId: item.shelfId,
        } as Parameters<typeof saveItem>[0]);
        await syncItemQueries(queryClient, updated, [item.shelfId]);
        toast.success(t("scanner.receiveSuccess"));
        handleClose();
        router.push(itemPath(item.shelf || { id: item.shelfId }, updated));
      } catch (error) {
        console.error("Failed to receive awaited item:", error);
        toast.error(t("scanner.receiveFailed"));
      } finally {
        setCompletingItemId(null);
      }
    },
    [activeBarcode, handleClose, queryClient, router, t],
  );

  const getOwnedStatusForProduct = (productTitle: string) => {
    if (!ownedCandidates.length) return null;

    const barcodeMatches = ownedCandidates.filter((item) =>
      itemMatchesBarcodeQuery(item.barcode, activeBarcode),
    );
    const preferredReceivable = pickPreferredReceivableMatch(
      barcodeMatches
        .filter((item) => isReceivablePresence(item.presence))
        .map(asReceivable),
    );
    if (preferredReceivable) {
      return (
        barcodeMatches.find((item) => item.id === preferredReceivable.id) ??
        null
      );
    }
    if (barcodeMatches[0]) return barcodeMatches[0];

    const titleMatches = ownedCandidates.filter(
      (item) =>
        !item.barcode?.trim() &&
        isMetadataTitleAligned({ title: item.name }, [productTitle], 0.58),
    );
    const titleReceivable = pickPreferredReceivableMatch(
      titleMatches
        .filter((item) => isReceivablePresence(item.presence))
        .map(asReceivable),
    );
    if (titleReceivable) {
      return (
        titleMatches.find((item) => item.id === titleReceivable.id) ?? null
      );
    }
    return titleMatches[0] ?? null;
  };

  const hasExistingItems = Boolean(ownedCandidates.length);

  // Barcode-level scan insights shown above the candidate list.
  const formatEuroFromCents = (cents?: number | null) =>
    typeof cents === "number" && cents > 0
      ? `${(cents / 100).toFixed(2)} €`
      : null;
  const estimatedType = results[0]?.shelfType ?? null;
  const estimatedShelfName = guessedShelfId
    ? (shelves?.find((s) => s.id === guessedShelfId)?.name ?? null)
    : null;
  const estimatedNewValue = formatEuroFromCents(estimatedPrices?.priceNew);
  const estimatedUsedValue = formatEuroFromCents(
    estimatedType === "games"
      ? (estimatedPrices?.priceUsedCIB ?? estimatedPrices?.priceUsed)
      : estimatedPrices?.priceUsed,
  );
  const hasEstimatedValue = Boolean(estimatedNewValue || estimatedUsedValue);
  // While the lookup (or its background revalidation) is running, the value may
  // still be streaming in from the providers captured at scan time.
  const isResolvingValue =
    (isSearching || isRevalidating) && !hasEstimatedValue;

  const shouldShowSuggestionsSkeleton =
    (isResolvingShelves || isSearching || isRevalidating) &&
    results.length === 0;

  const renderSuggestionSkeletons = (count = 3) => (
    <div className="flex flex-col gap-2.5">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={`quick-scan-skeleton-${index}`}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-zinc-50/50 dark:bg-zinc-900/20 border border-border/40 rounded-2xl"
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <Skeleton className="w-12 h-16 rounded-xl shrink-0 bg-zinc-200/80 dark:bg-zinc-800/70" />
            <div className="flex flex-col gap-1.5 min-w-0 flex-1">
              <Skeleton className="h-4 w-5/6 rounded-md bg-zinc-200/80 dark:bg-zinc-800/70" />
              <Skeleton className="h-3 w-1/2 rounded-md bg-zinc-200/70 dark:bg-zinc-800/60" />
            </div>
          </div>
          <div className="flex gap-2 shrink-0 w-full sm:w-auto mt-2 sm:mt-0">
            <Skeleton className="h-10 sm:h-9 w-full sm:w-24 rounded-xl bg-zinc-200/80 dark:bg-zinc-800/70" />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={handleClose}
      title={
        <div className="flex items-center gap-2">
          <Barcode className="size-5" />
          <span>{t("scanner.quickScan")}</span>
        </div>
      }
      size="lg"
      footer={null}
    >
      <div className="flex flex-col gap-4">
        <ManualBarcodeEntry
          value={barcodeInput}
          onValueChange={setBarcodeInput}
          onSubmit={handleManualBarcodeSubmit}
          disabled={isResolvingShelves || isSearching}
          shelfType={shelfType}
        />

        <div className="flex flex-col gap-3 mt-2">
          {!activeBarcode ? (
            <p className="text-xs text-muted-foreground italic select-none py-4">
              {t("scanner.manualBarcodeHelp")}
            </p>
          ) : shouldShowSuggestionsSkeleton && !hasExistingItems ? (
            <div className="flex flex-col gap-2.5 py-1">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide select-none">
                {t("scanner.searching")}
              </span>
              {renderSuggestionSkeletons()}
            </div>
          ) : results.length > 0 ? (
            <div className="flex flex-col gap-2.5">
              {results.map((product) => {
                const ownedItem = getOwnedStatusForProduct(product.title);
                const isOwned = !!ownedItem;
                const isReceivable =
                  isOwned &&
                  ownedItem &&
                  isReceivablePresence(ownedItem.presence);
                const canComplete =
                  isOwned &&
                  ownedItem &&
                  isOwnedItemCompletable(ownedItem, activeBarcode);
                const isCompleting = completingItemId === ownedItem?.id;

                return (
                  <div
                    key={product.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-zinc-50/50 dark:bg-zinc-900/20 hover:bg-zinc-100/50 dark:hover:bg-zinc-800/20 border border-border/40 rounded-2xl transition-all duration-300 group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      {product.imageUrl ? (
                        <RemoteImage
                          src={product.imageUrl}
                          alt=""
                          className="w-12 h-16 rounded-xl object-cover shrink-0 bg-muted/10 border border-border/50 shadow-sm transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : product.placeholderImageUrl && product.isHydrating ? (
                        <div className="relative w-12 h-16 rounded-xl shrink-0 overflow-hidden bg-muted/10 border border-border/50 shadow-sm">
                          <RemoteImage
                            src={product.placeholderImageUrl}
                            alt=""
                            className="w-full h-full object-cover blur-[2px] scale-105 opacity-80"
                          />
                          <div className="absolute inset-0 bg-background/15 animate-pulse" />
                        </div>
                      ) : product.isHydrating ? (
                        <Skeleton className="w-12 h-16 rounded-xl shrink-0 bg-zinc-200/80 dark:bg-zinc-800/70" />
                      ) : (
                        <div className="w-12 h-16 rounded-xl bg-zinc-100 dark:bg-zinc-950/20 shrink-0 border border-border/50 shadow-sm flex items-center justify-center">
                          <Search className="size-5 text-muted-foreground/50" />
                        </div>
                      )}
                      <div className="flex flex-col min-w-0 gap-1.5">
                        <span className="text-sm font-bold text-foreground leading-tight group-hover:text-primary transition-colors line-clamp-2">
                          {product.title}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 select-none">
                          {isOwned && ownedItem && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-black border",
                                isReceivable || canComplete
                                  ? "bg-amber-500/10 dark:bg-amber-500/5 text-amber-700 dark:text-amber-400 border-amber-500/20 dark:border-amber-500/10"
                                  : "bg-emerald-500/10 dark:bg-emerald-500/5 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 dark:border-emerald-500/10",
                              )}
                            >
                              {isReceivable
                                ? t("scanner.awaitedHint").replace(
                                    "{shelf}",
                                    ownedItem.shelf?.name || "Placarr",
                                  )
                                : canComplete
                                  ? t("scanner.alreadyIncomplete").replace(
                                      "{shelf}",
                                      ownedItem.shelf?.name || "Placarr",
                                    )
                                  : `${t("scanner.alreadyIn")} ${ownedItem.shelf?.name}`}
                            </span>
                          )}
                          {(product.shelfType || estimatedType) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100/70 dark:bg-zinc-900/40 text-foreground/80 border border-border/40">
                              <ShelfTypeIcon
                                type={product.shelfType || estimatedType}
                                className="size-3"
                              />
                              {t(
                                `shelf.type.${product.shelfType || estimatedType}`,
                              ) ||
                                product.shelfType ||
                                estimatedType}
                            </span>
                          )}
                          {estimatedShelfName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100/70 dark:bg-zinc-900/40 text-foreground/80 border border-border/40">
                              <span className="opacity-60">
                                {t("scanner.estimatedShelf")}
                              </span>
                              {estimatedShelfName}
                            </span>
                          )}
                          {hasEstimatedValue ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/10 dark:bg-emerald-500/5 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 dark:border-emerald-500/10">
                              {estimatedNewValue && (
                                <span>
                                  <span className="opacity-60">
                                    {t("items.priceNew")}
                                  </span>{" "}
                                  {estimatedNewValue}
                                </span>
                              )}
                              {estimatedNewValue && estimatedUsedValue && (
                                <span className="opacity-40">·</span>
                              )}
                              {estimatedUsedValue && (
                                <span>
                                  <span className="opacity-60">
                                    {t("items.priceUsed")}
                                  </span>{" "}
                                  {estimatedUsedValue}
                                </span>
                              )}
                            </span>
                          ) : isResolvingValue ? (
                            <Skeleton className="h-[18px] w-24 rounded-full bg-emerald-500/10 dark:bg-emerald-500/5 border border-emerald-500/20 dark:border-emerald-500/10" />
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 shrink-0 w-full sm:w-auto mt-2 sm:mt-0">
                      {isOwned && ownedItem && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            handleClose();
                            router.push(
                              itemPath(
                                ownedItem.shelf || { id: ownedItem.shelfId },
                                ownedItem,
                              ),
                            );
                          }}
                          className="h-10 sm:h-9 px-4 sm:px-3 rounded-xl text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 border border-border/40 cursor-pointer w-full sm:w-auto flex items-center justify-center shadow-sm"
                          title={t("scanner.viewExisting")}
                        >
                          <ExternalLink className="size-3.5 mr-1.5" />
                          {t("scanner.viewExisting") || "Consulter"}
                        </Button>
                      )}
                      {isReceivable && ownedItem && (
                        <Button
                          size="sm"
                          onClick={() =>
                            void handleReceiveAwaitedItem(ownedItem)
                          }
                          disabled={Boolean(completingItemId)}
                          className="h-10 sm:h-9 px-4 sm:px-3 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/95 cursor-pointer shadow-sm flex items-center justify-center w-full sm:w-auto"
                        >
                          {isCompleting ? (
                            <Loader2 className="size-4 mr-1.5 shrink-0 animate-spin" />
                          ) : null}
                          {t("scanner.sessionReceive")}
                        </Button>
                      )}
                      {canComplete && ownedItem && (
                        <Button
                          size="sm"
                          onClick={() =>
                            void handleCompleteOwnedItem(ownedItem)
                          }
                          disabled={Boolean(completingItemId)}
                          className="h-10 sm:h-9 px-4 sm:px-3 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/95 cursor-pointer shadow-sm flex items-center justify-center w-full sm:w-auto"
                        >
                          {isCompleting ? (
                            <Loader2 className="size-4 mr-1.5 shrink-0 animate-spin" />
                          ) : (
                            <Sparkles className="size-4 mr-1.5 shrink-0" />
                          )}
                          {t("scanner.complete")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={
                          canComplete || isReceivable ? "outline" : "default"
                        }
                        onClick={() => handleSelectProduct(product)}
                        className={cn(
                          "h-10 sm:h-9 px-4 sm:px-3 rounded-xl text-xs font-bold cursor-pointer shadow-sm flex items-center justify-center w-full sm:w-auto",
                          canComplete || isReceivable
                            ? "border-border/60 bg-background hover:bg-zinc-100 dark:hover:bg-zinc-900"
                            : "bg-primary text-primary-foreground hover:bg-primary/95",
                        )}
                      >
                        <Plus className="size-4 mr-1.5 shrink-0" />
                        {isOwned
                          ? t("scanner.addAnotherCopy")
                          : t("common.add") || "Ajouter"}
                      </Button>
                    </div>
                  </div>
                );
              })}

              {isRevalidating && (
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide select-none">
                    {t("scanner.searching")}
                  </span>
                  {renderSuggestionSkeletons(1)}
                </div>
              )}

              {/* Inline Manual Add Form for Quick Adding Custom items */}
              <div className="flex flex-col gap-2.5 pt-4 border-t border-border/40 mt-3">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider select-none">
                  {t("scanner.addItem") || "Ajouter un objet personnalisé"}
                </span>
                <div className="relative flex items-center">
                  <Input
                    type="text"
                    placeholder={t("scanner.customName") || "Nom de l'objet..."}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="w-full bg-zinc-50 dark:bg-zinc-950/20 pr-24 text-xs h-10 border-border/60 focus-visible:ring-1 focus-visible:ring-primary rounded-xl"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && canAddCustomItem) {
                        submitCustomItem(customName);
                      }
                    }}
                  />
                  <Button
                    onClick={() => submitCustomItem(customName)}
                    disabled={!canAddCustomItem}
                    size="sm"
                    className="absolute right-1 h-8 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/95 cursor-pointer flex items-center"
                  >
                    <Plus className="size-3.5 mr-1" />
                    {t("common.add") || "Ajouter"}
                  </Button>
                </div>
                {activeBarcode.trim() && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => submitCustomItem("")}
                    disabled={!canAddBarcodeOnly}
                    className="h-9 rounded-xl text-xs font-semibold border-border/60 cursor-pointer"
                  >
                    <Plus className="size-3.5 mr-1.5" />
                    {t("scanner.addBarcodeOnly")}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {hasExistingItems && (
                <div className="flex flex-col gap-2.5">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider select-none">
                    {ownedCandidates.some((item) =>
                      isOwnedItemCompletable(item, activeBarcode),
                    )
                      ? t("scanner.alreadyOwnIncomplete")
                      : t("scanner.alreadyOwn")}
                  </span>
                  {ownedCandidates.map((existItem) => {
                    const canComplete = isOwnedItemCompletable(
                      existItem,
                      activeBarcode,
                    );
                    const isCompleting = completingItemId === existItem.id;

                    return (
                      <div
                        key={existItem.id}
                        className="flex items-center justify-between gap-4 p-3 bg-zinc-50/50 dark:bg-zinc-900/20 border border-border/40 rounded-2xl"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {existItem.imageUrl ? (
                            <RemoteImage
                              src={existItem.imageUrl}
                              alt=""
                              className="w-12 h-16 rounded-xl object-cover shrink-0 bg-muted/10 border border-border/50 shadow-sm"
                            />
                          ) : (
                            <div className="w-12 h-16 rounded-xl bg-zinc-100 dark:bg-zinc-950/20 shrink-0 border border-border/50 shadow-sm flex items-center justify-center">
                              <Search className="size-5 text-muted-foreground/50" />
                            </div>
                          )}
                          <div className="flex flex-col min-w-0 gap-1">
                            <span className="text-sm font-bold text-foreground truncate">
                              {existItem.name}
                            </span>
                            <span className="text-[10px] text-muted-foreground capitalize select-none font-medium">
                              {t("items.shelf")}:{" "}
                              {existItem.shelf?.name || "Placarr"} (
                              {existItem.condition})
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                          {canComplete ? (
                            <Button
                              size="sm"
                              onClick={() =>
                                void handleCompleteOwnedItem(existItem)
                              }
                              disabled={Boolean(completingItemId)}
                              className="h-9 px-3 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/95 cursor-pointer"
                            >
                              {isCompleting ? (
                                <Loader2 className="size-3.5 mr-1 animate-spin" />
                              ) : (
                                <Sparkles className="size-3.5 mr-1" />
                              )}
                              {t("scanner.complete")}
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              handleClose();
                              router.push(
                                itemPath(
                                  existItem.shelf || { id: existItem.shelfId },
                                  existItem,
                                ),
                              );
                            }}
                            className="h-9 px-3 rounded-xl text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 border border-border/40 cursor-pointer"
                          >
                            <ExternalLink className="size-3.5 mr-1" />
                            {t("scanner.viewExisting") || "Consulter"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {shouldShowSuggestionsSkeleton && (
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide select-none">
                    {t("scanner.searching")}
                  </span>
                  {renderSuggestionSkeletons(hasExistingItems ? 1 : 2)}
                </div>
              )}

              {!hasExistingItems && !shouldShowSuggestionsSkeleton && (
                <p className="text-xs text-muted-foreground italic select-none py-4">
                  {t("scanner.noMatches")}
                </p>
              )}

              {/* Custom Item Form */}
              <div className="flex flex-col gap-2.5 pt-4 border-t border-border/40 mt-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider select-none">
                  {t("scanner.addItem")}
                </span>
                <div className="relative flex items-center">
                  <Input
                    type="text"
                    placeholder={t("scanner.customName")}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="w-full bg-zinc-50 dark:bg-zinc-950/20 pr-24 text-xs h-10 border-border/60 focus-visible:ring-1 focus-visible:ring-primary rounded-xl"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && canAddCustomItem) {
                        submitCustomItem(customName);
                      }
                    }}
                  />
                  <Button
                    onClick={() => submitCustomItem(customName)}
                    disabled={!canAddCustomItem}
                    size="sm"
                    className="absolute right-1 h-8 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/95 cursor-pointer flex items-center"
                  >
                    <Plus className="size-3.5 mr-1" />
                    {t("common.add") || "Ajouter"}
                  </Button>
                </div>
                {activeBarcode.trim() && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => submitCustomItem("")}
                    disabled={!canAddBarcodeOnly}
                    className="h-9 rounded-xl text-xs font-semibold border-border/60 cursor-pointer"
                  >
                    <Plus className="size-3.5 mr-1.5" />
                    {t("scanner.addBarcodeOnly")}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </BaseModal>
  );
}
