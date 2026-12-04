"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { getShelfPlatformArt } from "@/lib/api/shelves";
import { remoteImageDisplaySrc } from "@/core/enrich/media/remoteImageDisplay";
import { cn } from "@/lib/shared/utils";
import type { PlatformArtSuggestion } from "@/types/providerModule";

const NAME_SETTLE_MS = 500;
const MAX_SHOWN = 12;

/** Nom de fichier lisible pour l'envoi (« iidb-15539.png »). */
function fileNameFor(suggestion: PlatformArtSuggestion, mime: string): string {
  const extension = mime.split("/")[1]?.split("+")[0] || "png";
  const stem =
    suggestion.url
      .split("/")
      .pop()
      ?.replace(/\.[a-z0-9]+$/i, "") || "logo";
  return `${suggestion.provider}-${stem}.${extension}`;
}

/**
 * Logos que les sources proposent pour la plateforme que le nom de l'étagère
 * désigne. Un clic récupère l'image (par le proxy d'images) et la confie au
 * champ logo, qui l'enverra comme un fichier choisi à la main.
 */
export function ShelfPlatformArtPicker({
  name,
  type,
  color,
  onPick,
}: {
  name: string;
  type: string;
  color: string;
  onPick: (file: File) => void;
}) {
  const { t } = useLocale();
  const [settledName, setSettledName] = useState(name.trim());
  const [picking, setPicking] = useState<string | null>(null);
  const [credited, setCredited] = useState<PlatformArtSuggestion | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSettledName(name.trim()), NAME_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [name]);

  const enabled =
    Boolean(settledName) && (type === "games" || type === "hardware");
  const { data, isFetching } = useQuery({
    queryKey: ["shelf-platform-art", settledName, type],
    queryFn: ({ signal }) => getShelfPlatformArt(settledName, type, signal),
    enabled,
    staleTime: 60 * 60 * 1000,
  });

  if (!enabled) return null;
  const suggestions = (data?.suggestions ?? []).slice(0, MAX_SHOWN);
  if (!isFetching && suggestions.length === 0) return null;

  const pick = async (suggestion: PlatformArtSuggestion) => {
    setPicking(suggestion.url);
    try {
      const response = await fetch(remoteImageDisplaySrc(suggestion.url));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const mime = blob.type || "image/png";
      onPick(new File([blob], fileNameFor(suggestion, mime), { type: mime }));
      setCredited(suggestion);
    } catch {
      toast.error(t("shelves.platformArtFailed"));
    } finally {
      setPicking(null);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider select-none">
        {t("shelves.platformArtTitle")}
      </p>
      {isFetching && suggestions.length === 0 ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          {t("shelves.platformArtLoading")}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.url}
              type="button"
              title={t("shelves.platformArtPick")}
              aria-label={t("shelves.platformArtPick")}
              onClick={() => void pick(suggestion)}
              disabled={picking !== null}
              className={cn(
                "relative flex aspect-[2/1] items-center justify-center overflow-hidden rounded-lg p-1.5 ring-1 ring-border transition hover:ring-2 hover:ring-primary cursor-pointer disabled:cursor-wait",
                credited?.url === suggestion.url && "ring-2 ring-primary",
              )}
              style={{ backgroundColor: color }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- vignette servie par le proxy d'images, pas par l'optimiseur */}
              <img
                src={remoteImageDisplaySrc(
                  suggestion.previewUrl || suggestion.url,
                )}
                alt=""
                loading="lazy"
                className="max-h-full max-w-full object-contain drop-shadow-md"
              />
              {picking === suggestion.url && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <Loader2 className="size-4 animate-spin text-white" />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {credited && (
        <p className="text-[11px] text-muted-foreground">
          <a
            href={credited.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {t("shelves.platformArtCredit")
              .replace("{source}", credited.providerLabel)
              .replace("{author}", credited.author ?? "—")}
          </a>
        </p>
      )}
    </div>
  );
}
