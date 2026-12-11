"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookMarked, Link2, Loader2, PencilLine } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  decideItemCatalogLink,
  getItemCatalogLink,
  type ItemCatalogLinkState,
} from "@/lib/api/items";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";
import { intlLocale } from "@/core/locale/intl";

type Props = {
  itemId: string;
  shelfId: string;
  canEdit?: boolean;
  className?: string;
};

type Action = "accept" | "reject" | "revert";

/**
 * Origine de l'item (catalogue, relié a posteriori, manuel) et propositions de
 * lien en attente — backlog P0 §4/§5. Un lien automatique s'annule d'ici.
 */
export function ItemCatalogOrigin({
  itemId,
  shelfId,
  canEdit = true,
  className,
}: Props) {
  const { t, locale } = useLocale();
  const queryClient = useQueryClient();
  const queryKey = ["itemCatalogLink", shelfId, itemId];

  const linkQuery = useQuery({
    queryKey,
    queryFn: () => getItemCatalogLink(itemId, shelfId),
    enabled: Boolean(itemId),
  });

  const decide = useMutation({
    mutationFn: (input: { linkId: string; action: Action }) =>
      decideItemCatalogLink(itemId, input, shelfId),
    onSuccess: (state: ItemCatalogLinkState, input) => {
      queryClient.setQueryData(queryKey, state);
      // L'identité de l'item a changé : la fiche se relit.
      void queryClient.invalidateQueries({
        queryKey: ["shelf", shelfId, "items", itemId],
      });
      const done: Record<Action, string> = {
        accept: "items.catalogLink.accepted",
        reject: "items.catalogLink.rejected",
        revert: "items.catalogLink.reverted",
      };
      toast.success(t(done[input.action]));
    },
    onError: () => toast.error(t("items.catalogLink.failed")),
  });

  const state = linkQuery.data;
  if (linkQuery.isLoading) {
    return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
  }
  if (!state) return null;

  const { origin, proposals } = state;
  const dateFmt = new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "medium",
  });

  let label: string;
  let Icon = BookMarked;
  if (origin.kind === "catalogue") {
    label = t("items.catalogLink.catalogue");
  } else if (origin.kind === "linked") {
    Icon = Link2;
    label = `${t("items.catalogLink.linked", {
      date: dateFmt.format(new Date(origin.linkedAt)),
    })} ${
      origin.method === "barcode"
        ? t("items.catalogLink.linkedByBarcode")
        : t("items.catalogLink.linkedByTitle")
    }`;
  } else {
    Icon = PencilLine;
    label = origin.enriched
      ? t("items.catalogLink.manualEnriched")
      : t("items.catalogLink.manual");
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-border/60 bg-zinc-50/40 dark:bg-zinc-950/20 p-3 sm:p-4 flex flex-col gap-3",
        className,
      )}
      data-testid="item-catalog-origin"
    >
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-muted-foreground" />
        <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
          {t("items.catalogLink.title")}
        </p>
      </div>
      <div className="flex items-center justify-between gap-2 -mt-1">
        <p className="text-sm text-foreground">{label}</p>
        {canEdit && origin.kind === "linked" ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={decide.isPending}
            onClick={() =>
              decide.mutate({ linkId: origin.linkId, action: "revert" })
            }
          >
            {t("items.catalogLink.revert")}
          </Button>
        ) : null}
      </div>

      {origin.kind === "manual" && proposals.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold text-foreground">
            {t("items.catalogLink.proposalsTitle")}
          </p>
          <p className="text-[11px] text-muted-foreground leading-snug -mt-1">
            {t("items.catalogLink.proposalsHint")}
          </p>
          <ul className="flex flex-col gap-2">
            {proposals.map((proposal) => (
              <li
                key={proposal.id}
                className="flex items-center gap-2 justify-between rounded-lg border border-border/50 bg-background/60 px-2.5 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {proposal.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- vignette catalogue locale (/assets), pas de loader next/image
                    <img
                      src={proposal.imageUrl}
                      alt=""
                      className="h-10 w-auto rounded object-contain shrink-0"
                    />
                  ) : null}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {proposal.title ?? proposal.targetKey}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {proposal.reference ?? proposal.targetKey}
                    </p>
                  </div>
                </div>
                {canEdit ? (
                  <div className="flex gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      disabled={decide.isPending}
                      onClick={() =>
                        decide.mutate({ linkId: proposal.id, action: "accept" })
                      }
                    >
                      {t("items.catalogLink.accept")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={decide.isPending}
                      onClick={() =>
                        decide.mutate({ linkId: proposal.id, action: "reject" })
                      }
                    >
                      {t("items.catalogLink.reject")}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
