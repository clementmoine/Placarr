"use client";

import { useEffect, useMemo, useState } from "react";
import { Link as LinkIcon, Upload } from "lucide-react";
import { toast } from "sonner";

import {
  MediaPickerTile,
  ShowAllImagesToggle,
} from "@/components/modals/MediaPickerTile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { isUrl } from "@/lib/shared/isUrl";
import { cn } from "@/lib/shared/utils";

export type BoxFaceCandidate = {
  url: string;
  label: string;
  sourceNames: string[];
  detail: string | null;
  proofUrl?: string | null;
};

const PAGE_SIZE = 12;

type Props = {
  /**
   * `back` (dos), `spine` (tranche), `top` (tranche haute du livre) ou `end`
   * (dessus de la cartouche) — sert aux ids et aux textes.
   */
  face: "back" | "spine" | "top" | "end";
  /** Valeur du formulaire : null = automatique, comme l'Affiche en `auto`. */
  value: string | File | null | undefined;
  onChange: (next: string | File | null) => void;
  /** Images du rôle (dos ou tranche) — affichées par défaut. */
  candidates: readonly BoxFaceCandidate[];
  /** Toutes les images de la fiche, avec « Tout afficher ». */
  allCandidates: readonly BoxFaceCandidate[];
  /** Ce que le choix automatique prendrait (tuile « Meilleure source »). */
  autoUrl: string | null;
  displayUrlFor: (url: string) => string;
  onZoom: (url: string) => void;
  onCrop: (url: string) => void;
  onRemove: (url: string) => void;
  removingUrl: string | null;
};

/**
 * Onglet Dos / Tranche de l'édition, mêmes gestes que l'Affiche : tuile
 * « Meilleure source » (choix automatique), images des sources avec zoom,
 * recadrage et suppression, fichier ou URL, pagination.
 */
