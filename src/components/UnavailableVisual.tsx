"use client";

import { ImageOff } from "lucide-react";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { cn } from "@/lib/shared/utils";

/**
 * Visuel de remplacement d'une face sans image (repli `unavailable` du
 * registre des supports) : posé là où l'image est attendue — étiquette d'une
 * cartouche, face imprimée d'un disque — pour que le modèle reste lisible.
 */
export function UnavailableVisual({ className }: { className?: string }) {
  const { t } = useLocale();
  const label = t("items.visualUnavailable");
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        "absolute inset-0 flex flex-col items-center justify-center gap-[6%] bg-zinc-900 p-[6%] text-center text-zinc-400 [container-type:size]",
        className,
      )}
    >
      <ImageOff aria-hidden className="size-[min(28cqw,28cqh)] shrink-0" />
      <span className="text-[clamp(6px,11cqw,13px)] font-semibold uppercase leading-tight tracking-wide">
        {label}
      </span>
    </span>
  );
}
