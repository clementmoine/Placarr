"use client";

import { useWatch } from "react-hook-form";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";

import { type ReceivableShelfItem } from "@/core/collect/receivableMatches";
import { usePrintVariant } from "@/lib/client/hooks/usePrintVariant";
import { normalizeVariantOptions } from "@/core/enrich/variants";
import { itemConditionsForShelfType } from "@/core/collect/condition";

import { useItemModalMetadataMutations } from "@/lib/client/hooks/useItemModalMetadataMutations";
import {
  buildItemModalSessionInit,
  itemModalSessionKey,
} from "@/lib/client/itemModalSession";
import { detectShelfGamePlatformKey } from "@/core/enrich/platform";

import {
  getCoverImage,
  filterMetadataForShelfPlatform,
} from "@/core/collect/media";
import { type ImageRole } from "@/core/enrich/media/attachmentDisplayLabels";
import { rankSuggestions } from "@/lib/text/rankSuggestions";
import type { MetadataResult } from "@/types/metadataProvider";

import { SideImageTab, MediaImageField, GameMatch } from "./itemModalShared";
import type { ItemModalBase } from "./itemModalTypes";
import type { useItemModalSetup } from "./useItemModalSetup";

type Ctx = ItemModalBase & ReturnType<typeof useItemModalSetup>;

