"use client";

import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { ShelfTypeIcon } from "@/components/ShelfTypeIcon";
import { useParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type SyntheticEvent,
} from "react";

import Header from "@/components/Header";
import { PageFailure } from "@/components/PageFailure";
import { pageQueryFailure } from "@/lib/client/queryFailure";
import { Skeleton } from "@/components/ui/skeleton";
import nextDynamic from "next/dynamic";

const ItemModal = nextDynamic(
  () => import("@/components/modals/ItemModal").then((m) => m.ItemModal),
  { ssr: false },
);
const SealedDeclareModal = nextDynamic(
  () =>
    import("@/components/modals/SealedDeclareModal").then(
      (m) => m.SealedDeclareModal,
    ),
  { ssr: false },
);

import { getHeroImageLight } from "@/core/collect/mediaDisplay";
import { ItemPresenceTimeline } from "@/components/ItemPresenceTimeline";
import { ItemCatalogOrigin } from "@/components/ItemCatalogOrigin";
import { ItemTradeLinks } from "@/components/ItemTradeLinks";

import type { Shelf, Item } from "@/generated/prisma/browser";
import { useAccount } from "@/lib/client/hooks/useAccount";
import { useDocumentTitle } from "@/lib/client/hooks/useDocumentTitle";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import { PhysicalObject, hasZoomModel } from "@/components/PhysicalObject";
import { sealedBagOuterAspect } from "@/core/render/sealedBag";
import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import { edgeGradient } from "@/lib/client/hooks/useImageEdgeColors";
import {
  usePrintVariant,
  variantRendering,
} from "@/lib/client/hooks/usePrintVariant";
import {
  effectsRegistered,
  ensureEffects,
  subscribeEffectsReady,
} from "@/effects/ensureEffects";
import { useArtFaceOrientation } from "@/lib/client/hooks/useArtFaceOrientation";
import {
  getDetailCoverClass,
  getAspectRatio,
  faceDisplayAspect,
} from "@/lib/text/cardFormat";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { CardBackSkeleton } from "@/components/CardBackSkeleton";
import { shelfPath } from "@/lib/routing/slugs";

import { type DetailFact } from "@/core/enrich/facts/playerFacts";
import { ItemCardRelations } from "./_parts/ItemCardRelations";
import { ItemDiscoverySection } from "./_parts/ItemDiscoverySection";
import { useShelfSiblingNavigation } from "./_parts/useShelfSiblingNavigation";
import { useItemObjectPresentation } from "./_parts/useItemObjectPresentation";
import { useItemDetailQueries } from "./_parts/useItemDetailQueries";
import { useItemMetadataRefresh } from "./_parts/useItemMetadataRefresh";
import { useItemSave } from "./_parts/useItemSave";
import { useItemDetailFacts } from "./_parts/useItemDetailFacts";
import { useItemShelfGroups } from "./_parts/useItemShelfGroups";
import { useItemGalleryImages } from "./_parts/useItemGalleryImages";
import { ItemZoomDialog } from "./_parts/ItemZoomDialog";
import { ItemInfoStrip } from "./_parts/ItemInfoStrip";
import { ItemGallery } from "./_parts/ItemGallery";
import { ItemDetailsGrid } from "./_parts/ItemDetailsGrid";
import { ItemDescription } from "./_parts/ItemDescription";
import { ItemActionButtons } from "./_parts/ItemActionButtons";
import { ItemTitleBadges } from "./_parts/ItemTitleBadges";

