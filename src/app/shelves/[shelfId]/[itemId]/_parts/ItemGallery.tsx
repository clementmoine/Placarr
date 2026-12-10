"use client";

import { Maximize2, Loader2, Trash2 } from "lucide-react";

import { AttachmentSourceChip } from "@/components/AttachmentSourceChip";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { RemoteImage } from "@/components/RemoteImage";

import type { useItemGalleryImages } from "./useItemGalleryImages";
import type { useItemSave } from "./useItemSave";

/** La galerie de la fiche : images hors couverture, zoom au clic, retrait. */
export function ItemGallery({
  isPending,
  galleryImages,
  onZoom,
  removeGalleryImage,
  isRemovingGalleryImage,
  removingGalleryImageUrl,
}: ItemGalleryProps) {
  const { t } = useLocale();
  return (
    <>
      {!isPending && galleryImages.length > 0 && (
        <div className="mt-8 flex flex-col gap-3">
          <h3 className="text-foreground dark:text-zinc-200 font-bold text-lg tracking-tight select-none">
            {t("items.artworksAndScreenshots")}
          </h3>
          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-thin scrollbar-thumb-zinc-300 dark:scrollbar-thumb-zinc-800 scrollbar-track-transparent">
            {galleryImages.map((img, idx) => (
              <div
                key={idx}
                onClick={() => onZoom(img.url)}
                className="relative group/gallery shrink-0 w-64 aspect-video rounded-lg overflow-hidden bg-zinc-100/30 dark:bg-zinc-950/30 shadow-md hover:shadow-lg transition-all duration-300 cursor-pointer"
              >
                <RemoteImage
                  src={img.url}
                  alt={img.type}
                  width={512}
                  height={512}
                  className="w-full h-full object-cover group-hover/gallery:scale-105 transition-transform duration-500"
                />
                {/* Hover Zoom Overlay */}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/gallery:opacity-100 transition-opacity duration-300 flex items-center justify-center z-20">
                  <div className="bg-white/20 hover:bg-white/35 text-white backdrop-blur-md p-2.5 rounded-full border border-white/20 shadow-md active:scale-95 transition-all">
                    <Maximize2 className="size-5" />
                  </div>
                </div>
                <button
                  type="button"
                  title={t("items.editTabs.removeImage")}
                  disabled={
                    isRemovingGalleryImage &&
                    removingGalleryImageUrl === img.url
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    removeGalleryImage(img.url);
                  }}
                  className="absolute bottom-2 right-2 z-30 bg-black/60 hover:bg-red-700/90 text-white backdrop-blur-md p-2 rounded-lg border border-white/10 shadow-md opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/gallery:opacity-100 transition-all disabled:opacity-50"
                >
                  {isRemovingGalleryImage &&
                  removingGalleryImageUrl === img.url ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </button>
                <div
                  className="absolute top-2 right-2 z-30"
                  onClick={(event) => event.stopPropagation()}
                >
                  <AttachmentSourceChip
                    sourceNames={img.gallerySourceNames ?? []}
                    detail={img.galleryDetail}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

type ItemGalleryProps = {
  isPending: boolean;
  galleryImages: ReturnType<typeof useItemGalleryImages>;
  onZoom: (url: string) => void;
} & Pick<
  ReturnType<typeof useItemSave>,
  "removeGalleryImage" | "isRemovingGalleryImage" | "removingGalleryImageUrl"
>;