/** État de la session d'édition : onglets, suggestions de nom, recadrage, aperçu de fiche appliqué au formulaire. */
export function useItemModalSession(ctx: Ctx) {
  const {
    activeShelf,
    activeShelfForMedia,
    activeShelfType,
    currentShelfId,
    debounce,
    defaultTab,
    form,
    hasPrefilledScanImage,
    isOpen,
    item,
    itemId,
    locale,
    prefilledScanImageUrl,
    prefilledValues,
    shelfId,
    shelfType,
  } = ctx;
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReceivingAwaited, setIsReceivingAwaited] = useState(false);
  const [awaitedPrompt, setAwaitedPrompt] = useState<{
    match: ReceivableShelfItem;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    payload: any;
  } | null>(null);
  const [nameSuggestion, setNameSuggestion] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [guessedShelfId, setGuessedShelfId] = useState<string | null>(
    prefilledValues?.shelfSure ? prefilledValues.shelfId || null : null,
  );

  // Sure shelf from scan hydrate / barcode guess — apply once when empty.
  useEffect(() => {
    if (!isOpen || item) return;
    const sureId =
      (prefilledValues?.shelfSure && prefilledValues.shelfId) ||
      guessedShelfId ||
      null;
    if (!sureId) return;
    const current = form.getValues("shelfId");
    if (current && current === sureId) return;
    if (
      current &&
      current !== (prefilledValues?.shelfId || "") &&
      current !== shelfId
    ) {
      return;
    }
    form.setValue("shelfId", sureId, { shouldDirty: false });
  }, [
    form,
    guessedShelfId,
    isOpen,
    item,
    prefilledValues?.shelfId,
    prefilledValues?.shelfSure,
    shelfId,
  ]);

  // Bootstrap catalogue title when the form still shows a raw printKey.
  useEffect(() => {
    if (!isOpen || item) return;
    const printKey = prefilledValues?.printKey?.trim();
    if (!printKey) return;
    const currentName = (form.getValues("name") || "").trim();
    const looksLikeKey =
      !currentName || currentName.toLowerCase() === printKey.toLowerCase();
    if (!looksLikeKey) return;
    // Hydrate already resolved a human title — keep it.
    if (
      prefilledValues?.name &&
      prefilledValues.name.trim().toLowerCase() !== printKey.toLowerCase()
    ) {
      if (currentName.toLowerCase() === printKey.toLowerCase()) {
        form.setValue("name", prefilledValues.name, { shouldDirty: false });
      }
      return;
    }

    let cancelled = false;
    const type = shelfType || "tcg";
    const params = new URLSearchParams({ printKey, type });
    if (prefilledValues?.language) {
      params.set("language", prefilledValues.language);
    }
    void axios
      .get(`/api/prints?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        const candidate = res.data?.candidate as
          { name?: string; title?: string } | null | undefined;
        const title = candidate?.name?.trim() || candidate?.title?.trim() || "";
        if (!title) return;
        const stillKey =
          (form.getValues("name") || "").trim().toLowerCase() ===
            printKey.toLowerCase() || !(form.getValues("name") || "").trim();
        if (stillKey) {
          form.setValue("name", title, { shouldDirty: false });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    form,
    isOpen,
    item,
    prefilledValues?.language,
    prefilledValues?.name,
    prefilledValues?.printKey,
    shelfType,
  ]);

  const watchedName = useWatch({ control: form.control, name: "name" });
  const watchedCondition = useWatch({
    control: form.control,
    name: "condition",
  });
  const usesSavedCoverContext =
    Boolean(item) &&
    currentShelfId === item?.shelfId &&
    (watchedCondition ?? item?.condition) === item?.condition;
  const isNameMatchingSuggestion = useMemo(() => {
    if (!nameSuggestion) return false;
    const val = (watchedName || "").trim().toLowerCase();
    if (val === nameSuggestion.trim().toLowerCase()) return true;
    return suggestions.some((s) => s.trim().toLowerCase() === val);
  }, [watchedName, nameSuggestion, suggestions]);
  const [showDropdown, setShowDropdown] = useState(false);
  const displayedNameSuggestions = useMemo(
    () => (showDropdown ? rankSuggestions(suggestions, watchedName ?? "") : []),
    [showDropdown, suggestions, watchedName],
  );
  const [matches, setMatches] = useState<GameMatch[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<GameMatch | null>(null);

  const [activeTab, setActiveTab] = useState<
    "general" | "poster" | "background" | SideImageTab | "info"
  >("general");
  /** « Tout afficher » par onglet d'image (filtre par rôle levé). */
  const [showAllImages, setShowAllImages] = useState<
    Partial<Record<ImageRole, boolean>>
  >({});

  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInputValue, setUrlInputValue] = useState("");

  const [showBgUrlInput, setShowBgUrlInput] = useState(false);
  const [bgUrlInputValue, setBgUrlInputValue] = useState("");
  const lastInitializedShelfIdRef = useRef<string | null>(null);
  const prefilledPreviewRequestRef = useRef<string | null>(null);

  const [fetchedMetadata, setFetchedMetadata] = useState<MetadataResult | null>(
    null,
  );
  const [posterPage, setPosterPage] = useState(1);
  const [bgPage, setBgPage] = useState(1);

  const sessionKey = itemModalSessionKey({
    isOpen,
    itemId,
    item,
    prefilledValues,
    shelfId,
  });
  const [sessionState, setSessionState] = useState<{
    key: string;
    init: ReturnType<typeof buildItemModalSessionInit>;
  } | null>(null);
  /**
   * Affiche tile / file pick in this modal session only. Enrichment must not
   * mark `imageUrl` dirty (that stuck SensCritique as "selected" after refresh).
   */
  const [userPickedCoverUrl, setUserPickedCoverUrl] = useState<string | null>(
    null,
  );
  if (sessionKey !== sessionState?.key) {
    if (sessionKey) {
      const init = buildItemModalSessionInit({
        item,
        prefilledValues,
        shelfId,
        activeShelfForMedia,
        uiLocale: locale,
      });
      setSessionState({ key: sessionKey, init });
      setUserPickedCoverUrl(null);
      setSuggestions(init.suggestions);
      setNameSuggestion(init.nameSuggestion);
      setActiveTab(defaultTab || "general");
      setFetchedMetadata(init.fetchedMetadata);
      setGuessedShelfId(null);
      setMatches([]);
      setSelectedMatch(null);
      setPosterPage(1);
      setBgPage(1);
    } else if (!isOpen && sessionState !== null) {
      setSessionState(null);
      setUserPickedCoverUrl(null);
    }
  }

  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  /**
   * Which image is being reframed, and which field it belongs to. The field
   * matters: the same artwork can be both the cover and the background, and
   * writing the result to `imageUrl` regardless meant cropping the background
   * silently replaced the cover.
   */
  const [cropTarget, setCropTarget] = useState<{
    url: string;
    field: MediaImageField;
  } | null>(null);

  /**
   * Whether the dedicated cover tab is available. When it is, the General tab
   * must not offer a second cover picker: the two disagreed — the inline one
   * showed the provider's remote original rather than the crop actually in
   * force, and listed the same image twice (remote + localized), so touching it
   * silently discarded the collector's framing. On a bare manual creation there
   * are no tabs at all, and then it is the only picker there is.
   */
  /**
   * Variants this object exists in, asked of the provider that owns the print.
   *
   * Not read from stored facts: `Metadata.facts` is rebuilt from field evidence
   * after every store, so a structured fact would have to survive two separate
   * allow-lists to reach the client — and it would be a copy that drifts. What a
   * print exists as belongs to the provider.
   *
   * Rendered next to `condition` because the two are easy to confuse and must
   * not be: the variant says *which* thing this is, the condition says how it
   * has aged.
   */
  const printVariant = usePrintVariant(
    isOpen ? item?.printKey : null,
    item?.shelf?.type ?? shelfType,
  );
  const variantOptions = normalizeVariantOptions(printVariant?.finishes);

  const hasCoverTab = Boolean(
    item ||
    fetchedMetadata ||
    prefilledValues?.imageUrl ||
    prefilledValues?.barcode,
  );
  /**
   * When the crop on screen was applied. Re-cropping overwrites the same
   * filename, so without a changing URL the browser and next/image keep serving
   * the previous version — the thumbnail only refreshed on a full page reload.
   *
   * A timestamp, not a counter. A counter restarts at 1 in every modal, so the
   * first crop of each session asked for `?v=1` again — the one URL already in
   * the browser's cache from the session before, which is exactly when a
   * collector re-crops. That made cropping look broken while the file on disk
   * was perfectly correct.
   */
  const [cropVersion, setCropVersion] = useState(0);

  const applyMetadataPreviewToForm = useCallback(
    (
      metadata: MetadataResult,
      options: {
        forceOverwrite?: boolean;
        barcodeContext?: string;
      } = {},
    ) => {
      const forceOverwrite = options.forceOverwrite ?? false;
      const barcodeContext = options.barcodeContext;

      const filteredMetadata =
        filterMetadataForShelfPlatform(metadata, activeShelfForMedia) ??
        metadata;
      setFetchedMetadata(filteredMetadata);

      const currentBarcode = (
        barcodeContext ||
        form.getValues("barcode") ||
        ""
      ).trim();
      const shelfPlatformKey =
        activeShelfType === "games"
          ? detectShelfGamePlatformKey(activeShelfForMedia?.name)
          : undefined;
      const userInitiatedBarcodeLookup = Boolean(barcodeContext?.trim());

      if (
        metadata.barcode &&
        !currentBarcode &&
        (!shelfPlatformKey || userInitiatedBarcodeLookup)
      ) {
        form.setValue("barcode", metadata.barcode, {
          shouldDirty: true,
        });
      }

      if (metadata.description?.trim()) {
        if (forceOverwrite || !form.getValues("description")?.trim()) {
          form.setValue("description", metadata.description.trim(), {
            shouldDirty: true,
          });
        }
      }

      // Seed Affiche from the same ranking as the fiche — include item.imageUrl
      // so honored user pins win; otherwise follow dynamic ranking / metadata.
      const rankedCover = getCoverImage(
        {
          imageUrl: item?.imageUrl ?? null,
          updatedAt: item?.updatedAt,
          condition: item?.condition ?? null,
          language: item?.language ?? prefilledValues?.language ?? null,
          metadata: filteredMetadata,
          shelf: activeShelfForMedia,
        },
        locale,
      );
      const coverCandidate = rankedCover || filteredMetadata.imageUrl;
      if (coverCandidate) {
        const currentImageUrl = form.getValues("imageUrl");
        const canReplaceScanImage =
          activeShelfType === "games" &&
          hasPrefilledScanImage &&
          typeof currentImageUrl === "string" &&
          currentImageUrl.trim() === prefilledScanImageUrl;
        // Keep an in-session Affiche click; otherwise follow ranked cover without
        // dirtying the field (dirty metadata pins stuck SensCritique as selected).
        if (
          userPickedCoverUrl &&
          !forceOverwrite &&
          !canReplaceScanImage &&
          currentImageUrl
        ) {
          // user pick wins
        } else {
          setUserPickedCoverUrl(null);
          form.setValue("imageUrl", coverCandidate, {
            shouldDirty: Boolean(forceOverwrite || canReplaceScanImage),
          });
        }
      }

      const bgAttachment =
        metadata.attachments?.find((a) => a.type === "background") ||
        metadata.attachments?.find((a) => a.type === "screenshot") ||
        metadata.attachments?.find((a) => a.type === "artwork");
      if (bgAttachment?.url) {
        if (forceOverwrite || !form.getValues("backgroundImageUrl")) {
          form.setValue("backgroundImageUrl", bgAttachment.url, {
            shouldDirty: true,
          });
        }
      }
    },
    [
      activeShelfForMedia,
      activeShelfType,
      form,
      hasPrefilledScanImage,
      item?.condition,
      item?.language,
      prefilledValues?.language,
      item?.imageUrl,
      item?.updatedAt,
      locale,
      prefilledScanImageUrl,
      userPickedCoverUrl,
    ],
  );

  const {
    fetchMetadataPreview,
    fetchNameSuggestions,
    isFetchingMetadata,
    cancelMetadataRequests,
  } = useItemModalMetadataMutations({
    activeShelfType,
    activeShelfName: activeShelf?.name ?? null,
    printKey: item?.printKey ?? prefilledValues?.printKey ?? null,
    applyMetadataPreviewToForm,
    onSuggestionsLoaded: (cleanSuggestions, primary) => {
      setSuggestions(cleanSuggestions);
      setNameSuggestion(primary);
    },
  });

  useEffect(() => {
    if (!isOpen) {
      cancelMetadataRequests();
      prefilledPreviewRequestRef.current = null;
    }
  }, [isOpen, cancelMetadataRequests]);

  useEffect(() => {
    if (watchedCondition !== "loose") return;
    if (itemConditionsForShelfType(activeShelfType).includes("loose")) return;
    form.setValue("condition", "used");
  }, [activeShelfType, form, watchedCondition]);

  const handleNameChange = useCallback(
    (name: string) => {
      if (!name.trim()) {
        setSuggestions([]);
        setNameSuggestion(null);
        return;
      }
      const barcode = form.getValues("barcode") || "";
      debounce(() => {
        fetchMetadataPreview(name, barcode);
        fetchNameSuggestions(name);
      });
    },
    [form, debounce, fetchMetadataPreview, fetchNameSuggestions],
  );

  return {
    showDeleteConfirm,
    setShowDeleteConfirm,
    isSubmitting,
    setIsSubmitting,
    isDeleting,
    setIsDeleting,
    isReceivingAwaited,
    setIsReceivingAwaited,
    awaitedPrompt,
    setAwaitedPrompt,
    nameSuggestion,
    setNameSuggestion,
    suggestions,
    setSuggestions,
    guessedShelfId,
    setGuessedShelfId,
    watchedName,
    watchedCondition,
    usesSavedCoverContext,
    isNameMatchingSuggestion,
    showDropdown,
    setShowDropdown,
    displayedNameSuggestions,
    matches,
    setMatches,
    selectedMatch,
    setSelectedMatch,
    activeTab,
    setActiveTab,
    showAllImages,
    setShowAllImages,
    showUrlInput,
    setShowUrlInput,
    urlInputValue,
    setUrlInputValue,
    showBgUrlInput,
    setShowBgUrlInput,
    bgUrlInputValue,
    setBgUrlInputValue,
    lastInitializedShelfIdRef,
    prefilledPreviewRequestRef,
    fetchedMetadata,
    setFetchedMetadata,
    posterPage,
    setPosterPage,
    bgPage,
    setBgPage,
    sessionKey,
    sessionState,
    setSessionState,
    userPickedCoverUrl,
    setUserPickedCoverUrl,
    zoomImageUrl,
    setZoomImageUrl,
    cropTarget,
    setCropTarget,
    printVariant,
    variantOptions,
    hasCoverTab,
    cropVersion,
    setCropVersion,
    applyMetadataPreviewToForm,
    handleNameChange,
    fetchMetadataPreview,
    fetchNameSuggestions,
    isFetchingMetadata,
    cancelMetadataRequests,
  };
}
