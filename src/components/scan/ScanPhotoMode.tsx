"use client";

import { Camera, ImageIcon, Loader2, Plus } from "lucide-react";
import { useSyncExternalStore } from "react";

import { useLocale } from "@/lib/client/providers/LocaleProvider";

const noSubscribe = () => () => {};

/**
 * Le scan quand la caméra en direct est impossible (adresse en http, caméra
 * refusée ou absente) : l'écran se recentre sur une photo, prise par
 * l'appareil photo du téléphone, que l'app lit comme la vidéo (code-barres,
 * puis carte ou produit). Avec la caméra en direct, cet écran n'apparaît pas.
 */
export function ScanPhotoMode({
  busy,
  onPhoto,
  onManual,
}: {
  busy: boolean;
  onPhoto: (file: File) => void;
  onManual: () => void;
}) {
  const { t } = useLocale();
  // Une adresse en http (hors localhost) n'a jamais la caméra en direct.
  const insecure = useSyncExternalStore(
    noSubscribe,
    () => !window.isSecureContext,
    () => false,
  );
  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (file) onPhoto(file);
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="flex flex-col items-center gap-2 max-w-sm">
        <h2 className="text-lg font-bold">{t("scanner.photoModeTitle")}</h2>
        <p className="text-sm text-white/65">
          {insecure
            ? t("scanner.photoModeInsecure")
            : t("scanner.photoModeUnavailable")}
        </p>
      </div>

      <label
        className={`flex flex-col items-center justify-center gap-3 size-44 rounded-full bg-white text-zinc-950 shadow-lg ${busy ? "opacity-70" : "cursor-pointer active:scale-95 transition-transform"}`}
        aria-busy={busy}
      >
        {busy ? (
          <Loader2 className="size-12 animate-spin" />
        ) : (
          <Camera className="size-12" strokeWidth={2} />
        )}
        <span className="text-sm font-bold px-4">
          {busy ? t("scanner.photoModeBusy") : t("scanner.photoModeTake")}
        </span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          disabled={busy}
          onChange={pick}
        />
      </label>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <label className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 h-11 text-sm font-semibold cursor-pointer">
          <ImageIcon className="size-4" />
          {t("scanner.photoModePick")}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={pick}
          />
        </label>
        <button
          type="button"
          onClick={onManual}
          className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 h-11 text-sm font-semibold cursor-pointer"
        >
          <Plus className="size-4" />
          {t("scanner.addManually")}
        </button>
      </div>
    </div>
  );
}