export default function ItemDetailsPage() {
  const params = useParams();
  const { isGuest, hasPermission, isAuthenticated } = useAccount();
  const { t, locale } = useLocale();
  const shelfId = params.shelfId as Shelf["id"];
  const itemId = params.itemId as Item["id"];

  const [modalVisible, setModalVisible] = useState<boolean>(false);
  const [declareSealedOpen, setDeclareSealedOpen] = useState(false);
  const [modalActiveTab, setModalActiveTab] = useState<
    "general" | "poster" | "background" | "info"
  >("general");
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  /** Fullscreen 3D case — same lightbox shell as the card zoom. */
  const [caseViewerOpen, setCaseViewerOpen] = useState(false);
  const closeZoom = useCallback(() => {
    setZoomImageUrl(null);
    setCaseViewerOpen(false);
  }, []);
  const [coverImageFit, setCoverImageFit] = useState<"cover" | "contain">(
    "contain",
  );

  const {
    queryClient,
    shelf,
    item,
    isPending,
    itemError,
    isFetched,
    isPlaceholderData,
    refetchItem,
    includedInSources,
    itemContainment,
    itemTrades,
    tradeCounterpartName,
  } = useItemDetailQueries(shelfId, itemId);

  const canEdit = useMemo(() => {
    if (!item) return false;
    return hasPermission(item.userId);
  }, [item, hasPermission]);
  const canEditItem = Boolean(isAuthenticated && !isGuest && canEdit);

  const {
    isMetadataBusy,
    hasNoMetadata,
    isRefreshingMetadata,
    isMetadataRefreshing,
    isEnrichingOnly,
    isCancellingMetadataRefresh,
    handleRefreshMetadata,
    handleResetMetadata,
    handleCancelMetadataRefresh,
  } = useItemMetadataRefresh({
    queryClient,
    shelfId,
    itemId,
    item,
    shelf,
    canRefresh: canEditItem,
    isFetched,
    isPending,
    isPlaceholderData,
  });

  const {
    handleModalSubmit,
    removeGalleryImage,
    isRemovingGalleryImage,
    removingGalleryImageUrl,
  } = useItemSave(queryClient, shelfId, itemId, item);
  const isDetailOverlayOpen = modalVisible || Boolean(zoomImageUrl);
  const {
    hasSiblingNavigation,
    previousShelfItem,
    nextShelfItem,
    previousItemHref,
    nextItemHref,
    handleTouchStart,
    handleTouchEnd,
  } = useShelfSiblingNavigation({ shelf, item, isDetailOverlayOpen });

  const handleModalClose = useCallback(() => {
    setModalVisible(false);
  }, []);

  const heroImage = useMemo(() => {
    return item?.backgroundImageUrl || (item ? getHeroImageLight(item) : null);
  }, [item]);

  const coverImage = item?.imageUrl ?? null;

  /**
   * A foil copy is drawn with the holographic layers; a plain one is not. The
   * provider says which finishes carry an effect and supplies the masks.
   */
  const printVariant = usePrintVariant(
    item?.printKey,
    item?.shelf?.type,
    item?.numberingLanguage,
  );
  /**
   * Pack backs / resolveCss live on the effect registry. ItemCard warms it for
   * the grid; the fiche must too — otherwise promo / S1 (no stamped set back)
   * never get Face·Dos (pack default stays unresolved).
   */
  const effectsReady = useSyncExternalStore(
    subscribeEffectsReady,
    effectsRegistered,
    () => false,
  );
  useEffect(() => {
    if (item?.printKey || printVariant?.effectPack || item?.variant) {
      void ensureEffects();
    }
  }, [item?.printKey, printVariant?.effectPack, item?.variant]);
  const variantView = useMemo(() => {
    // Recomputed once the effect registry lands: pack backs / CSS looks read it.
    void effectsReady;
    return variantRendering(item?.variant, printVariant, coverImage);
  }, [item?.variant, printVariant, coverImage, effectsReady]);

  /** L'objet de la fiche : sa description et le support dessiné (ADR-048). */
  const {
    cardBackBehind,
    cardBackSkeletonUrl,
    cardBackUrl,
    cartridgeFaceFingerprint,
    coverEdgeColors,
    description: objectDescription,
    failedRenders,
    foilMaskUrl,
    heroArtworkUrl,
    isLooseGame,
    measureCoverEdges,
    onCartridgeFaceLoad,
    onRenderFailed,
    resolvedVariant,
    secondVarnishMaskUrl,
    support: objectSupport,
    varnishMaskUrl,
  } = useItemObjectPresentation({
    item,
    shelf,
    locale,
    coverImage,
    printVariant,
    variantView,
    caseViewerOpen,
    setCaseViewerOpen,
    setCoverImageFit,
    canPersistFaces: Boolean(isAuthenticated && !isGuest && canEdit),
  });
  /** Le support dessine son propre cadre : ni bordure peinte ni zoom d'image. */
  const objectHasModel = hasZoomModel(objectDescription, failedRenders);
  const handleCoverImageLoad = useCallback(
    (event: SyntheticEvent<HTMLImageElement>) => {
      setCoverImageFit("contain");
      measureCoverEdges(event.currentTarget);
    },
    [measureCoverEdges],
  );

  const galleryImages = useItemGalleryImages(item, coverImage, locale);

  const itemDisplayName = item?.name;
  useDocumentTitle(itemDisplayName);

  /** Série · Extension · n° — picker shows this; keep it next to the title too. */
  const printReferenceLine = useMemo(() => {
    if (shelf?.type !== "tcg") return null;
    const facts = parseMetadataFactsJson<DetailFact>(item?.metadata?.facts);
    const byLabel = (label: string) =>
      facts.find((fact) => fact.label === label)?.value?.trim() || null;
    const parts = [
      byLabel("Série"),
      byLabel("Extension"),
      byLabel("Numéro"),
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [item?.metadata?.facts, shelf?.type]);

  const { seriesVolumes, franchiseName, franchiseItems, otherItems } =
    useItemShelfGroups(shelf, item);

  const artOrient = useArtFaceOrientation(
    heroArtworkUrl,
    printVariant ?? undefined,
  );
  const faceQuarterTurns = artOrient.faceQuarterTurns;
  const landscapeFace = artOrient.landscapeFace;
  const displayQuarterTurns = landscapeFace ? 0 : faceQuarterTurns;
  const coverAspectRatio = useMemo(() => {
    const base = getDetailCoverClass(shelf?.cardFormat, shelf?.type);
    if (!displayQuarterTurns && !landscapeFace) return base;
    // Aspect comes from inline style when the print sits on its side.
    return base
      .replace(/\baspect-\[[^\]]+\]\b/g, "")
      .replace(/\baspect-square\b/g, "")
      .replace(/\baspect-video\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }, [shelf?.cardFormat, shelf?.type, displayQuarterTurns, landscapeFace]);
  const coverOrientedAspect = useMemo(() => {
    const faceAspect = faceDisplayAspect(
      getAspectRatio(shelf?.cardFormat, shelf?.type),
      {
        faceQuarterTurns,
        landscapeFace,
      },
    );
    const sealedAspect = sealedBagOuterAspect({
      finish: variantView.finish,
      sealedBag: printVariant?.sealedBag,
      faceAspect,
    });
    if (sealedAspect) return sealedAspect;
    return faceAspect;
  }, [
    shelf?.cardFormat,
    shelf?.type,
    faceQuarterTurns,
    landscapeFace,
    variantView.finish,
    printVariant?.sealedBag,
  ]);
  /**
   * The backdrop turns with the card only when it *is* the card. A Location has
   * no background of its own, so the hero falls back to its own face — a
   * portrait scan whose art is sideways — and the banner lay on its side. A
   * real landscape background, or any other artwork, must be left alone.
   */
  const heroQuarterTurns =
    heroImage &&
    heroArtworkUrl &&
    urlsReferToSameLocalizedImage(heroImage, heroArtworkUrl) &&
    !landscapeFace
      ? faceQuarterTurns
      : 0;

  const {
    prices,
    formattedCopyValue,
    catalogEstimateDisplay,
    primaryInfoFacts,
    providerLinkFacts,
    detailTableFacts,
    storyFacts,
    audioTracks,
  } = useItemDetailFacts(item, shelf, printVariant);

  const shelfHref = shelf ? shelfPath(shelf) : `/shelves/${shelfId}`;
  const backToShelfLabel = shelf?.name
    ? t("items.backToShelf", { name: shelf.name })
    : t("items.backToShelfFallback");

  const failure = pageQueryFailure({
    settled: !isPending && isFetched,
    hasData: Boolean(item?.id),
    error: itemError,
  });
  if (failure) {
    return (
      <div className="relative flex flex-col h-[100dvh] overflow-hidden bg-background text-foreground z-0">
        <Header />
        <div className="overflow-y-auto">
          <PageFailure
            kind={failure}
            onRetry={() => void refetchItem()}
            backHref={shelfHref}
            backLabel={backToShelfLabel}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-[100dvh] overflow-hidden bg-background text-foreground z-0">
      {/* Netflix-style Ambient Backdrop */}
      {heroImage && (
        <div className="absolute top-0 left-0 right-0 h-[65vh] md:h-[75vh] pointer-events-none -z-10 overflow-hidden select-none">
          <AmbientBackdrop
            imageUrl={heroImage}
            quarterTurns={heroQuarterTurns}
          />
          {/* Dark overlay to ensure text readability */}
          <div className="absolute inset-0 bg-zinc-950/10 dark:bg-zinc-950/40" />
          {/* Smooth linear gradient mask fading into body background */}
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/35 to-background" />
        </div>
      )}

      {/* Header */}
      <Header />

      {/* Modals */}
      {isAuthenticated && !isGuest && canEdit && (
        <>
          <ItemModal
            shelfId={shelfId}
            shelfType={shelf?.type}
            itemId={itemId}
            isOpen={modalVisible}
            onClose={handleModalClose}
            onSubmit={handleModalSubmit}
            defaultTab={modalActiveTab}
            cartridgeFaceFingerprint={cartridgeFaceFingerprint}
          />
          {item?.id && shelf?.type ? (
            <SealedDeclareModal
              itemId={item.id}
              shelfId={shelfId}
              shelfType={shelf.type}
              defaultLanguage={item.skuLanguage ?? item.language ?? null}
              isOpen={declareSealedOpen}
              onClose={() => setDeclareSealedOpen(false)}
              onDeclared={({ childCount }) => {
                toast.success(
                  t("items.sealedDeclare.success", { count: childCount }),
                );
                void queryClient.invalidateQueries({
                  queryKey: ["shelf", shelfId],
                });
                void queryClient.invalidateQueries({
                  queryKey: ["item-events", item.id],
                });
              }}
            />
          ) : null}
        </>
      )}

      {/* Content */}

      <div
        className="overflow-y-auto"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="flex-1 p-4 md:p-6 pb-24 md:pb-6 flex flex-col gap-6 max-w-7xl w-full mx-auto animate-fade-in duration-300">
          <div className="flex flex-row items-center justify-between gap-3">
            <Link
              href={shelfHref}
              className="group inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-border/70 bg-background/70 px-3.5 py-2 text-sm font-semibold text-muted-foreground shadow-sm backdrop-blur-md transition-colors hover:border-primary/30 hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <ChevronLeft className="size-4 shrink-0 transition-transform group-hover:-translate-x-0.5" />
              <span className="truncate">{backToShelfLabel}</span>
            </Link>

            {hasSiblingNavigation && previousItemHref && nextItemHref && (
              <div className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-border/70 bg-background/70 p-1 shadow-sm backdrop-blur-md">
                <Link
                  href={previousItemHref}
                  aria-label={t("items.previousItemAria", {
                    name: previousShelfItem?.name || "",
                  })}
                  title={previousShelfItem?.name}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChevronLeft className="size-4 shrink-0" />
                  <span className="hidden sm:inline">
                    {t("items.previousItem")}
                  </span>
                </Link>
                <Link
                  href={nextItemHref}
                  aria-label={t("items.nextItemAria", {
                    name: nextShelfItem?.name || "",
                  })}
                  title={nextShelfItem?.name}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="hidden sm:inline">
                    {t("items.nextItem")}
                  </span>
                  <ChevronRight className="size-4 shrink-0" />
                </Link>
              </div>
            )}
          </div>

          {isPending ? (
            <div className="flex flex-col md:flex-row gap-6 md:gap-10 items-start p-6 md:p-8 rounded-3xl border border-border/60 dark:border-zinc-800/80 bg-zinc-50/30 dark:bg-zinc-950/40 backdrop-blur-md shadow-xl w-full mt-4">
              <Skeleton
                className={cn(
                  "mx-auto md:mx-0 rounded-2xl shrink-0 animate-pulse bg-zinc-200 dark:bg-zinc-800",
                  coverAspectRatio,
                )}
              />
              <div className="flex-1 flex flex-col gap-4 w-full">
                <Skeleton className="h-10 w-2/3 animate-pulse bg-zinc-200 dark:bg-zinc-800" />
                <Skeleton className="h-6 w-1/4 animate-pulse bg-zinc-200 dark:bg-zinc-800" />
                <Skeleton className="h-32 w-full animate-pulse bg-zinc-200 dark:bg-zinc-800" />
              </div>
            </div>
          ) : (
            <div className="relative flex flex-col md:flex-row gap-6 md:gap-10 items-start p-6 md:p-8 rounded-3xl border border-border/60 dark:border-zinc-800/80 bg-zinc-50/20 dark:bg-zinc-950/40 backdrop-blur-md shadow-xl overflow-hidden w-full mt-4">
              <div
                onClick={() =>
                  heroArtworkUrl &&
                  !isLooseGame &&
                  !objectHasModel &&
                  setZoomImageUrl(heroArtworkUrl)
                }
                className={cn(
                  // Every hero leans at rest (ADR-033) — box, disc, cartridge
                  // or flat card / cover — so nothing is clipped at its edges.
                  "relative mx-auto md:mx-0 rounded-2xl shrink-0 select-none transition-all duration-300 overflow-visible",
                  objectSupport !== "placeholder"
                    ? // No plate behind the cover: card art is opaque and edge
                      // to edge, so a white slab only framed it. Anything else
                      // gets its own edges bled outwards, see `style` below.
                      objectHasModel
                      ? "cursor-grab"
                      : "cursor-pointer group/cover"
                    : "bg-zinc-950/20",
                  objectSupport === "disc"
                    ? "aspect-square w-[240px] md:w-[320px]"
                    : objectSupport === "cartridge"
                      ? "w-[200px] md:w-[240px] py-6"
                      : objectSupport === "case" || objectSupport === "book"
                        ? // The box frames itself from its artwork's ratio — a
                          // shelf aspect here left it taller or wider than its
                          // slot, and it spilled over the title.
                          "w-full max-w-[280px] md:max-w-[320px]"
                        : coverAspectRatio,
                )}
                /**
                 * Bleed the cover's own edges into the letterbox. Skipped for a
                 * foil card, which fills its frame edge to edge and has the
                 * holographic layers instead. Also skipped for the CSS 3D box /
                 * disc, whose aspect comes from the artwork.
                 */
                style={{
                  // Always set aspect-ratio in style: Tailwind classes for
                  // formats live in `cardFormat.ts` and can miss the CSS scan.
                  aspectRatio:
                    objectSupport === "disc"
                      ? "1 / 1"
                      : objectHasModel
                        ? undefined
                        : coverOrientedAspect,
                  ...(coverEdgeColors &&
                  !variantView.foilMaskUrl &&
                  !objectHasModel &&
                  !isLooseGame
                    ? { background: edgeGradient(coverEdgeColors) }
                    : {}),
                }}
              >
                {/* Bleeding the cover's own edges wins; the back only fills a
                    frame that has nothing else behind it. */}
                {cardBackBehind && !coverImage && (
                  <CardBackSkeleton
                    url={cardBackSkeletonUrl}
                    faceQuarterTurns={displayQuarterTurns}
                    orientedAspect={coverOrientedAspect}
                  />
                )}
                <PhysicalObject
                  description={objectDescription}
                  mode="repos"
                  alt={itemDisplayName ?? ""}
                  failed={failedRenders}
                  onFailed={onRenderFailed}
                  onOpen={() => setCaseViewerOpen(true)}
                  pausePreview={caseViewerOpen || Boolean(zoomImageUrl)}
                  pageCount={item?.metadata?.pageCount ?? null}
                  onCartridgeFaceLoad={onCartridgeFaceLoad}
                  flat={{
                    view: variantView,
                    finish: item?.variant,
                    printKey: item?.printKey,
                    title: itemDisplayName,
                    sealedBag: printVariant?.sealedBag,
                    cardBackUrl: cardBackSkeletonUrl,
                    showBack: cardBackBehind,
                    faceQuarterTurns: displayQuarterTurns,
                    orientedAspect: coverOrientedAspect,
                    image: {
                      width: 768,
                      height: 1152,
                      sizes: "(max-width: 768px) 240px, 480px",
                      loading: "eager",
                      fetchPriority: "high",
                      className: cn(
                        "transition-transform duration-500",
                        coverImageFit === "contain"
                          ? "object-contain"
                          : "object-cover group-hover/cover:scale-105",
                      ),
                      // Jamais une carte : son liseré fait partie du scan.
                      trimMargins: item?.printKey ? false : coverImageFit,
                    },
                    foil: {
                      maskUrl: foilMaskUrl,
                      varnishMaskUrl,
                      secondVarnishMaskUrl,
                      /**
                       * No pointer tilt here: a card that tips whenever the
                       * cursor passes on its way to the metadata is restless
                       * rather than alive. It still leans slowly at rest
                       * (`IdleCardLean`, ADR-033) and the click opens the
                       * fullscreen card, where the pointer turns it.
                       */
                      tilt: false,
                    },
                    onLoad: handleCoverImageLoad,
                  }}
                  flatOverlay={
                    <>
                      {/* Hover Zoom Overlay — decorative, and the click is the
                        container's, so it must not swallow the pointer: the holo
                        layers below track pointer position to place their sheen. */}
                      <div
                        className={cn(
                          "pointer-events-none absolute inset-0 opacity-0 group-hover/cover:opacity-100 transition-opacity duration-300 flex items-center justify-center z-20",
                          // Darkening fights the shimmer it appears with, so a foil
                          // copy keeps the affordance and loses the scrim.
                          variantView.foilMaskUrl
                            ? "bg-transparent"
                            : "bg-black/40",
                        )}
                      >
                        <div className="bg-white/20 hover:bg-white/35 text-white backdrop-blur-md p-2.5 rounded-full border border-white/20 shadow-md active:scale-95 transition-all">
                          <Maximize2 className="size-5" />
                        </div>
                      </div>
                    </>
                  }
                  placeholder={
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-zinc-100 to-zinc-200 dark:from-zinc-800 dark:to-zinc-950 text-muted-foreground p-6 gap-3 min-h-[300px]">
                      <ShelfTypeIcon
                        type={shelf?.type}
                        className="size-16 text-zinc-400 dark:text-zinc-500"
                      />
                    </div>
                  }
                />
              </div>

              {/* Right Column: Title and Details */}
              <div className="flex-1 w-full flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <h1 className="text-3xl md:text-5xl font-black tracking-tight text-foreground dark:text-white leading-none">
                    {itemDisplayName}
                  </h1>
                  {printReferenceLine && (
                    <p className="text-sm md:text-base font-semibold text-muted-foreground tracking-tight">
                      {printReferenceLine}
                    </p>
                  )}
                  <ItemTitleBadges
                    item={item}
                    shelf={shelf}
                    isMetadataBusy={isMetadataBusy}
                    hasNoMetadata={hasNoMetadata}
                    resolvedVariant={resolvedVariant}
                    tradeCounterpartName={tradeCounterpartName}
                  />
                </div>

                <ItemActionButtons
                  item={item}
                  shelfId={shelfId}
                  isPending={isPending}
                  canEditItem={canEditItem}
                  itemContainment={itemContainment}
                  onEdit={() => {
                    setModalActiveTab("general");
                    setModalVisible(true);
                  }}
                  onDeclareSealed={() => setDeclareSealedOpen(true)}
                  isMetadataRefreshing={isMetadataRefreshing}
                  isEnrichingOnly={isEnrichingOnly}
                  isCancellingMetadataRefresh={isCancellingMetadataRefresh}
                  isRefreshingMetadata={isRefreshingMetadata}
                  handleCancelMetadataRefresh={handleCancelMetadataRefresh}
                  handleRefreshMetadata={handleRefreshMetadata}
                  handleResetMetadata={handleResetMetadata}
                />

                <ItemInfoStrip
                  primaryInfoFacts={primaryInfoFacts}
                  prices={prices}
                  formattedCopyValue={formattedCopyValue}
                  catalogEstimateDisplay={catalogEstimateDisplay}
                />

                {hasNoMetadata && (
                  <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                    {t("items.unknownBarcodeMetadataHint")}
                  </p>
                )}

                <ItemDescription item={item} />

                <ItemDetailsGrid
                  item={item}
                  shelf={shelf}
                  providerLinkFacts={providerLinkFacts}
                  storyFacts={storyFacts}
                  detailTableFacts={detailTableFacts}
                  audioTracks={audioTracks}
                />
              </div>
            </div>
          )}

          <ItemGallery
            isPending={isPending}
            galleryImages={galleryImages}
            onZoom={setZoomImageUrl}
            removeGalleryImage={removeGalleryImage}
            isRemovingGalleryImage={isRemovingGalleryImage}
            removingGalleryImageUrl={removingGalleryImageUrl}
          />

          {item?.id &&
          (item.absenceReason === "exchanged" ||
            item.presence === "past" ||
            (itemTrades?.links?.length ?? 0) > 0) ? (
            <ItemTradeLinks
              itemId={item.id}
              shelfId={
                typeof item.shelfId === "string" ? item.shelfId : shelfId
              }
              canEdit={Boolean(isAuthenticated && !isGuest && canEdit)}
            />
          ) : null}

          {item?.id ? (
            <ItemCatalogOrigin
              itemId={item.id}
              shelfId={
                typeof item.shelfId === "string" ? item.shelfId : shelfId
              }
              canEdit={Boolean(isAuthenticated && !isGuest && canEdit)}
            />
          ) : null}

          {item?.id ? (
            <ItemPresenceTimeline itemId={item.id} shelfId={shelfId} />
          ) : null}

          {item?.printKey && shelf ? (
            <ItemCardRelations
              printKey={item.printKey}
              type={shelf.type}
              language={item.language}
            />
          ) : null}

          <ItemDiscoverySection
            isPending={isPending}
            includedIn={includedInSources}
            seriesVolumes={seriesVolumes}
            franchiseName={franchiseName}
            franchiseItems={franchiseItems}
            otherItems={otherItems}
            shelf={shelf}
            shelfId={shelfId}
            t={t}
          />
        </div>
      </div>

      <ItemZoomDialog
        item={item}
        zoomImageUrl={zoomImageUrl}
        caseViewerOpen={caseViewerOpen}
        objectHasModel={objectHasModel}
        closeZoom={closeZoom}
        coverImage={coverImage}
        coverOrientedAspect={coverOrientedAspect}
        displayQuarterTurns={displayQuarterTurns}
        itemDisplayName={itemDisplayName}
        variantView={variantView}
        printVariant={printVariant}
        objectDescription={objectDescription}
        cardBackUrl={cardBackUrl}
        failedRenders={failedRenders}
        foilMaskUrl={foilMaskUrl}
        heroArtworkUrl={heroArtworkUrl}
        varnishMaskUrl={varnishMaskUrl}
        secondVarnishMaskUrl={secondVarnishMaskUrl}
      />
    </div>
  );
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
