"use client";

import type { CSSProperties } from "react";
import { Check, Crop, Loader2, Maximize2, Trash2 } from "lucide-react";

import { AttachmentSourceChip } from "@/components/AttachmentSourceChip";
import { RemoteImage } from "@/components/RemoteImage";
import { cn } from "@/lib/shared/utils";

/**
 * Une image à choisir dans l'édition (Affiche, Fond, Dos, Tranche) : sélection,
 * zoom, recadrage, suppression, source avec preuve. Un seul composant pour que
 * tous les onglets d'image se comportent pareil.
 */
export type MediaPickerTileProps = {
  displaySrc: string;
  label: string;
  sourceNames: string[];
  detail?: string | null;
  proofUrl?: string | null;
  selected: boolean;
  /** Choix automatique de l'app (« Meilleure source ») : bordure pointillée. */
  isAppChoice?: boolean;
  /** Forme de la tuile : classe Tailwind (`aspect-[1.7/1]`) ou style. */
  aspectClassName?: string;
  aspectStyle?: CSSProperties;
  captionBelow?: boolean;
  fit?: "contain" | "cover";
  backgroundClassName?: string;
  onSelect: () => void;
  onZoom?: () => void;
  onCrop?: () => void;
  onRemove?: () => void;
  removing?: boolean;
  cropTitle?: string;
  removeTitle?: string;
};

const OVERLAY_BUTTON =
  "absolute right-2 bg-black/60 text-white backdrop-blur-md p-1.5 rounded-lg border border-white/10 shadow-md active:scale-95 transition-all opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 z-30 cursor-pointer";

export function MediaPickerTile(props: MediaPickerTileProps) {
  const {
    displaySrc,
    label,
    sourceNames,
    detail,
    proofUrl,
    selected,
    isAppChoice,
    aspectClassName,
    aspectStyle,
    captionBelow = false,
    fit = "contain",
    backgroundClassName = "bg-white",
    onSelect,
    onZoom,
    onCrop,
    onRemove,
    removing,
    cropTitle,
    removeTitle,
  } = props;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        "group relative overflow-hidden rounded-xl border-2 text-left transition-all duration-200 outline-none flex flex-col items-center justify-center cursor-pointer",
        backgroundClassName,
        !captionBelow && aspectClassName,
        isAppChoice && "border-dashed border-zinc-400 dark:border-zinc-500",
        selected
          ? "border-amber-600 dark:border-amber-500 shadow-md ring-2 ring-amber-600/30"
          : "border-border/60 hover:border-border hover:shadow-sm",
      )}
      style={captionBelow ? undefined : aspectStyle}
    >
      <div
        className={cn(
          captionBelow ? "relative w-full" : "absolute inset-0",
          captionBelow && aspectClassName,
        )}
        style={captionBelow ? aspectStyle : undefined}
      >
        <RemoteImage
          src={displaySrc}
          alt={label}
          sizes="180px"
          className={cn(
            "absolute inset-0 w-full h-full transition-transform duration-300 group-hover:scale-105",
            fit === "cover" ? "object-cover" : "object-contain",
          )}
        />

        {onZoom ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onZoom();
            }}
            className={cn(OVERLAY_BUTTON, "bottom-2 hover:bg-black/85")}
          >
            <Maximize2 className="size-3.5" />
          </button>
        ) : null}

        {onCrop ? (
          <button
            type="button"
            title={cropTitle}
            onClick={(event) => {
              event.stopPropagation();
              onCrop();
            }}
            className={cn(
              OVERLAY_BUTTON,
              captionBelow ? "bottom-2 right-11" : "bottom-11",
              "hover:bg-black/85",
            )}
          >
            <Crop className="size-3.5" />
          </button>
        ) : null}

        {onRemove ? (
          <button
            type="button"
            title={removeTitle}
            disabled={removing}
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
            className={cn(
              OVERLAY_BUTTON,
              captionBelow ? "bottom-2 right-20" : "bottom-20",
              "hover:bg-red-700/90 disabled:opacity-50",
            )}
          >
            {removing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
          </button>
        ) : null}

        {selected ? (
          <div className="absolute top-1.5 right-1.5 bg-amber-600 dark:bg-amber-500 text-white rounded-full p-1 shadow-md z-20">
            <Check className="size-3" />
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          "z-30",
          captionBelow
            ? "w-full min-w-0 bg-zinc-950 px-2 pt-2"
            : "absolute top-1.5 left-1.5",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <AttachmentSourceChip
          className="items-start"
          badgeClassName="text-[8px] font-extrabold bg-black/85 tracking-wider leading-none"
          detailClassName="text-[8px] bg-black/85 text-zinc-300 leading-none"
          sourceNames={sourceNames}
          detail={detail ?? null}
          proofUrl={proofUrl ?? null}
        />
      </div>

      <div
        className={cn(
          "p-1.5 text-[10px] text-zinc-300 font-semibold truncate",
          captionBelow
            ? "w-full bg-zinc-950 px-2"
            : "absolute bottom-0 left-0 right-0 bg-zinc-950/80 backdrop-blur-sm text-center",
        )}
      >
        {label}
      </div>
    </div>
  );
}

/**
 * « Tout afficher » : par défaut un onglet d'image ne montre que les images de
 * son rôle (face, dos, tranche, fond) ; cette case lève le filtre.
 */
export function ShowAllImagesToggle(props: {
  checked: boolean;
  onChange: (next: boolean) => void;
  hiddenCount: number;
  label: string;
}) {
  if (!props.checked && props.hiddenCount === 0) return null;
  return (
    <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
      <input
        type="checkbox"
        className="size-3.5 accent-amber-600"
        checked={props.checked}
        onChange={(event) => props.onChange(event.target.checked)}
      />
      {props.label}
      {!props.checked && props.hiddenCount > 0 ? (
        <span className="tabular-nums">(+{props.hiddenCount})</span>
      ) : null}
    </label>
  );
}
