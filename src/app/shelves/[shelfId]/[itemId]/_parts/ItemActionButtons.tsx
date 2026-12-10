"use client";

import type { ItemWithMetadata } from "@/types/items";

import { toast } from "sonner";
import {
  Wrench,
  RefreshCw,
  X,
  Loader2,
  PackageOpen,
  ListChecks,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import {
  attachItemContainment,
  detachItemContainment,
  openSealedItem,
} from "@/lib/api/items";
import { ResetMetadataButton } from "@/components/ResetMetadataButton";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import { countsAsOwned } from "@/core/collect/itemAbsence";
import { canDeclareSealedPulls } from "@/core/collect/sealedOpen";

import type { getItemContainment } from "@/lib/api/items";
import type { useItemMetadataRefresh } from "./useItemMetadataRefresh";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Les actions de la fiche : modifier, ouvrir un scellé, déclarer son contenu,
 * ranger ou sortir d'un contenant, rafraîchir ou réinitialiser la fiche.
 */
export function ItemActionButtons({
  item,
  shelfId,
  isPending,
  canEditItem,
  itemContainment,
  onEdit,
  onDeclareSealed,
  isMetadataRefreshing,
  isEnrichingOnly,
  isCancellingMetadataRefresh,
  isRefreshingMetadata,
  handleCancelMetadataRefresh,
  handleRefreshMetadata,
  handleResetMetadata,
}: ItemActionButtonsProps) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [openingSealed, setOpeningSealed] = useState(false);
  const [containmentBusy, setContainmentBusy] = useState(false);
  return (
    <>
      {/* Action Buttons */}
      {isPending ? (
        <div className="flex flex-wrap gap-2.5 mt-1">
          <Skeleton className="h-10 w-28 rounded-xl" />
          <Skeleton className="h-10 w-36 rounded-xl" />
        </div>
      ) : (
        canEditItem && (
          <div className="flex flex-wrap gap-2.5 mt-1 select-none">
            <Button
              variant="default"
              className="bg-primary hover:bg-primary/95 text-primary-foreground border-none rounded-xl h-10 px-4 text-sm font-bold shadow-sm cursor-pointer"
              onClick={() => {
                onEdit();
              }}
            >
              <Wrench className="size-4 mr-1.5" />
              {t("items.editItem")}
            </Button>
            {item?.kind === "sealed" && !item.openedAt ? (
              <Button
                variant="secondary"
                className="bg-card hover:bg-accent hover:text-accent-foreground text-foreground border border-border dark:border-zinc-800 rounded-xl h-10 px-4 text-sm font-bold shadow-sm cursor-pointer"
                disabled={openingSealed}
                onClick={() => {
                  void (async () => {
                    setOpeningSealed(true);
                    try {
                      let packCount: number | null = null;
                      let childBoosterSlug: string | null = null;
                      let result: Awaited<
                        ReturnType<typeof openSealedItem>
                      > | null = null;
                      for (let attempt = 0; attempt < 3; attempt += 1) {
                        try {
                          result = await openSealedItem(item.id, {
                            shelfId,
                            createShell: true,
                            ...(packCount != null ? { packCount } : {}),
                            ...(childBoosterSlug ? { childBoosterSlug } : {}),
                          });
                          break;
                        } catch (err) {
                          const reason =
                            err &&
                            typeof err === "object" &&
                            "response" in err &&
                            (
                              err as {
                                response?: {
                                  data?: { reason?: string };
                                };
                              }
                            ).response?.data?.reason;
                          if (reason === "needs_pack_count") {
                            const raw = window.prompt(
                              t("items.sealedOpen.askPackCount"),
                            );
                            if (raw == null) return;
                            const parsed = Number.parseInt(raw.trim(), 10);
                            if (!Number.isFinite(parsed) || parsed <= 0) {
                              toast.error(t("items.sealedOpen.failed"));
                              return;
                            }
                            packCount = parsed;
                            continue;
                          }
                          if (reason === "needs_child_slug") {
                            const raw = window.prompt(
                              t("items.sealedOpen.askChildSlug"),
                            );
                            if (raw == null) return;
                            const slug = raw.trim();
                            if (!slug) {
                              toast.error(t("items.sealedOpen.failed"));
                              return;
                            }
                            childBoosterSlug = slug;
                            continue;
                          }
                          throw err;
                        }
                      }
                      if (!result) {
                        toast.error(t("items.sealedOpen.failed"));
                        return;
                      }
                      toast.success(
                        result.childCount > 0
                          ? t("items.sealedOpen.success", {
                              count: result.childCount,
                            })
                          : t("items.sealedOpen.successUnit"),
                      );
                      await queryClient.invalidateQueries({
                        queryKey: ["shelf", shelfId],
                      });
                      await queryClient.invalidateQueries({
                        queryKey: ["item-events", item.id],
                      });
                    } catch {
                      toast.error(t("items.sealedOpen.failed"));
                    } finally {
                      setOpeningSealed(false);
                    }
                  })();
                }}
              >
                {openingSealed ? (
                  <Loader2 className="size-4 mr-1.5 animate-spin" />
                ) : (
                  <PackageOpen className="size-4 mr-1.5" />
                )}
                {t("items.sealedOpen.action")}
              </Button>
            ) : null}
            {item &&
            canDeclareSealedPulls({
              kind: item.kind,
              skuKey: item.skuKey,
              countsAsOwned: countsAsOwned(item),
            }) ? (
              <Button
                variant="secondary"
                className="bg-card hover:bg-accent hover:text-accent-foreground text-foreground border border-border dark:border-zinc-800 rounded-xl h-10 px-4 text-sm font-bold shadow-sm cursor-pointer"
                onClick={onDeclareSealed}
              >
                <ListChecks className="size-4 mr-1.5" />
                {t("items.sealedDeclare.action")}
              </Button>
            ) : null}
            {itemContainment?.currentParent ? (
              <Button
                variant="secondary"
                className="bg-card hover:bg-accent hover:text-accent-foreground text-foreground border border-border dark:border-zinc-800 rounded-xl h-10 px-4 text-sm font-bold shadow-sm cursor-pointer"
                disabled={containmentBusy}
                title={t("items.containment.inside", {
                  name: itemContainment.currentParent.name,
                })}
                onClick={() => {
                  void (async () => {
                    setContainmentBusy(true);
                    try {
                      await detachItemContainment(item!.id, {
                        shelfId,
                      });
                      toast.success(t("items.containment.detached"));
                      await queryClient.invalidateQueries({
                        queryKey: [
                          "shelf",
                          shelfId,
                          "items",
                          item!.id,
                          "containment",
                        ],
                      });
                      await queryClient.invalidateQueries({
                        queryKey: ["item-events", item!.id],
                      });
                    } catch {
                      toast.error(t("items.containment.detachFailed"));
                    } finally {
                      setContainmentBusy(false);
                    }
                  })();
                }}
              >
                {containmentBusy ? (
                  <Loader2 className="size-4 mr-1.5 animate-spin" />
                ) : (
                  <PackageOpen className="size-4 mr-1.5" />
                )}
                {t("items.containment.detach")}
              </Button>
            ) : null}
            {!itemContainment?.currentParent &&
            (itemContainment?.candidates?.length ?? 0) > 0 ? (
              <label className="inline-flex items-center gap-2 bg-card border border-border dark:border-zinc-800 rounded-xl h-10 px-3 text-sm font-bold shadow-sm">
                <span className="text-muted-foreground whitespace-nowrap">
                  {t("items.containment.reattach")}
                </span>
                <select
                  className="bg-transparent border-0 text-foreground text-sm font-bold max-w-[14rem] cursor-pointer disabled:opacity-60"
                  disabled={containmentBusy}
                  defaultValue=""
                  onChange={(event) => {
                    const parentId = event.target.value;
                    event.target.value = "";
                    if (!parentId || !item) return;
                    const parentName =
                      itemContainment?.candidates.find(
                        (row) => row.id === parentId,
                      )?.name ?? parentId;
                    void (async () => {
                      setContainmentBusy(true);
                      try {
                        await attachItemContainment(item.id, {
                          shelfId,
                          parentId,
                        });
                        toast.success(
                          t("items.containment.attached", {
                            name: parentName,
                          }),
                        );
                        await queryClient.invalidateQueries({
                          queryKey: [
                            "shelf",
                            shelfId,
                            "items",
                            item.id,
                            "containment",
                          ],
                        });
                        await queryClient.invalidateQueries({
                          queryKey: ["item-events", item.id],
                        });
                      } catch {
                        toast.error(t("items.containment.attachFailed"));
                      } finally {
                        setContainmentBusy(false);
                      }
                    })();
                  }}
                >
                  <option value="">
                    {t("items.containment.reattachPick")}
                  </option>
                  {itemContainment!.candidates.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name} (
                      {t("items.containment.slotsLeft", {
                        remaining: row.remaining,
                      })}
                      )
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <Button
              variant="secondary"
              className="bg-card hover:bg-accent hover:text-accent-foreground text-foreground border border-border dark:border-zinc-800 rounded-xl h-10 px-4 text-sm font-bold shadow-sm cursor-pointer"
              onClick={
                isMetadataRefreshing
                  ? handleCancelMetadataRefresh
                  : handleRefreshMetadata
              }
              disabled={
                isEnrichingOnly ||
                isCancellingMetadataRefresh ||
                (isRefreshingMetadata && !item?.id)
              }
            >
              {isMetadataRefreshing ? (
                <>
                  {isCancellingMetadataRefresh ? (
                    <Loader2 className="size-4 mr-1.5 animate-spin" />
                  ) : (
                    <X className="size-4 mr-1.5" />
                  )}
                  {t("items.cancelMetadataRefresh")}
                </>
              ) : (
                <>
                  <RefreshCw
                    className={cn(
                      "size-4 mr-1.5",
                      isEnrichingOnly && "animate-spin",
                    )}
                  />
                  {t("items.refreshMetadata")}
                </>
              )}
            </Button>
            {!isMetadataRefreshing ? (
              <ResetMetadataButton
                disabled={isEnrichingOnly || isRefreshingMetadata}
                onConfirm={handleResetMetadata}
              />
            ) : null}
          </div>
        )
      )}
    </>
  );
}

type ItemActionButtonsProps = {
  item: ItemWithMetadata | undefined;
  shelfId: string;
  isPending: boolean;
  canEditItem: boolean;
  itemContainment: Awaited<ReturnType<typeof getItemContainment>> | undefined;
  onEdit: () => void;
  onDeclareSealed: () => void;
} & Pick<
  ReturnType<typeof useItemMetadataRefresh>,
  | "isMetadataRefreshing"
  | "isEnrichingOnly"
  | "isCancellingMetadataRefresh"
  | "isRefreshingMetadata"
  | "handleCancelMetadataRefresh"
  | "handleRefreshMetadata"
  | "handleResetMetadata"
>;
