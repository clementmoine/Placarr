"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { getShelfArt } from "@/lib/api/shelves";
import { remoteImageDisplaySrc } from "@/core/enrich/media/remoteImageDisplay";
import { cn } from "@/lib/shared/utils";
import type { ShelfArtSuggestion } from "@/types/providerModule";

const NAME_SETTLE_MS = 500;
const MAX_SHOWN = 12;

/** Nom de fichier lisible pour l'envoi (« iidb-15539.png »). */
function fileNameFor(suggestion: ShelfArtSuggestion, mime: string): string {
  const extension = mime.split("/")[1]?.split("+")[0] || "png";
  const stem =
    suggestion.url
      .split("/")
      .pop()
      ?.replace(/\.[a-z0-9]+$/i, "") || "logo";
  return `${suggestion.provider}-${stem}.${extension}`;
}

/**
 * Logos que les sources proposent selon le nom de l'étagère. Un clic récupère
 * l'image (par le proxy d'images) et la confie au
 * champ logo, qui l'enverra comme un fichier choisi à la main.
 */
export function ShelfArtPicker({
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
  const [credited, setCredited] = useState<ShelfArtSuggestion | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSettledName(name.trim()), NAME_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [name]);

  const enabled = Boolean(settledName && type);
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["shelf-art", settledName, type],
    queryFn: ({ signal }) => getShelfArt(settledName, type, signal),
    enabled,
    staleTime: (query) => (query.state.data?.incomplete ? 0 : 60 * 60 * 1000),
  });

  if (!enabled) return null;
  const suggestions = (data?.suggestions ?? []).slice(0, MAX_SHOWN);
  const canRetry = !isFetching && (data?.incomplete || isError);
  if (!isFetching && !canRetry && suggestions.length === 0) return null;

  const pick = async (suggestion: ShelfArtSuggestion) => {
    setPicking(suggestion.url);
    try {
      const response = await fetch(remoteImageDisplaySrc(suggestion.url));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const mime = blob.type || "image/png";
      onPick(new File([blob], fileNameFor(suggestion, mime), { type: mime }));
      setCredited(suggestion);
    } catch {
      toast.error(t("shelves.shelfArtFailed"));
    } finally {
      setPicking(null);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider select-none">
        {t("shelves.shelfArtTitle")}
      </p>
      {isFetching && suggestions.length === 0 ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          {t("shelves.shelfArtLoading")}
        </p>
      ) : suggestions.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {suggestions.map((suggestion) => (
            <div key={suggestion.url} className="min-w-0 space-y-1">
              <button
                type="button"
                title={suggestion.label ?? t("shelves.shelfArtPick")}
                aria-label={
                  suggestion.label
                    ? `${t("shelves.shelfArtPick")}: ${suggestion.label}`
                    : t("shelves.shelfArtPick")
                }
                onClick={() => void pick(suggestion)}
                disabled={picking !== null}
                className={cn(
                  "relative flex aspect-[2/1] w-full items-center justify-center overflow-hidden rounded-lg p-1.5 ring-1 ring-border transition hover:ring-2 hover:ring-primary cursor-pointer disabled:cursor-wait",
                  credited?.url === suggestion.url && "ring-2 ring-primary",
                )}
                style={{ backgroundColor: color }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- vignette servie par le proxy d'images, pas par l'optimiseur */}
                <img
                  src={remoteImageDisplaySrc(
                    suggestion.previewUrl || suggestion.url,
                  )}
                  alt={suggestion.label ?? ""}
                  loading="lazy"
                  className="max-h-full max-w-full object-contain drop-shadow-md"
                />
                {picking === suggestion.url && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <Loader2 className="size-4 animate-spin text-white" />
                  </span>
                )}
              </button>
              {suggestion.label && (
                <p className="line-clamp-2 text-[10px] leading-tight text-muted-foreground">
                  {suggestion.label}
                </p>
              )}
              <p className="truncate text-[10px] text-muted-foreground">
                <a
                  href={suggestion.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  {suggestion.providerLabel}
                </a>
                {suggestion.licenseName && (
                  <>
                    {" · "}
                    {suggestion.licenseUrl ? (
                      <a
                        href={suggestion.licenseUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2"
                      >
                        {suggestion.licenseName}
                      </a>
                    ) : (
                      suggestion.licenseName
                    )}
                  </>
                )}
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {canRetry && (
        <button
          type="button"
          className="text-xs text-muted-foreground underline underline-offset-2"
          onClick={() => void refetch()}
        >
          {t("shelves.shelfArtRetry")}
        </button>
      )}
      {credited && (
        <div className="space-y-1 text-[11px] text-muted-foreground">
          <p>
            <a
              href={credited.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              {credited.author
                ? t("shelves.shelfArtCredit")
                    .replace("{source}", credited.providerLabel)
                    .replace("{author}", credited.author)
                : credited.providerLabel}
            </a>
          </p>
          {credited.licenseName && (
            <p>
              {credited.licenseUrl ? (
                <a
                  href={credited.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  {credited.licenseName}
                </a>
              ) : (
                credited.licenseName
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
