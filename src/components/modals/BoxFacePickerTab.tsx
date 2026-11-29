"use client";

import { useState } from "react";
import { Check, Link as LinkIcon, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";

import { AttachmentSourceChip } from "@/components/AttachmentSourceChip";
import { RemoteImage } from "@/components/RemoteImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { isUrl } from "@/lib/shared/isUrl";
import { cn } from "@/lib/shared/utils";

export type BoxFaceCandidate = {
  url: string;
  label: string;
  sourceNames: string[];
  detail: string | null;
};

type Props = {
  /** `back` (dos) ou `spine` (tranche) — sert aux ids et aux textes. */
  face: "back" | "spine";
  value: string | File | null | undefined;
  onChange: (next: string | File | null) => void;
  candidates: readonly BoxFaceCandidate[];
  displayUrlFor: (url: string) => string;
};

/**
 * Onglet Dos / Tranche de l'édition : choix automatique (null), une image de la
 * fiche, un fichier ou une URL. Même gestes que l'onglet Fond, en plus court.
 */
export function BoxFacePickerTab({
  face,
  value,
  onChange,
  candidates,
  displayUrlFor,
}: Props) {
  const { t } = useLocale();
  const [showUrl, setShowUrl] = useState(false);
  const [urlValue, setUrlValue] = useState("");
  const inputId = `box-face-${face}-upload`;
  const selected = typeof value === "string" ? value : null;
  const isAuto = value == null || value === "";
  const pendingFile = value instanceof File ? value : null;
  // Tranche = bande verticale étroite ; dos = format jaquette.
  const tileAspect = face === "spine" ? "aspect-[1/2.4]" : "aspect-[1/1.15]";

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
        {pendingFile ? (
          <span className="text-xs text-muted-foreground truncate">
            {pendingFile.name}
          </span>
        ) : null}
      </div>

      {showUrl ? (
        <div className="flex items-center gap-2 p-3 bg-zinc-950/20 dark:bg-zinc-950/30 border border-border rounded-xl">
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
            }}
          >
            OK
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={cn(
            "relative rounded-xl border-2 flex flex-col items-center justify-center gap-1.5 p-2 text-center text-[11px] font-semibold transition-all",
            tileAspect,
            isAuto
              ? "border-amber-600 dark:border-amber-500 ring-2 ring-amber-600/30"
              : "border-border/60 hover:border-border",
          )}
        >
          <Sparkles className="size-4 text-muted-foreground" />
          {t("items.editTabs.autoFace")}
          {isAuto ? (
            <span className="absolute top-1.5 right-1.5 bg-amber-600 dark:bg-amber-500 text-white rounded-full p-1">
              <Check className="size-3" />
            </span>
          ) : null}
        </button>

        {selected && !candidates.some((c) => c.url === selected) ? (
          <FaceTile
            url={selected}
            label={t("items.editTabs.customFace")}
            sourceNames={[]}
            detail={null}
            selected
            tileAspect={tileAspect}
            displayUrlFor={displayUrlFor}
            onSelect={() => onChange(selected)}
          />
        ) : null}

        {candidates.map((candidate) => (
          <FaceTile
            key={candidate.url}
            {...candidate}
            selected={selected === candidate.url}
            tileAspect={tileAspect}
            displayUrlFor={displayUrlFor}
            onSelect={() => onChange(candidate.url)}
          />
        ))}
      </div>
    </div>
  );
}

function FaceTile(props: {
  url: string;
  label: string;
  sourceNames: string[];
  detail: string | null;
  selected: boolean;
  tileAspect: string;
  displayUrlFor: (url: string) => string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onSelect}
      className={cn(
        "group relative overflow-hidden rounded-xl border-2 bg-zinc-950/20 transition-all",
        props.tileAspect,
        props.selected
          ? "border-amber-600 dark:border-amber-500 ring-2 ring-amber-600/30"
          : "border-border/60 hover:border-border",
      )}
    >
      <RemoteImage
        src={props.displayUrlFor(props.url)}
        alt={props.label}
        sizes="140px"
        className="w-full h-full object-contain"
      />
      {props.selected ? (
        <span className="absolute top-1.5 right-1.5 bg-amber-600 dark:bg-amber-500 text-white rounded-full p-1 z-20">
          <Check className="size-3" />
        </span>
      ) : null}
      {props.sourceNames.length > 0 ? (
        <span className="absolute top-1.5 left-1.5 z-20">
          <AttachmentSourceChip
            className="items-start"
            badgeClassName="text-[8px] font-extrabold bg-black/85 tracking-wider leading-none"
            detailClassName="text-[8px] bg-black/85 text-zinc-300 leading-none"
            sourceNames={props.sourceNames}
            detail={null}
          />
        </span>
      ) : null}
      <span className="absolute bottom-0 inset-x-0 p-1 bg-zinc-950/80 text-[10px] text-zinc-300 font-semibold text-center truncate">
        {props.detail ?? props.label}
      </span>
    </button>
  );
}