export function BoxFacePickerTab({
  face,
  value,
  onChange,
  candidates: roleCandidates,
  allCandidates,
  autoUrl,
  displayUrlFor,
  onZoom,
  onCrop,
  onRemove,
  removingUrl,
}: Props) {
  const { t } = useLocale();
  const [showUrl, setShowUrl] = useState(false);
  const [urlValue, setUrlValue] = useState("");
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);
  const candidates = showAll ? allCandidates : roleCandidates;
  const hiddenCount = Math.max(0, allCandidates.length - roleCandidates.length);
  const inputId = `box-face-${face}-upload`;

  const pendingFile = value instanceof File ? value : null;
  const pendingPreview = useMemo(
    () => (pendingFile ? URL.createObjectURL(pendingFile) : null),
    [pendingFile],
  );
  useEffect(() => {
    if (!pendingPreview) return;
    return () => URL.revokeObjectURL(pendingPreview);
  }, [pendingPreview]);

  const selectedUrl = typeof value === "string" && value ? value : null;
  /** Tranche haute et dessus sont couchés, dos et tranche debout. */
  const horizontal = face === "top" || face === "end";
  const isAuto = value == null || value === "";
  const aspectClassName = horizontal
    ? "aspect-[4/1] min-h-20"
    : face === "spine"
      ? "aspect-[1/2.4]"
      : "aspect-[1/1.15]";

  type Tile = {
    key: string;
    url: string;
    displaySrc: string;
    label: string;
    sourceNames: string[];
    detail: string | null;
    proofUrl?: string | null;
    isAppChoice?: boolean;
    isPending?: boolean;
    editable: boolean;
  };

  const tiles = useMemo(() => {
    const list: Tile[] = [];
    if (autoUrl) {
      list.push({
        key: "auto",
        url: autoUrl,
        displaySrc: displayUrlFor(autoUrl),
        label: t("items.editTabs.appChoiceCover"),
        sourceNames: [t("items.editTabs.appChoiceCover")],
        detail: t("items.editTabs.appChoiceCoverDetail"),
        isAppChoice: true,
        editable: false,
      });
    }
    if (pendingPreview && pendingFile) {
      list.push({
        key: "pending",
        url: pendingPreview,
        displaySrc: pendingPreview,
        label: pendingFile.name,
        sourceNames: [],
        detail: null,
        isPending: true,
        editable: false,
      });
    }
    if (
      selectedUrl &&
      !candidates.some((c) => urlsReferToSameLocalizedImage(c.url, selectedUrl))
    ) {
      list.push({
        key: `custom:${selectedUrl}`,
        url: selectedUrl,
        displaySrc: displayUrlFor(selectedUrl),
        label: t("items.editTabs.customFace"),
        sourceNames: [],
        detail: null,
        editable: true,
      });
    }
    for (const candidate of candidates) {
      list.push({
        key: candidate.url,
        ...candidate,
        displaySrc: displayUrlFor(candidate.url),
        editable: true,
      });
    }
    return list;
  }, [
    autoUrl,
    candidates,
    displayUrlFor,
    pendingFile,
    pendingPreview,
    selectedUrl,
    t,
  ]);

  const totalPages = Math.max(1, Math.ceil(tiles.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const isSelected = (tile: Tile) => {
    if (pendingFile) return Boolean(tile.isPending);
    if (isAuto) return Boolean(tile.isAppChoice);
    return (
      !tile.isAppChoice &&
      !tile.isPending &&
      selectedUrl != null &&
      urlsReferToSameLocalizedImage(selectedUrl, tile.url)
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground leading-snug">
        {t(`items.editTabs.${face}Hint`)}
      </p>
      <div className="flex flex-wrap items-center gap-3 pb-3 border-b border-border/60">
        <input
          id={inputId}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (!file.type.startsWith("image/")) {
              toast.error(t("items.invalidImageFile"));
              return;
            }
            onChange(file);
            toast.success(t("common.success"));
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => document.getElementById(inputId)?.click()}
          className="flex items-center gap-1.5 text-xs"
        >
          <Upload className="size-4" />
          {t("items.editTabs.chooseImage")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowUrl(!showUrl)}
          className="flex items-center gap-1.5 text-xs"
        >
          <LinkIcon className="size-4" />
          {t("items.editTabs.enterUrl")}
        </Button>
        {horizontal && !isAuto && !autoUrl && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange(null)}
          >
            {t("items.editTabs.appChoiceCoverDetail")}
          </Button>
        )}
        <ShowAllImagesToggle
          checked={showAll}
          onChange={(next) => {
            setShowAll(next);
            setPage(1);
          }}
          hiddenCount={hiddenCount}
          label={t("items.editTabs.showAllImages")}
        />
      </div>

      {showUrl ? (
        <div className="flex items-center gap-2 p-3 bg-zinc-950/20 dark:bg-zinc-950/30 border border-border rounded-xl animate-fade-in">
          <Input
            type="text"
            placeholder={t("items.editTabs.urlPlaceholder")}
            value={urlValue}
            onChange={(event) => setUrlValue(event.target.value)}
            className="flex-1 text-xs bg-background text-foreground"
          />
          <Button
            type="button"
            size="sm"
            className="text-xs"
            onClick={() => {
              const next = urlValue.trim();
              if (!next) return;
              if (!isUrl(next)) {
                toast.error(t("items.invalidImage"));
                return;
              }
              onChange(next);
              setUrlValue("");
              setShowUrl(false);
              toast.success(t("common.success"));
            }}
          >
            OK
          </Button>
        </div>
      ) : null}

      {tiles.length > 0 ? (
        <div className="flex flex-col gap-4">
          <div
            className={cn(
              "grid gap-4 mt-2",
              horizontal
                ? "grid-cols-2 sm:grid-cols-3"
                : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5",
            )}
          >
            {tiles
              .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
              .map((tile) => (
                <MediaPickerTile
                  key={tile.key}
                  displaySrc={tile.displaySrc}
                  label={tile.label}
                  sourceNames={tile.sourceNames}
                  detail={tile.detail}
                  proofUrl={tile.proofUrl}
                  selected={isSelected(tile)}
                  isAppChoice={tile.isAppChoice}
                  aspectClassName={aspectClassName}
                  captionBelow={horizontal}
                  onSelect={() => {
                    if (tile.isPending) return;
                    onChange(tile.isAppChoice ? null : tile.url);
                  }}
                  onZoom={() => onZoom(tile.url)}
                  onCrop={tile.editable ? () => onCrop(tile.url) : undefined}
                  onRemove={
                    tile.editable ? () => onRemove(tile.url) : undefined
                  }
                  removing={removingUrl === tile.url}
                  cropTitle={t("items.cropImage.action")}
                  removeTitle={t("items.editTabs.removeImage")}
                />
              ))}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-border/40 pt-4 mt-2 select-none">
              <span className="text-xs text-muted-foreground">
                {t("common.page", { current: currentPage, total: totalPages })}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setPage(Math.max(currentPage - 1, 1))}
                  className="h-8 text-xs rounded-lg cursor-pointer"
                >
                  {t("common.previous")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(Math.min(currentPage + 1, totalPages))}
                  className="h-8 text-xs rounded-lg cursor-pointer"
                >
                  {t("common.next")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="text-sm text-muted-foreground py-8 text-center bg-zinc-950/5 dark:bg-zinc-950/10 border border-dashed border-border rounded-xl">
          {t("items.editTabs.noMetadata")}
        </div>
      )}
    </div>
  );
}
