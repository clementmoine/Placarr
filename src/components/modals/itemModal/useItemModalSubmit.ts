"use client";

import { fetchBarcodeProgressive } from "@/lib/client/scan/barcodeStream";
import { type ItemFormValues } from "./itemFormSchema";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";

import {
  resolveReceivableForCreate,
  type ReceivableShelfItem,
} from "@/core/collect/receivableMatches";
import { parsePriceCents } from "@/core/collect/itemAbsence";

import { deleteItem, saveItem } from "@/lib/api/items";
import {
  guessShelfFromBarcodeLookup,
  barcodeLookupTitle,
  barcodeShelfSearchNames,
} from "@/core/identify/query";
import { isAbortError } from "@/lib/http/abort";
import { shelfPath } from "@/lib/routing/slugs";

import { localizeImageFieldForSubmit } from "@/core/enrich/media/localizeImageForSubmit";
import { invalidateItemQueries } from "@/core/collect/queryCache";
import { coverFieldsForSubmit } from "@/components/modals/coverSubmit";

import { rawLog, GameMatch, BarcodeApiPayload } from "./itemModalShared";
import type {
  ItemFormPayload,
  ItemModalBase,
  ItemSubmitInput,
} from "./itemModalTypes";
import type { useItemModalSetup } from "./useItemModalSetup";
import type { useItemModalSession } from "./useItemModalSession";
import type { useItemModalFaces } from "./useItemModalFaces";
import type { useItemModalCovers } from "./useItemModalCovers";

type Ctx = ItemModalBase &
  ReturnType<typeof useItemModalSetup> &
  ReturnType<typeof useItemModalSession> &
  ReturnType<typeof useItemModalFaces> &
  ReturnType<typeof useItemModalCovers>;

