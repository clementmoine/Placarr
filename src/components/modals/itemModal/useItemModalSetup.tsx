"use client";

import {
  itemFormDefaults,
  itemFormSchema,
  type ItemFormValues,
} from "./itemFormSchema";
import { toast } from "sonner";
import { useForm, useWatch } from "react-hook-form";
import { useCallback, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

import { findOwnedIdentityPeers } from "@/core/collect/receivableMatches";

import { useDebounce } from "@/lib/client/hooks/useDebounce";
import { getItem, getItemTrades, unlinkItemTrade } from "@/lib/api/items";
import { getShelf, getShelves } from "@/lib/api/shelves";
import { getAspectRatio } from "@/lib/text/cardFormat";

import { type Shelf } from "@/generated/prisma/browser";
import type { ItemWithMetadata } from "@/types/items";
import type { ShelfWithItemCount } from "@/types/shelves";
import { useRefetchItemWhenMetadataIdle } from "@/core/collect/useRefetchItemWhenMetadataIdle";

import type { ItemModalBase } from "./itemModalTypes";

type Ctx = ItemModalBase;

/** Formulaire, lectures (objet, étagère, étagères), étagère active, absence et échange. */
export function useItemModalSetup(ctx: Ctx) {
  const {
    identityPeerItems,
    isOpen,
    itemId,
    prefilledValues,
    shelfId,
    shelfType,
  } = ctx;
  const { t, locale } = useLocale();

  const itemSchema = useMemo(() => itemFormSchema(t), [t]);

  const defaultValues: ItemFormValues = useMemo(
    () => itemFormDefaults(shelfId, prefilledValues),
    [shelfId, prefilledValues],
  );

  const form = useForm({
    resolver: zodResolver(itemSchema),
    defaultValues,
  });

  const debounce = useDebounce(1000);

  const queryClient = useQueryClient();

  const { data: item } = useQuery<ItemWithMetadata>({
    queryKey: ["shelf", shelfId, "items", itemId],
    queryFn: () => getItem(itemId!, shelfId),
    enabled: Boolean(isOpen && itemId && shelfId),
    refetchOnMount: "always",
    initialData: () =>
      queryClient.getQueryData<ItemWithMetadata>([
        "shelf",
        shelfId,
        "items",
        itemId,
      ]),
  });

  useRefetchItemWhenMetadataIdle(queryClient, item, shelfId);

  const { data: shelf } = useQuery<Shelf>({
    queryKey: ["shelf", shelfId],
    queryFn: () => getShelf(shelfId),
    enabled: Boolean(isOpen && shelfId),
    initialData: () => queryClient.getQueryData<Shelf>(["shelf", shelfId]),
  });

  // Lite list for the picker — skip bestItem; reuse grid cache while it loads.
  const { data: shelves } = useQuery<ShelfWithItemCount[]>({
    queryKey: ["shelves", "picker"],
    queryFn: () => getShelves(null, { lite: true }),
    enabled: isOpen,
    placeholderData: () =>
      queryClient.getQueryData<ShelfWithItemCount[]>(["shelves", "picker"]) ??
      queryClient.getQueryData<ShelfWithItemCount[]>(["shelves"]),
  });

  const hasPrefilledScanImage =
    !itemId &&
    typeof prefilledValues?.imageUrl === "string" &&
    prefilledValues.imageUrl.trim().length > 0;
  const prefilledScanImageUrl = hasPrefilledScanImage
    ? prefilledValues?.imageUrl?.trim() || null
    : null;

  // useWatch (abonnement par champ) au lieu de form.watch : API compatible
  // avec le compilateur React et re-rendus limités au champ concerné.
  const currentShelfId = useWatch({ control: form.control, name: "shelfId" });
  const watchedPresence = useWatch({
    control: form.control,
    name: "presence",
  });
  const watchedAbsenceReason = useWatch({
    control: form.control,
    name: "absenceReason",
  });
  const watchedVariant = useWatch({ control: form.control, name: "variant" });

  const orderDuplicateWarning = useMemo(() => {
    if (watchedPresence !== "away") return null;
    if (watchedAbsenceReason !== "ordered") return null;
    const printKey =
      item?.printKey?.trim() || prefilledValues?.printKey?.trim() || "";
    if (!printKey) return null;
    const peers = findOwnedIdentityPeers(identityPeerItems, {
      printKey,
      variant: watchedVariant ?? item?.variant ?? prefilledValues?.variant,
      language: item?.language ?? prefilledValues?.language,
      setCode: item?.setCode ?? prefilledValues?.setCode,
      excludeId: item?.id ?? itemId ?? null,
    });
    if (peers.length === 0) return null;
    return t("items.absence.orderDuplicateWarning", {
      name: peers[0]!.name,
      count: peers.length,
    });
  }, [
    watchedPresence,
    watchedAbsenceReason,
    watchedVariant,
    identityPeerItems,
    item,
    itemId,
    prefilledValues,
    t,
  ]);

  const clearAbsenceToOwned = useCallback(() => {
    form.setValue("presence", "owned", { shouldDirty: true });
    form.setValue("absenceReason", "", { shouldDirty: true });
    form.setValue("absenceRecipient", "", { shouldDirty: true });
    form.setValue("absenceSource", "", { shouldDirty: true });
    form.setValue("absenceCarrier", "", { shouldDirty: true });
    form.setValue("absenceTracking", "", { shouldDirty: true });
    form.setValue("absenceOrderRef", "", { shouldDirty: true });
    form.setValue("absenceOrderUrl", "", { shouldDirty: true });
    form.setValue("absenceNote", "", { shouldDirty: true });
    form.setValue("absencePrice", "", { shouldDirty: true });
    form.setValue("absenceExpectedAt", "", { shouldDirty: true });
    form.setValue("absenceSince", "", { shouldDirty: true });
  }, [form]);

  const [tradeRecoverOpen, setTradeRecoverOpen] = useState(false);
  const [tradeRecoverBusy, setTradeRecoverBusy] = useState(false);

  const handleRecoverPast = useCallback(() => {
    if (watchedAbsenceReason === "exchanged" && item?.id && !tradeRecoverOpen) {
      setTradeRecoverOpen(true);
      return;
    }
    clearAbsenceToOwned();
  }, [watchedAbsenceReason, item?.id, tradeRecoverOpen, clearAbsenceToOwned]);

  const tradeItemId = item?.id;
  const finishTradeRecover = useCallback(
    async (breakLinks: boolean) => {
      if (!tradeItemId) {
        clearAbsenceToOwned();
        setTradeRecoverOpen(false);
        return;
      }
      setTradeRecoverBusy(true);
      try {
        if (breakLinks) {
          const { links } = await getItemTrades(tradeItemId, shelfId);
          for (const link of links) {
            await unlinkItemTrade(tradeItemId, { linkId: link.id }, shelfId);
          }
        }
        clearAbsenceToOwned();
        setTradeRecoverOpen(false);
      } catch {
        toast.error(t("items.trade.unlinkFailed"));
      } finally {
        setTradeRecoverBusy(false);
      }
    },
    [tradeItemId, shelfId, clearAbsenceToOwned, t],
  );

  // Radix SelectValue stays blank until a matching SelectItem exists — seed the
  // current shelf so the trigger never flashes empty while the list loads.
  // When the scan knows a shelf type, keep the picker on compatible shelves.
  const shelfOptions = useMemo(() => {
    type Opt = { id: string; name: string; type?: Shelf["type"] | null };
    const byId = new Map<string, Opt>();
    const typeFilter = shelfType ?? null;
    for (const entry of shelves ?? []) {
      if (typeFilter && entry.type && entry.type !== typeFilter) continue;
      byId.set(entry.id, {
        id: entry.id,
        name: entry.name,
        type: entry.type,
      });
    }
    const cachedCurrent =
      queryClient.getQueryData<Shelf>(["shelf", shelfId]) ??
      queryClient
        .getQueryData<ShelfWithItemCount[]>(["shelves"])
        ?.find((entry) => entry.id === shelfId);
    const seed = (
      id: string | null | undefined,
      name?: string | null,
      type?: Shelf["type"] | null,
    ) => {
      if (!id || byId.has(id)) return;
      byId.set(id, {
        id,
        name: name?.trim() || id,
        type: type ?? null,
      });
    };
    seed(
      shelfId,
      shelf?.name ?? cachedCurrent?.name,
      shelf?.type ?? cachedCurrent?.type ?? shelfType,
    );
    seed(
      currentShelfId,
      shelf?.name ?? cachedCurrent?.name,
      shelf?.type ?? cachedCurrent?.type ?? shelfType,
    );
    seed(item?.shelfId, item?.shelf?.name, item?.shelf?.type);
    // Always keep the currently selected / prefilled shelf visible even if
    // type filter would hide it (user can still change type via that shelf).
    seed(prefilledValues?.shelfId, null, typeFilter);
    return Array.from(byId.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }, [
    shelves,
    shelfId,
    shelf?.name,
    shelf?.type,
    shelfType,
    prefilledValues?.shelfId,
    currentShelfId,
    item?.shelfId,
    item?.shelf?.name,
    item?.shelf?.type,
    queryClient,
  ]);

  const selectedShelf = shelves?.find((s) => s.id === currentShelfId);
  const activeShelfType = selectedShelf?.type || shelfType;
  const activeShelf = selectedShelf || shelf;

  const activeShelfForMedia = useMemo(
    () => ({
      type: activeShelfType,
      name:
        activeShelf?.name ??
        shelves?.find((entry) => entry.id === currentShelfId)?.name ??
        shelves?.find((entry) => entry.id === shelfId)?.name ??
        item?.shelf?.name ??
        shelf?.name ??
        currentShelfId ??
        shelfId,
      // Cover Affiche ranking targets this frame (square LD/vinyl vs DVD portrait).
      cardFormat:
        activeShelf?.cardFormat ??
        item?.shelf?.cardFormat ??
        shelf?.cardFormat ??
        null,
    }),
    [
      activeShelf?.cardFormat,
      activeShelf?.name,
      activeShelfType,
      currentShelfId,
      item?.shelf?.cardFormat,
      item?.shelf?.name,
      shelf?.cardFormat,
      shelf?.name,
      shelfId,
      shelves,
    ],
  );

  const itemAspectRatio = useMemo(() => {
    return getAspectRatio(
      activeShelf?.cardFormat,
      activeShelf?.type || shelfType,
    );
  }, [activeShelf, shelfType]);

  return {
    itemSchema,
    defaultValues,
    form,
    debounce,
    queryClient,
    hasPrefilledScanImage,
    prefilledScanImageUrl,
    currentShelfId,
    watchedPresence,
    watchedAbsenceReason,
    watchedVariant,
    orderDuplicateWarning,
    clearAbsenceToOwned,
    tradeRecoverOpen,
    setTradeRecoverOpen,
    tradeRecoverBusy,
    setTradeRecoverBusy,
    handleRecoverPast,
    tradeItemId,
    finishTradeRecover,
    shelfOptions,
    selectedShelf,
    activeShelfType,
    activeShelf,
    activeShelfForMedia,
    itemAspectRatio,
    t,
    locale,
    item,
    shelf,
    shelves,
  };
}