/** Recherche par code-barres, enregistrement, réception d'un objet attendu, suppression. */
export function useItemModalSubmit(ctx: Ctx) {
  const {
    activeShelfType,
    afficheSelectedCoverUrl,
    awaitedPrompt,
    cancelMetadataRequests,
    defaultTab,
    fetchMetadataPreview,
    fetchedMetadata,
    form,
    item,
    itemId,
    lastInitializedShelfIdRef,
    onClose,
    onSubmit,
    prefilledValues,
    queryClient,
    receivableItems,
    setActiveTab,
    setAwaitedPrompt,
    setFetchedMetadata,
    setGuessedShelfId,
    setIsDeleting,
    setIsReceivingAwaited,
    setIsSubmitting,
    setMatches,
    setNameSuggestion,
    setSelectedMatch,
    setSessionState,
    setShowDeleteConfirm,
    setSuggestions,
    setUserPickedCoverUrl,
    shelf,
    shelfId,
    shelves,
    t,
  } = ctx;
  const router = useRouter();

  const { mutate: mutateDelete } = useMutation({
    mutationFn: deleteItem,
    onSuccess: () => {
      toast.success(t("items.itemDeleted").replace("{name}", item?.name || ""));
      setShowDeleteConfirm(false);
      queryClient.invalidateQueries({ queryKey: ["shelf", item?.shelfId] });
      handleClose();

      router.push(shelfPath(shelf || { id: item?.shelfId || shelfId || "" }));
    },
    onError: () => {
      toast.error(t("items.deleteFailed"));
    },
  });

  const { reset } = form;

  const handleClose = () => {
    reset();
    cancelMetadataRequests();
    setSuggestions([]);
    setNameSuggestion(null);
    setActiveTab(defaultTab || "general");
    setSessionState(null);
    setFetchedMetadata(null);
    lastInitializedShelfIdRef.current = null;
    onClose();
  };

  const handleBarcodeChange = useCallback(
    async (barcode: string) => {
      if (barcode.trim() === "") {
        setSuggestions([]);
        setNameSuggestion(null);
        setMatches([]);
        setSelectedMatch(null);
        setGuessedShelfId(null);
        return;
      }

      try {
        const params = new URLSearchParams({ q: barcode });
        if (activeShelfType) params.set("type", activeShelfType);
        // Scan progressif : les vagues ne font que montrer la suggestion ;
        // le formulaire (nom, jaquette, étagère) n'est rempli qu'avec le
        // résultat final, complet et trié.
        const data = (await fetchBarcodeProgressive(params, (partial) => {
          const preview = partial as {
            matches?: GameMatch[];
            displayName?: string;
            cleanName?: string;
          } | null;
          const name = barcodeLookupTitle(preview);
          if (!name) return;
          setNameSuggestion(name);
          const first = preview?.matches?.[0];
          if (first?.suggestions?.length) setSuggestions(first.suggestions);
        })) as BarcodeApiPayload | null;
        const displayName = data?.displayName || data?.cleanName;
        const metadataTitle = data?.cleanName || data?.displayName;

        // Set guessed shelf
        if (shelves && shelves.length > 0) {
          const platformKey = data?.platformKey;
          // Indices de format / marque d'abord, puis tous les noms de la
          // réponse (lecture commune à tous les écrans de scan).
          const allSearchNames = barcodeShelfSearchNames(data);

          const shelfGuess = guessShelfFromBarcodeLookup({
            platformKey,
            searchNames: allSearchNames,
            shelves,
            preferredShelfId: form.getValues("shelfId") || shelfId || null,
          });

          const nextGuessId = shelfGuess?.shelfId ?? null;
          setGuessedShelfId(nextGuessId);
          // Auto-apply barcode shelf guess (QuickScan parity) when the form
          // still holds the initial / empty shelf.
          if (nextGuessId && shelfGuess?.isGuessed !== false) {
            const current = form.getValues("shelfId");
            if (
              !current ||
              current === shelfId ||
              current === (prefilledValues?.shelfId || "")
            ) {
              form.setValue("shelfId", nextGuessId, { shouldDirty: false });
            }
          }
        }

        if (
          data?.matches &&
          Array.isArray(data.matches) &&
          data.matches.length > 1
        ) {
          const dataMatches = data.matches as GameMatch[];
          setMatches(dataMatches);

          let chosenMatch = dataMatches[0];
          if (prefilledValues?.name) {
            const matchByName = dataMatches.find(
              (m) =>
                m.name.toLowerCase().trim() ===
                  prefilledValues.name?.toLowerCase().trim() ||
                m.suggestions?.some(
                  (s: string) =>
                    s.toLowerCase().trim() ===
                    prefilledValues.name?.toLowerCase().trim(),
                ),
            );
            if (matchByName) {
              chosenMatch = matchByName;
            }
          }

          setSelectedMatch(chosenMatch);
          setSuggestions(chosenMatch.suggestions);
          const bestSuggestion = chosenMatch.name;
          setNameSuggestion(bestSuggestion);

          if (!form.getValues("name") || prefilledValues?.name) {
            form.setValue("name", bestSuggestion);
          }
          // Apply barcode cover directly only when the form does not already
          // carry the cover selected in the quick-scan step.
          if (chosenMatch.coverUrl && !form.getValues("imageUrl")) {
            form.setValue("imageUrl", chosenMatch.coverUrl, {
              shouldDirty: true,
            });
          }
          fetchMetadataPreview(metadataTitle || bestSuggestion, barcode, true);
        } else {
          setMatches([]);
          setSelectedMatch(null);

          if (
            data?.suggestions &&
            Array.isArray(data.suggestions) &&
            data.suggestions.length > 0
          ) {
            setSuggestions(data.suggestions);
            const bestSuggestion = displayName || data.suggestions[0];
            setNameSuggestion(bestSuggestion);

            if (!form.getValues("name") || prefilledValues?.name) {
              form.setValue("name", bestSuggestion);
            }
            // Apply barcode cover from first match if available and no image set
            const firstMatchCover = data.matches?.[0]?.coverUrl || null;
            if (firstMatchCover && !form.getValues("imageUrl")) {
              form.setValue("imageUrl", firstMatchCover, { shouldDirty: true });
            }
            fetchMetadataPreview(
              metadataTitle || bestSuggestion,
              barcode,
              true,
            );
          } else if (displayName) {
            setSuggestions(
              data.suggestions?.length ? data.suggestions : [displayName],
            );
            setNameSuggestion(displayName);

            if (!form.getValues("name") || prefilledValues?.name) {
              form.setValue("name", displayName);
            }
            // Apply barcode cover from first match if available and no image set
            const firstMatchCover = data.matches?.[0]?.coverUrl || null;
            if (firstMatchCover && !form.getValues("imageUrl")) {
              form.setValue("imageUrl", firstMatchCover, {
                shouldDirty: true,
              });
            }
            fetchMetadataPreview(metadataTitle || displayName, barcode, true);
          } else {
            setSuggestions([]);
            setNameSuggestion(null);
          }
        }
      } catch (error) {
        rawLog.error("Erreur de recherche:", error);
        setSuggestions([]);
        setNameSuggestion(null);
        setMatches([]);
        setSelectedMatch(null);
        setGuessedShelfId(null);
      }
    },
    [
      setGuessedShelfId,
      setMatches,
      setNameSuggestion,
      setSelectedMatch,
      setSuggestions,
      form,
      activeShelfType,
      fetchMetadataPreview,
      shelves,
      shelfId,
      prefilledValues,
    ],
  );

  // Latest-callback refs. Assigned after commit — writing a ref during render
  // is not allowed — which is early enough: the only readers are post-commit
  // microtasks in the session-bootstrap effect below.
  const handleBarcodeChangeRef = useRef(handleBarcodeChange);
  const fetchMetadataPreviewRef = useRef(fetchMetadataPreview);
  useEffect(() => {
    handleBarcodeChangeRef.current = handleBarcodeChange;
    fetchMetadataPreviewRef.current = fetchMetadataPreview;
  });

  const handleLogoChange = async (file: File | string | null) => {
    if (file != null) {
      if (file instanceof File) {
        if (!file.type.startsWith("image/")) {
          toast.error(t("items.invalidImageFile"));
          form.setValue("imageUrl", null);
          setUserPickedCoverUrl(null);
          return;
        }
        setUserPickedCoverUrl(null);
        form.setValue("imageUrl", file);
      } else {
        setUserPickedCoverUrl(file);
        form.setValue("imageUrl", file);
      }
      // Une image envoyée ou collée est un choix explicite : le moteur ne doit
      // plus la remplacer au prochain rafraîchissement (`coverMode.ts`).
      form.setValue("coverMode", "pinned", { shouldDirty: true });
    } else {
      setUserPickedCoverUrl(null);
      form.setValue("imageUrl", null);
    }
  };

  const lookupReceivableCandidates = useCallback(
    async (query: {
      printKey?: string | null;
      barcode?: string | null;
    }): Promise<ReceivableShelfItem[]> => {
      if (receivableItems.length > 0) return [...receivableItems];
      const printKey = query.printKey?.trim();
      const barcode = query.barcode?.trim();
      if (!printKey && !barcode) return [];
      try {
        const { data } = await axios.get<ReceivableShelfItem[]>("/api/items", {
          params: barcode
            ? { q: barcode, barcodeExact: "true", includeMetadata: "false" }
            : { q: printKey, includeMetadata: "false" },
        });
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    [receivableItems],
  );

  const finishCreateSubmit = useCallback(
    async (updatedItem: ItemFormPayload, valuesShelfId: string) => {
      // Le parent adapte la charge (shelfId scalaire) avant Prisma.
      await onSubmit(updatedItem as unknown as ItemSubmitInput);
      if (itemId) {
        void invalidateItemQueries(queryClient, itemId, [
          shelfId,
          valuesShelfId,
        ]);
      }
      onClose();
    },
    [itemId, onClose, onSubmit, queryClient, shelfId],
  );

  const handleSubmit = async (values: ItemFormValues) => {
    setIsSubmitting(true);
    try {
      // Keep the Affiche pick URL as-is (Booknode CDN stays Booknode). Do not
      // rewrite to a same-role `/uploads` twin — that made Enregistrer stick the
      // BDovore row after reopen. Proxy fetch is budgeted in localize + API.
      const imageUrl = await localizeImageFieldForSubmit(values.imageUrl);
      const backgroundImageUrl = await localizeImageFieldForSubmit(
        values.backgroundImageUrl,
        { trim: false },
      );
      const backImageUrl = await localizeImageFieldForSubmit(
        values.backImageUrl,
        { trim: false },
      );
      const topImageUrl = await localizeImageFieldForSubmit(
        values.topImageUrl,
        { trim: false },
      );
      const endImageUrl = await localizeImageFieldForSubmit(
        values.endImageUrl,
        { trim: false },
      );
      const spineImageUrl = await localizeImageFieldForSubmit(
        values.spineImageUrl,
        { trim: false },
      );

      const {
        purchasePrice,
        absencePrice,
        gradeHouse,
        gradeLabel,
        gradeCertNo,
        gradedAt,
        absenceReason,
        absenceSince,
        absenceRecipient,
        absenceSource,
        absenceCarrier,
        absenceTracking,
        absenceOrderRef,
        absenceOrderUrl,
        absenceNote,
        absenceExpectedAt,
        purchasedAt,
        ...restValues
      } = values;

      // Form payload forwarded to the parent's onSubmit. It carries a scalar
      // `shelfId` (and a raw `id`), which Prisma's *checked* create/update input
      // types don't accept (they expect `shelf: { connect }`); the parent
      // adapts it before hitting Prisma (see ItemFormPayload).
      const updatedItem: ItemFormPayload = {
        ...restValues,
        id: item ? item?.id : undefined,
        ...coverFieldsForSubmit({
          imageUrl,
          coverMode: restValues.coverMode,
          imageTouched:
            form.getFieldState("imageUrl").isDirty ||
            (values.imageUrl !== (item?.imageUrl ?? null) &&
              values.imageUrl !== afficheSelectedCoverUrl),
        }),
        backgroundImageUrl: backgroundImageUrl,
        backImageUrl: backImageUrl ?? null,
        spineImageUrl: spineImageUrl ?? null,
        topImageUrl: topImageUrl ?? null,
        endImageUrl: endImageUrl ?? null,
        purchasePriceCents: parsePriceCents(purchasePrice),
        purchasedAt: purchasedAt?.trim() || null,
        absenceReason: absenceReason?.trim() || null,
        absenceSince: absenceSince?.trim() || null,
        absenceRecipient: absenceRecipient?.trim() || null,
        absenceSource: absenceSource?.trim() || null,
        absenceCarrier: absenceCarrier?.trim() || null,
        absenceTracking: absenceTracking?.trim() || null,
        absenceOrderRef: absenceOrderRef?.trim() || null,
        absenceOrderUrl: absenceOrderUrl?.trim() || null,
        absenceNote: absenceNote?.trim() || null,
        absencePriceCents: parsePriceCents(absencePrice),
        absenceExpectedAt: absenceExpectedAt?.trim() || null,
        gradeHouse: gradeHouse?.trim() || null,
        gradeLabel: gradeLabel?.trim() || null,
        gradeCertNo: gradeCertNo?.trim() || null,
        gradedAt: gradedAt?.trim() || null,
        // Create-from-scan: persist the preview so the item page keeps gallery /
        // facts while background enrichment runs (otherwise only the chosen cover survives).
        // Print identity must travel with the create (ScanFAB / PrintPicker) —
        // local catalogue adapters resolve only by printKey, never by name.
        ...(item
          ? {}
          : {
              metadataPreview:
                fetchedMetadata ?? prefilledValues?.metadataPreview ?? null,
              ...(prefilledValues?.printKey
                ? { printKey: prefilledValues.printKey }
                : {}),
              ...(prefilledValues?.skuKey
                ? {
                    kind: "sealed",
                    skuKey: prefilledValues.skuKey,
                    skuName: prefilledValues.name ?? undefined,
                    skuLanguage: prefilledValues.language ?? undefined,
                  }
                : {}),
              ...(prefilledValues?.language
                ? { language: prefilledValues.language }
                : {}),
              ...(prefilledValues?.setCode
                ? { setCode: prefilledValues.setCode }
                : {}),
            }),
      };

      if (!item) {
        const createQuery = {
          printKey: prefilledValues?.printKey ?? null,
          variant: values.variant ?? prefilledValues?.variant ?? null,
          language: prefilledValues?.language ?? null,
          setCode: prefilledValues?.setCode ?? null,
          barcode: values.barcode?.trim() || null,
        };
        const candidates = await lookupReceivableCandidates(createQuery);
        const match = resolveReceivableForCreate(candidates, createQuery);
        if (match) {
          setAwaitedPrompt({ match, payload: updatedItem });
          return;
        }
      }

      await finishCreateSubmit(updatedItem, values.shelfId);
    } catch (error) {
      if (!isAbortError(error)) {
        rawLog.error("Error submitting form:", error);
        toast.error(t("items.saveFailed"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmReceiveAwaited = useCallback(async () => {
    if (!awaitedPrompt) return;
    setIsReceivingAwaited(true);
    try {
      const updated = await saveItem({
        id: awaitedPrompt.match.id,
        presence: "owned",
        currentShelfId: shelfId,
      } as Parameters<typeof saveItem>[0]);
      await invalidateItemQueries(queryClient, updated.id, [
        shelfId,
        updated.shelfId,
      ]);
      toast.success(t("scanner.receiveSuccess"));
      setAwaitedPrompt(null);
      onClose();
    } catch (error) {
      if (!isAbortError(error)) {
        rawLog.error(error);
        toast.error(t("scanner.receiveFailed"));
      }
    } finally {
      setIsReceivingAwaited(false);
    }
  }, [
    setAwaitedPrompt,
    setIsReceivingAwaited,
    awaitedPrompt,
    onClose,
    queryClient,
    shelfId,
    t,
  ]);

  const confirmAddAsNewAwaited = useCallback(async () => {
    if (!awaitedPrompt) return;
    const { payload } = awaitedPrompt;
    setAwaitedPrompt(null);
    setIsSubmitting(true);
    try {
      await finishCreateSubmit(payload, String(payload.shelfId || shelfId));
    } catch (error) {
      if (!isAbortError(error)) {
        rawLog.error("Error submitting form:", error);
        toast.error(t("items.saveFailed"));
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [
    setAwaitedPrompt,
    setIsSubmitting,
    awaitedPrompt,
    finishCreateSubmit,
    shelfId,
    t,
  ]);

  const handleDelete = async () => {
    if (!item?.id) return;
    setIsDeleting(true);
    try {
      await mutateDelete(item.id);
    } finally {
      setIsDeleting(false);
    }
  };

  return {
    handleClose,
    router,
    handleBarcodeChange,
    handleBarcodeChangeRef,
    fetchMetadataPreviewRef,
    handleLogoChange,
    lookupReceivableCandidates,
    finishCreateSubmit,
    handleSubmit,
    confirmReceiveAwaited,
    confirmAddAsNewAwaited,
    handleDelete,
    mutateDelete,
    reset,
  };
}
